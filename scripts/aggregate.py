#!/usr/bin/env python3
"""Merge per-target JSON objects into the dashboard data.json (with summary).
Usage: aggregate.py --out site/data.json --generated ISO8601 target1.json target2.json ...
Targets are ordered: bases first, then apps; alphabetical within each.
"""
import argparse, json, sys


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--out", required=True)
    ap.add_argument("--generated", required=True)
    ap.add_argument("targets", nargs="+")
    a = ap.parse_args()

    targets = []
    for p in a.targets:
        try:
            targets.append(json.load(open(p, encoding="utf-8")))
        except Exception as e:
            sys.stderr.write(f"warn: skipping {p}: {e}\n")

    targets.sort(key=lambda t: (0 if t.get("kind") == "base" else 1, t.get("name", "")))

    scores = [t["stig"]["score"] for t in targets if t.get("stig")]
    summary = {
        "targets": len(targets),
        "stig_avg_score": round(sum(scores) / len(scores)) if scores else 0,
        "cve_total": sum(t.get("cve", {}).get("total", 0) for t in targets),
        "cve_fixable": sum(t.get("cve", {}).get("fixable", 0) for t in targets),
        "dast_open": sum(d.get("open", 0) for t in targets for d in t.get("dast", [])),
    }
    doc = {"generated": a.generated, "summary": summary, "targets": targets}
    json.dump(doc, open(a.out, "w", encoding="utf-8"), indent=2)
    print(f"data.json: {len(targets)} targets, avg STIG {summary['stig_avg_score']}%, "
          f"{summary['cve_total']} CVEs ({summary['cve_fixable']} fixable), "
          f"{summary['dast_open']} DAST open")


if __name__ == "__main__":
    main()

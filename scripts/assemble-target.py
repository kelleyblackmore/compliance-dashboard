#!/usr/bin/env python3
"""Assemble one dashboard 'target' object from the raw scan outputs.
Any input may be missing (e.g. a distroless base has no OpenSCAP / DAST).
Usage:
  assemble-target.py --name N --kind base|app --repo owner/name --image REF
     [--trivy trivy.json] [--oscap-summary summary.txt]
     [--api api.json] [--asd asd.json] > <name>.json
"""
import argparse, json, re, sys, collections

STATUS_RANK = {"fail": 3, "error": 2, "skip": 2, "manual": 2, "pass": 1, "not_applicable": 0}


def parse_trivy(path):
    d = json.load(open(path, encoding="utf-8"))
    c = collections.Counter()
    fixable = 0
    for r in d.get("Results", []) or []:
        for v in r.get("Vulnerabilities", []) or []:
            c[(v.get("Severity") or "UNKNOWN").upper()] += 1
            if v.get("FixedVersion"):
                fixable += 1
    total = sum(c.values())
    return {"critical": c.get("CRITICAL", 0), "high": c.get("HIGH", 0),
            "medium": c.get("MEDIUM", 0), "low": c.get("LOW", 0),
            "total": total, "fixable": fixable}


def parse_oscap(path):
    txt = open(path, encoding="utf-8").read()
    def n(k):
        m = re.search(rf"^{k}\s+(\d+)", txt, re.M)
        return int(m.group(1)) if m else 0
    score = 0
    m = re.search(r"score.*:\s*(\d+)%", txt)
    if m:
        score = int(m.group(1))
    return {"profile": "DISA RHEL 9 STIG", "pass": n("pass"), "fail": n("fail"),
            "notapplicable": n("notapplicable"), "score": score}


def parse_dast(path, name, profile):
    d = json.load(open(path, encoding="utf-8"))
    by = {}
    for f in d.get("findings", []) or []:
        vid = f.get("stig_id", "")
        if vid:
            by.setdefault(vid, []).append((f.get("status") or "manual").lower())
    o = na = rev = 0
    for vid, sts in by.items():
        top = max(STATUS_RANK.get(s, 2) for s in sts)
        if top == 3:
            o += 1
        elif top == 2:
            rev += 1
        else:
            na += 1
    return {"name": name, "profile": profile, "open": o, "notafinding": na, "review": rev}


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--name", required=True)
    ap.add_argument("--kind", required=True)
    ap.add_argument("--repo", required=True)
    ap.add_argument("--image", default="")
    ap.add_argument("--trivy", default="")
    ap.add_argument("--oscap-summary", default="")
    ap.add_argument("--api", default="")
    ap.add_argument("--asd", default="")
    a = ap.parse_args()

    def maybe(fn, path, *args):
        try:
            return fn(path, *args) if path else None
        except Exception as e:
            sys.stderr.write(f"warn: {path}: {e}\n")
            return None

    cve = maybe(parse_trivy, a.trivy) or {"critical": 0, "high": 0, "medium": 0, "low": 0, "total": 0, "fixable": 0}
    stig = maybe(parse_oscap, a.oscap_summary)
    dast = []
    api = maybe(parse_dast, a.api, "API SRG", "DISA API SRG V1R0.1")
    asd = maybe(parse_dast, a.asd, "ASD STIG", "DISA ASD STIG V6R4")
    if api:
        dast.append(api)
    if asd:
        dast.append(asd)

    obj = {"name": a.name, "kind": a.kind, "repo": a.repo, "image": a.image,
           "stig": stig, "cve": cve, "dast": dast}
    json.dump(obj, sys.stdout, indent=2)


if __name__ == "__main__":
    main()

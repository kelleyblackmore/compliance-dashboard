# Container Compliance Dashboard

A GitHub Pages dashboard that aggregates **all STIG and all CVE results** across
the RHEL 9 hardened-base + application stack into one live view.

**Live site:** _enabled after the first workflow run_ → `https://kelleyblackmore.github.io/compliance-dashboard/`

## What it shows

For each of the four images:

| Target | STIG | CVE | DAST |
|---|---|---|---|
| [`rhel9-hardened-base`](https://github.com/kelleyblackmore/rhel9-hardened-base) | DISA RHEL 9 STIG (OpenSCAP) | Trivy | — |
| [`rhel9-micro-hardened-base`](https://github.com/kelleyblackmore/rhel9-micro-hardened-base) | — (distroless) | Trivy | — |
| [`rhel9-app-full`](https://github.com/kelleyblackmore/rhel9-app-full) | DISA RHEL 9 STIG (OpenSCAP) | Trivy | API SRG + ASD STIG |
| [`rhel9-app-micro`](https://github.com/kelleyblackmore/rhel9-app-micro) | — (distroless) | Trivy | API SRG + ASD STIG |

- **STIG** — OpenSCAP DISA RHEL 9 STIG score (pass / fail / not-applicable).
- **CVE** — Trivy by severity, with the fixable count (the number that matters).
- **DAST** — DISA **API SRG** + **ASD STIG** black-box findings (open / not-a-finding / review).

## How it works

[`.github/workflows/deploy.yml`](.github/workflows/deploy.yml) is **self-contained**:
a matrix job clones each source repo, builds the image (building each base locally
and tagging it so the apps need no registry), and runs Trivy + OpenSCAP + the two
DAST scanners as applicable. A deploy job aggregates the per-target results into
[`site/data.json`](site/data.json) and publishes `site/` to GitHub Pages.

Runs **weekly** and on demand (`workflow_dispatch`). No secrets required.

```
scripts/assemble-target.py   # raw scan outputs -> one target object
scripts/aggregate.py         # target objects   -> site/data.json (+ summary)
site/                        # static dashboard (index.html + app.js + style.css)
```

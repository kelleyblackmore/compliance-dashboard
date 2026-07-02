/* =========================================================================
   Container Compliance — app logic
   Vanilla JS. Fetches ./data.json (relative), renders KPIs, per-target
   cards, and a sortable overview table. Chart.js is optional (CDN);
   everything degrades to numeric breakdowns if it is blocked.
   ========================================================================= */
(function () {
  "use strict";

  var SVGNS = "http://www.w3.org/2000/svg";

  /* ---------- tiny DOM builder ---------- */
  function el(tag, attrs, children) {
    var node = document.createElement(tag);
    if (attrs) {
      Object.keys(attrs).forEach(function (k) {
        if (k === "class") node.className = attrs[k];
        else if (k === "text") node.textContent = attrs[k];
        else if (k === "html") node.innerHTML = attrs[k];
        else if (attrs[k] != null) node.setAttribute(k, attrs[k]);
      });
    }
    (children || []).forEach(function (c) {
      if (c == null) return;
      node.appendChild(typeof c === "string" ? document.createTextNode(c) : c);
    });
    return node;
  }
  function svg(tag, attrs) {
    var n = document.createElementNS(SVGNS, tag);
    Object.keys(attrs || {}).forEach(function (k) { n.setAttribute(k, attrs[k]); });
    return n;
  }

  function num(v) { return (typeof v === "number" && isFinite(v)) ? v : 0; }
  function intOr(v, d) { return (typeof v === "number" && isFinite(v)) ? v : d; }
  function fmt(n) { try { return Number(n).toLocaleString(); } catch (e) { return String(n); } }

  // score tier: >=95 good, 80-94 warn, <80 bad
  function scoreTier(s) { return s >= 95 ? "good" : s >= 80 ? "warn" : "bad"; }

  /* ---------- inline icons ---------- */
  function githubIcon() {
    var s = svg("svg", { viewBox: "0 0 24 24", "aria-hidden": "true" });
    var p = svg("path", { fill: "currentColor", d: "M12 .5A11.5 11.5 0 0 0 .5 12a11.5 11.5 0 0 0 7.86 10.92c.58.1.79-.25.79-.56v-2c-3.2.7-3.88-1.36-3.88-1.36-.53-1.34-1.3-1.7-1.3-1.7-1.06-.72.08-.71.08-.71 1.17.08 1.78 1.2 1.78 1.2 1.04 1.78 2.73 1.27 3.4.97.1-.75.4-1.27.73-1.56-2.55-.29-5.24-1.28-5.24-5.68 0-1.26.45-2.28 1.19-3.09-.12-.29-.52-1.46.11-3.05 0 0 .97-.31 3.18 1.18a11 11 0 0 1 5.8 0c2.2-1.5 3.17-1.18 3.17-1.18.63 1.59.24 2.76.12 3.05.74.81 1.19 1.83 1.19 3.09 0 4.41-2.69 5.38-5.25 5.67.41.36.78 1.06.78 2.14v3.18c0 .31.21.67.8.56A11.5 11.5 0 0 0 23.5 12 11.5 11.5 0 0 0 12 .5Z" });
    s.appendChild(p);
    return s;
  }
  function externalIcon() {
    var s = svg("svg", { viewBox: "0 0 24 24", fill: "none", "aria-hidden": "true" });
    s.appendChild(svg("path", { d: "M14 4h6v6M20 4l-9 9M18 14v4a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4", stroke: "currentColor", "stroke-width": "1.7", "stroke-linecap": "round", "stroke-linejoin": "round" }));
    return s;
  }
  function checkGlyph() {
    return el("span", { html: '<svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M20 6 9 17l-5-5" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg>' });
  }
  function alertGlyph() {
    return el("span", { html: '<svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M12 8v5m0 3h.01" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/><circle cx="12" cy="12" r="9" stroke="currentColor" stroke-width="1.7"/></svg>' });
  }

  /* ---------- SVG score ring ---------- */
  function makeRing(score, size) {
    size = size || 72;
    var stroke = Math.max(5, Math.round(size * 0.10));
    var r = (size - stroke) / 2;
    var circ = 2 * Math.PI * r;
    var pct = Math.max(0, Math.min(100, num(score)));
    var tier = scoreTier(pct);

    var wrap = el("div", { class: "ring " + tier, style: "width:" + size + "px;height:" + size + "px" });
    var s = svg("svg", { width: size, height: size, viewBox: "0 0 " + size + " " + size, role: "img", "aria-label": "STIG score " + pct + " out of 100" });
    s.appendChild(svg("circle", { class: "ring-track", cx: size / 2, cy: size / 2, r: r, fill: "none", "stroke-width": stroke }));
    s.appendChild(svg("circle", { class: "ring-value", cx: size / 2, cy: size / 2, r: r, fill: "none", "stroke-width": stroke, "stroke-dasharray": (circ * pct / 100) + " " + circ }));
    wrap.appendChild(s);
    wrap.appendChild(el("span", { class: "ring-label", style: "font-size:" + Math.round(size * 0.30) + "px", text: String(pct) }));
    return wrap;
  }

  /* ---------- severity model ---------- */
  var SEV = [
    { key: "critical", label: "Critical", cls: "sev-c", color: "#dc2626" },
    { key: "high",     label: "High",     cls: "sev-h", color: "#ea580c" },
    { key: "medium",   label: "Medium",   cls: "sev-m", color: "#d97706" },
    { key: "low",      label: "Low",      cls: "sev-l", color: "#ca8a04" }
  ];

  /* ---------- KPI row ---------- */
  function statusPill(kind, label, withIcon) {
    var children = [];
    if (withIcon) children.push(kind === "good" ? checkGlyph() : alertGlyph());
    children.push(el("span", { text: label }));
    return el("span", { class: "pill " + kind }, children);
  }

  function kpiCard(label, value, foot) {
    return el("div", { class: "kpi" }, [
      el("span", { class: "kpi-label", text: label }),
      el("span", { class: "kpi-value tnum", text: value }),
      el("div", { class: "kpi-foot" }, foot)
    ]);
  }

  function renderKpis(summary) {
    var grid = document.getElementById("kpi-grid");
    grid.innerHTML = "";
    summary = summary || {};

    var targets = intOr(summary.targets, 0);
    var avg = intOr(summary.stig_avg_score, 0);
    var cveTotal = intOr(summary.cve_total, 0);
    var fixable = intOr(summary.cve_fixable, 0);
    var dastOpen = intOr(summary.dast_open, 0);

    // Targets
    grid.appendChild(kpiCard("Targets", fmt(targets), [
      el("span", { class: "kpi-sub", text: "images scanned" })
    ]));

    // Avg STIG score — ring + value + status pill
    var avgTier = scoreTier(avg);
    var avgCard = el("div", { class: "kpi" }, [
      el("span", { class: "kpi-label", text: "Avg STIG score" }),
      el("div", { class: "kpi-ring-row" }, [
        makeRing(avg, 52),
        el("span", { class: "kpi-value tnum", text: String(avg) })
      ]),
      el("div", { class: "kpi-foot" }, [
        statusPill(avgTier, avgTier === "good" ? "Compliant" : avgTier === "warn" ? "Needs review" : "At risk", false)
      ])
    ]);
    grid.appendChild(avgCard);

    // Total CVEs
    grid.appendChild(kpiCard("CVEs total", fmt(cveTotal), [
      el("span", { class: "kpi-sub", text: "across all images" })
    ]));

    // Fixable CVEs — reassuring green when 0
    grid.appendChild(kpiCard("Fixable CVEs", fmt(fixable), [
      fixable > 0
        ? statusPill("bad", fixable + " to patch", true)
        : statusPill("good", "0 fixable", true)
    ]));

    // DAST open
    grid.appendChild(kpiCard("DAST open", fmt(dastOpen), [
      dastOpen > 0
        ? statusPill("warn", "open findings", false)
        : statusPill("good", "none open", false)
    ]));
  }

  /* ---------- CVE visual: slim stacked severity bar ----------
     A slim stacked bar reads more "enterprise" than a donut here and needs
     no external library, so the CVE breakdown is fully self-contained. If
     Chart.js happens to load it is used only to upgrade the bar's tooltip;
     the bar itself always renders. ------------------------------------- */
  function renderCveBar(container, counts, sum) {
    if (sum <= 0) {
      container.appendChild(el("div", { class: "sev-bar" }, [ el("span", { class: "empty" }) ]));
      return;
    }
    var bar = el("div", { class: "sev-bar", role: "img", "aria-label": "CVE severity breakdown" });
    SEV.forEach(function (s, i) {
      if (counts[i] <= 0) return;
      bar.appendChild(el("span", { class: s.cls, style: "flex:" + counts[i], title: s.label + ": " + counts[i] }));
    });
    container.appendChild(bar);
  }

  /* ---------- per-target card ---------- */
  function renderTarget(t) {
    t = t || {};
    var cve = t.cve || {};
    var card = el("article", { class: "target" });

    /* header */
    var kind = (t.kind === "app") ? "app" : (t.kind === "base" ? "base" : (t.kind || "target"));
    var title = el("div", { class: "target-title" }, [
      el("h3", { class: "target-name", text: t.name || "(unnamed target)" })
    ]);
    if (t.image) title.appendChild(el("span", { class: "target-image", text: t.image }));

    var tools = el("div", { class: "target-tools" }, [
      el("span", { class: "chip kind-" + kind, text: kind })
    ]);
    if (t.repo) {
      tools.appendChild(el("a", {
        class: "icon-link", href: "https://github.com/" + t.repo,
        target: "_blank", rel: "noopener noreferrer",
        title: "Open " + t.repo + " on GitHub", "aria-label": "Open " + t.repo + " on GitHub"
      }, [externalIcon()]));
    }
    card.appendChild(el("div", { class: "target-head" }, [title, tools]));

    var body = el("div", { class: "target-body" });

    /* STIG */
    var stigBlock = el("div", { class: "tblock" }, [ el("div", { class: "tblock-title", text: "STIG" }) ]);
    if (t.stig && typeof t.stig === "object") {
      var s = t.stig;
      var pass = num(s.pass), fail = num(s.fail), na = num(s.notapplicable);
      stigBlock.appendChild(el("div", { class: "stig-row" }, [
        makeRing(num(s.score), 64),
        el("div", { class: "stig-counts" }, [
          el("div", { class: "stig-stat" }, [ el("span", { class: "n tnum", text: fmt(pass) }), el("span", { class: "k" }, [ el("span", { class: "dotc pass" }), "Pass" ]) ]),
          el("div", { class: "stig-stat" }, [ el("span", { class: "n tnum", text: fmt(fail) }), el("span", { class: "k" }, [ el("span", { class: "dotc fail" }), "Fail" ]) ]),
          el("div", { class: "stig-stat" }, [ el("span", { class: "n tnum", text: fmt(na) }), el("span", { class: "k" }, [ el("span", { class: "dotc na" }), "N/A" ]) ])
        ])
      ]));
      if (s.profile) stigBlock.appendChild(el("div", { class: "stig-profile", text: s.profile }));
    } else {
      stigBlock.appendChild(el("div", { class: "na-note" }, [
        el("span", { class: "lead", text: "N/A " }),
        el("span", { text: "— distroless / no OS layer" })
      ]));
    }
    body.appendChild(stigBlock);

    /* CVE */
    var counts = SEV.map(function (sv) { return num(cve[sv.key]); });
    var sum = counts.reduce(function (a, b) { return a + b; }, 0);
    var total = (typeof cve.total === "number") ? cve.total : sum;
    var fixable = num(cve.fixable);

    var cveBlock = el("div", { class: "tblock" }, [ el("div", { class: "tblock-title", text: "CVE" }) ]);
    cveBlock.appendChild(el("div", { class: "cve-topline" }, [
      el("span", { class: "cve-total-n tnum" }, [ document.createTextNode(fmt(total)), el("span", { class: "unit", text: "total" }) ]),
      fixable > 0 ? statusPill("bad", fixable + " fixable", true) : statusPill("good", "0 fixable", true)
    ]));

    var barHost = el("div");
    renderCveBar(barHost, counts, sum);
    cveBlock.appendChild(barHost);

    var legend = el("div", { class: "sev-legend" });
    SEV.forEach(function (sv, i) {
      legend.appendChild(el("span", { class: "li" }, [
        el("span", { class: "sw " + sv.cls }), el("span", { text: sv.label }), el("b", { class: "tnum", text: fmt(counts[i]) })
      ]));
    });
    cveBlock.appendChild(legend);
    body.appendChild(cveBlock);

    /* DAST */
    var dast = Array.isArray(t.dast) ? t.dast : [];
    var dastBlock = el("div", { class: "tblock" }, [ el("div", { class: "tblock-title", text: "DAST" }) ]);
    if (dast.length === 0) {
      dastBlock.appendChild(el("span", { class: "muted-dash", text: "— no profiles run" }));
    } else {
      var table = el("table", { class: "dast-table" });
      table.appendChild(el("thead", {}, [
        el("tr", {}, [
          el("th", { scope: "col", text: "Profile" }),
          el("th", { scope: "col", text: "Open" }),
          el("th", { scope: "col", text: "Review" }),
          el("th", { scope: "col", text: "Not a finding" })
        ])
      ]));
      var tb = el("tbody");
      dast.forEach(function (d) {
        d = d || {};
        var open = num(d.open), naf = num(d.notafinding), review = num(d.review);
        tb.appendChild(el("tr", {}, [
          el("td", {}, [
            el("div", { class: "dast-pname" }, [
              el("span", { class: "nm", text: d.name || "Profile" }),
              d.profile ? el("span", { class: "pf", text: d.profile }) : null
            ])
          ]),
          el("td", {}, [ el("span", { class: "val-open tnum" + (open > 0 ? "" : " zero"), text: fmt(open) }) ]),
          el("td", {}, [ el("span", { class: "val-review tnum" + (review > 0 ? "" : " zero"), text: fmt(review) }) ]),
          el("td", {}, [ el("span", { class: "tnum", text: fmt(naf) }) ])
        ]));
      });
      table.appendChild(tb);
      dastBlock.appendChild(table);
    }
    body.appendChild(dastBlock);

    card.appendChild(body);
    return card;
  }

  function renderTargets(targets) {
    var grid = document.getElementById("targets-grid");
    grid.innerHTML = "";
    if (!Array.isArray(targets) || targets.length === 0) {
      grid.appendChild(el("p", { class: "muted-dash", text: "No targets in report." }));
      return;
    }
    targets.forEach(function (t) { grid.appendChild(renderTarget(t)); });
  }

  /* ---------- overview table (sortable, keyboard-accessible) ---------- */
  var tableState = { rows: [], sortKey: null, dir: 1 };

  function rowMetrics(t) {
    t = t || {};
    var cve = t.cve || {};
    var dast = Array.isArray(t.dast) ? t.dast : [];
    var dastOpen = dast.reduce(function (a, d) { return a + num(d && d.open); }, 0);
    var stigScore = (t.stig && typeof t.stig.score === "number") ? t.stig.score : null;
    var cveTotal = (typeof cve.total === "number") ? cve.total
      : SEV.reduce(function (a, s) { return a + num(cve[s.key]); }, 0);
    return {
      name: t.name || "", repo: t.repo || "", kind: t.kind || "",
      stig: stigScore, cve: cveTotal, fixable: num(cve.fixable),
      dast: dastOpen, hasDast: dast.length > 0
    };
  }

  function buildTable(targets) {
    tableState.rows = (targets || []).map(rowMetrics);
    drawTable();
    wireSort();
  }

  function compare(a, b, key, dir) {
    var av = a[key], bv = b[key];
    var an = (av === null || av === undefined), bn = (bv === null || bv === undefined);
    if (an && bn) return 0;
    if (an) return 1;   // N/A always sinks
    if (bn) return -1;
    if (typeof av === "string" || typeof bv === "string") return String(av).localeCompare(String(bv)) * dir;
    return (av - bv) * dir;
  }

  function drawTable() {
    var tbody = document.getElementById("summary-tbody");
    tbody.innerHTML = "";
    var rows = tableState.rows.slice();
    if (tableState.sortKey) {
      var k = tableState.sortKey, dir = tableState.dir;
      rows.sort(function (a, b) { return compare(a, b, k, dir); });
    }
    rows.forEach(function (r) {
      var tr = el("tr");

      var nameCell = el("td", { class: "tname" });
      if (r.repo) {
        nameCell.appendChild(el("a", { href: "https://github.com/" + r.repo, target: "_blank", rel: "noopener noreferrer", text: r.name || r.repo }));
      } else { nameCell.textContent = r.name || "—"; }
      tr.appendChild(nameCell);

      var kindCell = el("td");
      if (r.kind) kindCell.appendChild(el("span", { class: "kind-tag " + (r.kind === "app" ? "app" : "base"), text: r.kind }));
      else kindCell.textContent = "—";
      tr.appendChild(kindCell);

      var stigCell = el("td", { class: "num" });
      if (r.stig === null) stigCell.appendChild(el("span", { class: "num-pill na", text: "N/A" }));
      else stigCell.appendChild(el("span", { class: "num-pill " + scoreTier(r.stig), text: String(r.stig) }));
      tr.appendChild(stigCell);

      tr.appendChild(el("td", { class: "num td-plain tnum" }, [ document.createTextNode(fmt(r.cve)) ]));

      var fixCell = el("td", { class: "num" });
      fixCell.appendChild(el("span", { class: "num-pill " + (r.fixable > 0 ? "bad" : "good"), text: String(r.fixable) }));
      tr.appendChild(fixCell);

      var dastCell = el("td", { class: "num" });
      if (!r.hasDast) dastCell.appendChild(el("span", { class: "num-pill na", text: "—" }));
      else dastCell.appendChild(el("span", { class: "num-pill " + (r.dast > 0 ? "warn" : "good"), text: String(r.dast) }));
      tr.appendChild(dastCell);

      tbody.appendChild(tr);
    });
  }

  function applySort(th, ths, key) {
    if (tableState.sortKey === key) {
      tableState.dir = -tableState.dir;
    } else {
      tableState.sortKey = key;
      tableState.dir = (th.getAttribute("data-type") === "text") ? 1 : -1; // risk numbers worst-first
    }
    Array.prototype.forEach.call(ths, function (h) { h.setAttribute("aria-sort", "none"); });
    th.setAttribute("aria-sort", tableState.dir === 1 ? "ascending" : "descending");
    drawTable();
  }

  function wireSort() {
    var ths = document.querySelectorAll("#summary-table thead th[data-sort]");
    Array.prototype.forEach.call(ths, function (th) {
      var inner = th.querySelector(".th-inner");
      if (!inner || inner.dataset.wired) return;
      inner.dataset.wired = "1";
      var key = th.getAttribute("data-sort");
      inner.addEventListener("click", function () { applySort(th, ths, key); });
      inner.addEventListener("keydown", function (ev) {
        if (ev.key === "Enter" || ev.key === " " || ev.key === "Spacebar") {
          ev.preventDefault();
          applySort(th, ths, key);
        }
      });
    });
  }

  /* ---------- footer repos ---------- */
  function renderFooter(targets) {
    var ul = document.getElementById("footer-repos");
    ul.innerHTML = "";
    var seen = {};
    (targets || []).forEach(function (t) {
      if (!t || !t.repo || seen[t.repo]) return;
      seen[t.repo] = true;
      ul.appendChild(el("li", {}, [
        el("a", { href: "https://github.com/" + t.repo, target: "_blank", rel: "noopener noreferrer" },
          [ githubIcon(), el("span", { text: t.repo }) ])
      ]));
    });
    if (!ul.children.length) ul.appendChild(el("li", { class: "muted-dash", text: "No repositories listed." }));
  }

  /* ---------- header timestamp (relative + absolute on hover) ---------- */
  function relativeTime(then, now) {
    var diff = Math.round((now - then) / 1000); // seconds
    var abs = Math.abs(diff);
    var future = diff < 0;
    function phrase(n, unit) {
      var s = n + " " + unit + (n === 1 ? "" : "s");
      return future ? "in " + s : s + " ago";
    }
    if (abs < 45) return "just now";
    if (abs < 90) return phrase(1, "minute");
    if (abs < 3600) return phrase(Math.round(abs / 60), "minute");
    if (abs < 5400) return phrase(1, "hour");
    if (abs < 86400) return phrase(Math.round(abs / 3600), "hour");
    if (abs < 129600) return phrase(1, "day");
    if (abs < 2592000) return phrase(Math.round(abs / 86400), "day");
    if (abs < 5184000) return phrase(1, "month");
    if (abs < 31536000) return phrase(Math.round(abs / 2592000), "month");
    return phrase(Math.round(abs / 31536000), "year");
  }

  function renderGenerated(iso) {
    var span = document.getElementById("generated");
    if (!iso) { span.textContent = ""; span.removeAttribute("title"); return; }
    var d = new Date(iso);
    if (isNaN(d.getTime())) { span.textContent = "Updated " + iso; return; }
    var opts = { year: "numeric", month: "short", day: "numeric", hour: "2-digit", minute: "2-digit", timeZoneName: "short" };
    var absolute;
    try { absolute = d.toLocaleString(undefined, opts); } catch (e) { absolute = d.toUTCString(); }
    span.textContent = "Updated " + relativeTime(d.getTime(), Date.now());
    span.setAttribute("title", absolute);
  }

  /* ---------- banner ---------- */
  function showBanner(msg, isError) {
    var b = document.getElementById("status-banner");
    b.textContent = msg; b.hidden = false; b.classList.toggle("error", !!isError);
  }
  function hideBanner() { document.getElementById("status-banner").hidden = true; }

  /* ---------- main ---------- */
  function render(data) {
    if (!data || typeof data !== "object") {
      showBanner("The report file loaded but was empty or malformed.", true);
      return;
    }
    hideBanner();
    renderGenerated(data.generated);
    renderKpis(data.summary || {});
    var targets = Array.isArray(data.targets) ? data.targets : [];
    renderTargets(targets);
    buildTable(targets);
    renderFooter(targets);
  }

  function load() {
    fetch("./data.json", { cache: "no-store" })
      .then(function (res) {
        if (!res.ok) throw new Error("HTTP " + res.status + " " + res.statusText);
        return res.json();
      })
      .then(render)
      .catch(function (err) {
        showBanner(
          "Could not load compliance data (./data.json): " + (err && err.message ? err.message : err) +
          ". If you opened this file directly, serve the folder over HTTP so fetch() can read data.json.",
          true
        );
        renderGenerated(null);
      });
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", load);
  else load();
})();

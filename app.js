/* LoodaTools · rsu-withholding-gap · view layer */
(function () {
  "use strict";
  var E = window.LoodaRSU;
  var $ = function (id) { return document.getElementById(id); };
  var money = E.money, pct = E.pct;
  var last = null;

  function radioValue(name) {
    var el = document.querySelector('input[name="' + name + '"]:checked');
    return el ? el.value : "";
  }
  function setRadio(name, v) {
    var el = document.querySelector('input[name="' + name + '"][value="' + v + '"]');
    if (el) el.checked = true;
  }
  function n(id) { var v = parseFloat($(id).value); return isFinite(v) ? v : 0; }

  function readInputs() {
    return {
      year: +radioValue("year") || 2027,
      status: radioValue("status") || "mfj",
      salary: n("salary"), rsu: n("rsu"), nso: n("nso"), espp: n("espp"),
      esppType: $("esppType").value, state: $("state").value,
      stateWh: n("stateWh") / 100, stateRate: n("stateRate") / 100, whRate: n("whRate") / 100,
      vestFreq: n("vestFreq"), priorTax: n("priorTax"), priorAGI: n("priorAGI"),
      paid: n("paid"), paychecks: n("paychecks"), itemized: n("itemized"),
      installmentsDue: +$("installmentsDue").value
    };
  }

  function toast(msg) {
    var t = $("toast");
    t.textContent = msg;
    t.classList.add("show");
    clearTimeout(toast._t);
    toast._t = setTimeout(function () { t.classList.remove("show"); }, 2400);
  }

  function render() {
    var inp = readInputs();
    var st = E.STATES[inp.state];
    $("stateWhHint").textContent = st.whNote + ".";
    $("stateRateHint").textContent = st.note;
    $("rsuHint").textContent = inp.rsu > 0 ? "≈ " + money(inp.rsu / (inp.vestFreq || 4)) + " per vest" : "";

    var r = last = E.compute(inp);

    $("bigGap").textContent = (r.gap > 0 ? "+" : "") + money(r.gap);
    $("bigGap").className = "big " + (r.gap > 0 ? "pos" : "neg");
    $("verdictSub").textContent = r.equity.total <= 0
      ? "Enter RSU, option or ESPP income to see the gap."
      : r.gap > 0
        ? "Your equity of " + money(r.equity.total) + " is really taxed at " + pct(r.effectiveRate) +
          "; payroll kept " + pct(r.withheldRate) + ". The difference is due with the return, not at vest."
        : "Withholding covers the estimated tax on this equity, with about " + money(-r.gap) + " to spare.";

    $("kTrue").textContent = money(r.trueTax);
    $("kTrueSub").textContent = r.equity.total > 0 ? pct(r.effectiveRate) + " of the equity" : "";
    $("kWithheld").textContent = money(r.withholding.total);
    $("kWithheldSub").textContent = pct(r.input.whRate, 0) + " federal, " + pct(r.input.stateWh, 2) + " state";
    $("kSafe").textContent = money(r.safeHarbor.target);
    $("kSafeSub").textContent = "min(90% of " + money(r.safeHarbor.ninetyPercent) + ", " +
      Math.round(r.safeHarbor.priorPct * 100) + "% of prior)";
    $("kStill").textContent = money(r.safeHarbor.stillToPay);

    var box = $("alerts");
    box.innerHTML = "";
    var list = [];
    if (r.safeHarbor.penaltyRisk) {
      list.push({
        kind: "danger",
        text: "Form 2210 risk: " + money(r.safeHarbor.balanceDue) + " will be due with the return and you are " +
          money(r.safeHarbor.stillToPay) + " short of the safe harbor. Withholding counts as paid evenly all year, so a December W-4 change still helps."
      });
    } else if (r.safeHarbor.balanceDue > 0) {
      list.push({
        kind: "info",
        text: "You are inside the safe harbor, so no penalty, but " + money(r.safeHarbor.balanceDue) +
          " is still due at filing (the de minimis line is " + money(r.safeHarbor.deMinimis) + ")."
      });
    } else if (r.equity.total > 0) {
      list.push({ kind: "good", text: "Withholding and estimates cover the whole year's federal tax — no balance due." });
    }
    r.notes.forEach(function (x) { if (x.kind !== "info" || r.equity.total > 0) list.push(x); });
    list.forEach(function (w) {
      var d = document.createElement("div");
      d.className = "alert " + w.kind;
      d.innerHTML = '<span class="ico" aria-hidden="true">' +
        (w.kind === "danger" ? "⚠" : w.kind === "warn" ? "!" : w.kind === "good" ? "✓" : "i") +
        "</span><span>" + w.text + "</span>";
      box.appendChild(d);
    });

    var parts = [
      ["Federal income tax on the equity", r.parts.fedOrdinary],
      ["Federal tax on the capital-gain piece", r.parts.fedCapital],
      ["Employee Social Security (6.2%)", r.parts.ficaSS],
      ["Employee Medicare (1.45%)", r.parts.ficaMed],
      ["Additional Medicare (0.9%)", r.parts.addlMed],
      ["Net investment income tax (3.8%)", r.parts.niit],
      ["State tax — " + r.state.name, r.parts.state]
    ].filter(function (x) { return Math.abs(x[1]) > 0.4; });
    var rows = parts.map(function (p) {
      return "<tr><td>" + p[0] + '</td><td class="num">' + money(p[1]) + '</td><td class="num">' +
        (r.equity.total > 0 ? pct(p[1] / r.equity.total) : "—") + "</td></tr>";
    }).join("");
    /* FICA and the 0.9% surtax are withheld in full by payroll, so they never
       appear in the April balance due. The state figure can go either way. */
    if (r.equity.ordinary > 0) {
      var stateGap = r.parts.state - r.withholding.state;
      rows += '<tr class="sub"><td>State gap — ' + r.state.name + ' tax ' + money(r.parts.state) +
        ' vs payroll ' + money(r.withholding.state) + '</td><td class="num">' + money(stateGap) +
        '</td><td class="num">' + (r.equity.total > 0 ? pct(stateGap / r.equity.total) : "—") + "</td></tr>";
      rows += '<tr class="sub"><td>Payroll taxes withheld in full (Social Security + Medicare + 0.9%)</td><td class="num">' +
        money(r.parts.fica + r.parts.addlMed) + '</td><td class="num">' +
        (r.equity.total > 0 ? pct((r.parts.fica + r.parts.addlMed) / r.equity.total) : "—") + "</td></tr>";
    }
    rows += '<tr class="total"><td>True tax on the equity</td><td class="num">' + money(r.trueTax) +
      '</td><td class="num">' + (r.equity.total > 0 ? pct(r.effectiveRate) : "—") + "</td></tr>";
    rows += '<tr><td>Withheld by payroll</td><td class="num">−' + money(r.withholding.total) +
      '</td><td class="num">' + (r.equity.total > 0 ? pct(r.withheldRate) : "—") + "</td></tr>";
    rows += '<tr class="total"><td>Tax surprise gap</td><td class="num">' + money(r.gap) +
      '</td><td class="num">' + (r.equity.total > 0 ? pct(r.gapRate) : "—") + "</td></tr>";
    $("tbody").innerHTML = rows;

    /* ---- W-4 Step 4(c) card and the quarterly verdict ------------------- */
    var sh = r.safeHarbor;
    $("s4cBig").textContent = money(r.plan.perPaycheck);
    $("s4cSub").textContent = "across the " + r.plan.paychecks + " paychecks left: " + money(sh.stillToPay) +
      " still to pay to reach " + money(sh.target) + ".";
    $("s4cCatch").textContent = money(r.plan.step4cCatchUp);
    $("s4cCatchSub").textContent = sh.gapNow > 0.5
      ? money(sh.gapNow) + " short of the " + money(sh.requiredNow) + " wanted by the last deadline."
      : "No catch-up needed: the deadlines already passed are covered.";
    $("s4cNote").textContent = "Step 4(c) is the additional amount withheld from every remaining paycheck. Withholding " +
      "counts as paid evenly through the year, so an entry made now still repairs the earlier quarters; an estimated " +
      "payment works the same way. Enter the figure on Form W-4 Step 4(c) and give it to payroll before the last pay date.";

    $("safeVerdict").textContent = "The target is " + money(sh.target) + " — the smaller of 90% of this year's " +
      "federal tax (" + money(sh.ninetyPercent) + ") and " + Math.round(sh.priorPct * 100) + "% of last year's (" +
      money(sh.priorYear) + "), so the " + sh.governing.label + " rule governs. Prior-year AGI is " + money(sh.priorAGI) +
      " against the " + money(sh.priorThreshold) + " line that switches the prior-year test to 110%" +
      (inp.status === "mfs" ? " ($75,000 for married filing separately)." : ".") +
      " With " + money(sh.paid) + " in, " +
      (sh.stillToPay > 0.5 ? money(sh.stillToPay) + " is still missing." : "the target is already met.");

    $("qBody").innerHTML = sh.quarters.map(function (q) {
      var st = q.status === "met" ? "Met" : q.status === "short" ? "Short" : "Upcoming";
      return "<tr><td>" + q.label + "</td><td class=\"num\">" + q.due + '</td><td class="num">' + money(q.cumulative) +
        '</td><td class="num">' + (q.paid === null ? "—" : money(q.paid)) +
        '</td><td class="num">' + (q.status === "short" ? money(q.shortfall) : "—") +
        '</td><td class="num">' + st + "</td></tr>";
    }).join("");

    var sq = [];
    if (sh.gapNow > 0.5) {
      sq.push({ kind: "warn", text: "An installment that has already fallen due is short by " + money(sh.gapNow) +
        ". Add " + money(r.plan.step4cCatchUp) + " to each remaining paycheck, or send the " + money(sh.gapNow) +
        " as an estimated payment with Form 1040-ES." });
    }
    sq.push({ kind: "info", text: "A later installment only counts if it is paid by its own date: " + money(sh.quarters[3].required) +
      " by " + sh.quarters[3].due + " for the last one. The annualised income installment method on Form 2210 Schedule AI " +
      "can lower a quarter in which the equity income had not arrived yet." });
    var qbox = $("safeNotes");
    qbox.innerHTML = "";
    sq.forEach(function (w) {
      var d = document.createElement("div");
      d.className = "alert " + w.kind;
      d.innerHTML = '<span class="ico" aria-hidden="true">' + (w.kind === "warn" ? "!" : "i") + "</span><span>" + w.text + "</span>";
      qbox.appendChild(d);
    });

    $("planBody").innerHTML =
      "<tr><td>1040-ES payment each quarter, to reach the safe harbor</td><td class=\"num\"><strong>" + money(r.plan.perQuarter) + "</strong></td></tr>" +
      "<tr><td>…or extra W-4 Step 4(c) withholding per paycheck × " + r.plan.paychecks + "</td><td class=\"num\"><strong>" + money(r.plan.perPaycheck) + "</strong></td></tr>" +
      "<tr><td>Set aside from each vest (" + r.plan.vestFreq + " a year) to cover the whole gap</td><td class=\"num\">" + money(r.plan.perVest) + "</td></tr>" +
      "<tr><td>Withholding already counted as paid</td><td class=\"num\">" + money(r.safeHarbor.paid) + "</td></tr>" +
      "<tr><td>Federal tax for the whole year</td><td class=\"num\">" + money(r.safeHarbor.totalFederalTax) + "</td></tr>";
    $("planNote").textContent = "Estimated payment dates: April 15, June 15, September 15 and January 15 of the following year. " +
      "Withholding is treated as paid evenly through the year, which is why a late W-4 increase works as well as an estimated payment.";

    $("stateTitle").textContent = "State treatment — " + r.state.name;
    $("stateNote").textContent = r.state.note + " Withholding on the equity uses " + pct(r.input.stateWh, 2) +
      "; the tax itself is estimated at " + pct(r.input.stateRate, 2) + ".";

    drawChart(r);
  }

  function niceStep(v) {
    var p = Math.pow(10, Math.floor(Math.log10(Math.max(v, 1))));
    var n = v / p;
    return (n < 1.5 ? 1 : n < 3 ? 2 : n < 7 ? 5 : 10) * p;
  }

  function drawChart(r) {
    var W = Math.max(316, Math.round($("chartBox").clientWidth || 700));
    var narrow = W < 520;
    var items = [
      ["Federal income tax", r.parts.fedOrdinary + r.parts.fedCapital, "#2563eb"],
      ["State tax", r.parts.state, "#0d9488"],
      ["FICA", r.parts.fica, "#94a3b8"],
      ["Addl. Medicare", r.parts.addlMed, "#f472b6"],
      ["NIIT 3.8%", r.parts.niit, "#a78bfa"],
      ["Withheld by payroll", r.withholding.total, r.gap > 0 ? "#dc2626" : "#059669"]
    ].filter(function (x) { return x[1] > 0.4 || x[0] === "Withheld by payroll"; });

    var max = 1;
    items.forEach(function (i) { max = Math.max(max, i[1]); });
    var rowH = narrow ? 30 : 32;
    var labelW = narrow ? 116 : Math.min(210, W * 0.34);
    var valW = narrow ? 74 : 96;
    var H = items.length * rowH + 14;
    var barMax = W - labelW - valW - 8;
    var label = "Cost components on " + money(r.equity.total) + " of equity against " + money(r.withholding.total) + " withheld";
    var s = '<svg viewBox="0 0 ' + W + " " + H + '" role="img" aria-label="' + label + '">';

    items.forEach(function (it, i) {
      var y = i * rowH + 4;
      var w = Math.max(3, it[1] / max * barMax);
      s += '<text x="0" y="' + (y + Math.round(rowH / 2) + 4) + '" font-size="' + (narrow ? 11.5 : 12.5) +
        '" fill="currentColor" opacity=".72">' + it[0] + "</text>";
      s += '<rect x="' + labelW + '" y="' + y + '" width="' + w + '" height="' + (rowH - 10) +
        '" rx="4" fill="' + it[2] + '"/>';
      s += '<text x="' + (labelW + w + 6) + '" y="' + (y + Math.round(rowH / 2) + 4) + '" font-size="' + (narrow ? 11.5 : 12.5) +
        '" font-weight="700" fill="currentColor">' + money(it[1]) + "</text>";
    });

    s += '<line x1="' + labelW + '" y1="0" x2="' + labelW + '" y2="' + H + '" stroke="currentColor" opacity=".15"/>';
    s += "</svg>";
    $("chartBox").innerHTML = s;
  }

  /* ---------------------------------------------------------------- PNG card */
  function roundRect(ctx, x, y, w, h, r) {
    if (ctx.roundRect) { ctx.beginPath(); ctx.roundRect(x, y, w, h, r); return; }
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }
  function fitFont(ctx, text, maxW, size, weight, fam) {
    var s = size;
    do { ctx.font = weight + " " + s + "px " + fam; if (ctx.measureText(text).width <= maxW) return s; s -= 2; } while (s > 14);
    return s;
  }

  function drawCard(r) {
    var c = $("exportCanvas"), g = c.getContext("2d");
    var W = 1080, H = 1350, fam = '-apple-system, "Segoe UI", "Helvetica Neue", Helvetica, Arial, "Liberation Sans", sans-serif';
    var grad = g.createLinearGradient(0, 0, W, H);
    grad.addColorStop(0, "#0b1e3f"); grad.addColorStop(1, "#08343a");
    g.fillStyle = grad; g.fillRect(0, 0, W, H);
    g.fillStyle = "rgba(255,255,255,.06)";
    roundRect(g, 56, 56, W - 112, H - 112, 34); g.fill();

    g.fillStyle = "#8fb6ff"; g.font = "700 24px " + fam;
    g.fillText("LOODATOOLS", 92, 128);
    g.fillStyle = "#ffffff"; g.font = "800 52px " + fam;
    g.fillText("Equity withholding", 92, 200);
    g.fillText("gap check", 92, 262);
    g.fillStyle = "#9fc3d8"; g.font = "400 25px " + fam;
    g.fillText("Tax year " + r.input.year + " · " + E.statusLabel(r.input.status) + " · " + r.state.name, 92, 306);

    g.fillStyle = "rgba(255,255,255,.10)";
    roundRect(g, 92, 344, W - 184, 190, 22); g.fill();
    g.fillStyle = "#b8c9ee"; g.font = "600 24px " + fam;
    g.fillText("Tax surprise gap on this equity", 120, 392);
    var big = (r.gap > 0 ? "+" : "") + money(r.gap);
    g.fillStyle = "#ffffff"; g.font = "800 84px " + fam;
    g.fillText(big, 120, 486);
    g.fillStyle = "#9fc3d8"; g.font = "400 24px " + fam;
    g.fillText(pct(r.effectiveRate) + " true rate vs " + pct(r.withheldRate) + " withheld", 120, 520);

    var rows = [
      ["Equity income", money(r.equity.total)],
      ["True tax on it", money(r.trueTax)],
      ["Withheld by payroll", money(r.withholding.total)],
      ["Federal tax for the year", money(r.safeHarbor.totalFederalTax)],
      ["Safe harbor target", money(r.safeHarbor.target)],
      ["Still to pay in", money(r.safeHarbor.stillToPay)],
      ["1040-ES per quarter", money(r.plan.perQuarter)],
      ["Extra W-4 per paycheck", money(r.plan.perPaycheck)]
    ];
    var y = 566;
    rows.forEach(function (row) {
      g.fillStyle = "rgba(255,255,255,.07)";
      roundRect(g, 92, y, W - 184, 72, 16); g.fill();
      g.fillStyle = "#a9bfe0"; g.font = "600 24px " + fam;
      g.fillText(row[0], 120, y + 46);
      var size = fitFont(g, row[1], W - 320, 31, "800", fam);
      g.fillStyle = "#ffffff"; g.font = "800 " + size + "px " + fam;
      g.fillText(row[1], W - 120 - g.measureText(row[1]).width, y + 47);
      y += 80;
    });

    g.fillStyle = "#7f9dc4"; g.font = "400 22px " + fam;
    g.fillText("Rev. Proc. " + (r.input.year === 2026 ? "2025-32" : "2026-35") + " · IRC §6654 safe harbor · SSA wage base", 92, y + 24);
    g.fillStyle = "#cfe0ff"; g.font = "700 23px " + fam;
    g.fillText("loodatools.com/rsu-withholding-gap", 92, y + 64);
    g.fillStyle = "#7f9dc4"; g.font = "400 20px " + fam;
    g.fillText("Educational estimate only — not tax advice.", 92, y + 98);
    return c;
  }

  function savePng() {
    var r = last || E.compute(readInputs());
    var c = drawCard(r);
    var a = document.createElement("a");
    a.download = "rsu-withholding-gap-" + r.input.year + ".png";
    a.href = c.toDataURL("image/png");
    a.click();
    toast("Result card saved (1080×1350 PNG)");
  }

  /* ------------------------------------------------------------- url + copy */
  var URL_FIELDS = ["salary", "rsu", "vestFreq", "nso", "espp", "esppType", "state", "stateWh", "stateRate",
    "whRate", "priorTax", "priorAGI", "paid", "paychecks", "itemized", "installmentsDue"];

  function buildUrl() {
    var q = new URLSearchParams();
    q.set("year", radioValue("year"));
    q.set("status", radioValue("status"));
    URL_FIELDS.forEach(function (f) { q.set(f, $(f).value); });
    return location.origin + location.pathname + "#" + q.toString();
  }
  function loadUrl() {
    var q = new URLSearchParams((location.hash || '').replace(/^#/, '') || location.search);
    if (![...q.keys()].length) return;
    if (q.get("year")) setRadio("year", q.get("year"));
    if (q.get("status")) setRadio("status", q.get("status"));
    URL_FIELDS.forEach(function (f) {
      if (q.get(f) !== null && q.get(f) !== "") $(f).value = q.get(f);
    });
  }

  function summary(r) {
    return [
      "RSU withholding gap — tax year " + r.input.year + ", " + E.statusLabel(r.input.status) + ", " + r.state.name,
      "Equity income " + money(r.equity.total) + " (RSU " + money(r.input.rsu) + ", NSO " + money(r.input.nso) +
        ", ESPP " + money(r.input.espp) + " " + r.input.esppType + ")",
      "True tax " + money(r.trueTax) + " (" + pct(r.effectiveRate) + ") vs withheld " + money(r.withholding.total) +
        " (" + pct(r.withheldRate) + ") → gap " + money(r.gap),
      "Federal tax for the year " + money(r.safeHarbor.totalFederalTax) + ", safe harbor " + money(r.safeHarbor.target) +
        ", still to pay " + money(r.safeHarbor.stillToPay),
      "Plan: " + money(r.plan.perQuarter) + " per quarter, or " + money(r.plan.perPaycheck) + " extra per paycheck",
      "loodatools.com/rsu-withholding-gap"
    ].join("\n");
  }

  function copy(text, ok) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(function () { toast(ok); }, function () { window.prompt("Copy this:", text); });
    } else window.prompt("Copy this:", text);
  }

  /* ------------------------------------------------------------------ wiring */
  ["salary", "rsu", "nso", "espp", "esppType", "vestFreq", "priorTax", "priorAGI", "paid", "paychecks",
    "itemized", "stateWh", "stateRate", "whRate", "installmentsDue"].forEach(function (f) {
      var el = $(f);
      el.addEventListener("input", render);
      el.addEventListener("change", render);
    });
  $("state").addEventListener("change", function () {
    var st = E.STATES[this.value];
    $("stateWh").value = (st.wh * 100).toFixed(2).replace(/\.?0+$/, "");
    $("stateRate").value = (st.rate * 100).toFixed(1).replace(/\.0$/, "");
    render();
  });
  document.querySelectorAll('input[name="year"],input[name="status"]').forEach(function (el) {
    el.addEventListener("change", render);
  });
  $("pngBtn").addEventListener("click", savePng);
  $("shareBtn").addEventListener("click", function () {
    var url = buildUrl();
    history.replaceState(null, "", url);
    copy(url, "Share link copied — it carries these numbers");
  });
  $("copyBtn").addEventListener("click", function () { copy(summary(last || E.compute(readInputs())), "Summary copied"); });
  $("themeBtn").addEventListener("click", function () {
    var cur = document.documentElement.getAttribute("data-theme");
    var dark = cur === "dark" || (cur !== "light" && matchMedia("(prefers-color-scheme: dark)").matches);
    document.documentElement.setAttribute("data-theme", dark ? "light" : "dark");
    setTimeout(render, 0);
  });

  var resizeTimer;
  window.addEventListener("resize", function () {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(function () { if (last) drawChart(last); }, 160);
  });

  loadUrl();
  render();
})();

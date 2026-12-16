/* LoodaTools · rsu-withholding-gap · engine tests
 * Run with:  python3 run_tests_quickjs.py
 * Expectations are hand-computed from the published tables.
 */
(function () {
  "use strict";
  var E = (typeof LoodaRSU !== "undefined") ? LoodaRSU : require("../engine.js");
  var tests = [];
  function ok(name, actual, expected, tol) {
    tol = tol === undefined ? 0.005 : tol;
    var pass = (typeof expected === "string") ? String(actual) === expected
      : Math.abs(actual - expected) <= tol;
    tests.push({ name: name, pass: !!pass, actual: actual, expected: expected });
  }

  /* ---------------------------------------------------------------- brackets */
  ok("2027 mfj tax on 309,050", E.ordinaryTax(2027, "mfj", 309050), 58890);
  ok("2027 mfj tax on 186,800", E.ordinaryTax(2027, "mfj", 186800), 30179);
  ok("2026 hoh 12% foot at 17,700", E.ordinaryTax(2026, "hoh", 17700), 1770);
  ok("2027 nso pushes into 35%", E.marginalRate(2027, "single", 300000), 0.35);

  /* ------------------------------------------------------------ gains stack */
  ok("2027 mfj gain above the 0% band", E.capitalGainsTax(2027, "mfj", 309050, 12750), 1912.5);
  ok("2027 single gain inside 0% band", E.capitalGainsTax(2027, "single", 30000, 15000), 0);
  ok("2027 single gain straddling 0/15", E.capitalGainsTax(2027, "single", 45000, 15000),
     (51050 - 45000) * 0 + (60000 - 51050) * 0.15);

  /* --------------------------------------------------------------- ESPP split */
  var q = E.esppSplit(15000, "qualifying");
  ok("qualifying ESPP ordinary piece", q.ordinary, 2250);
  ok("qualifying ESPP capital piece", q.capital, 12750);
  var d = E.esppSplit(15000, "disqualifying");
  ok("disqualifying ESPP all ordinary", d.ordinary, 15000);
  ok("disqualifying ESPP no capital", d.capital, 0);

  /* --------------------------------------------------------- default scenario */
  var r = E.compute({
    year: 2027, status: "mfj", salary: 220000, rsu: 120000, nso: 0, espp: 15000,
    esppType: "qualifying", state: "CA", whRate: 22, vestFreq: 4,
    priorTax: 52000, priorAGI: 350000, paid: 48000, paychecks: 12
  });
  ok("equity ordinary", r.equity.ordinary, 122250);
  ok("equity capital", r.equity.capital, 12750);
  ok("equity total", r.equity.total, 135000);
  ok("taxable salary", r.taxable.salary, 186800);
  ok("taxable total", r.taxable.total, 321800);
  ok("ordinary taxable", r.taxable.ordinary, 309050);
  ok("federal ordinary on equity", r.parts.fedOrdinary, 28711);
  ok("federal capital gain", r.parts.fedCapital, 1912.5);
  ok("social security already capped", r.parts.ficaSS, 0);
  ok("medicare 1.45%", r.parts.ficaMed, 1772.625);
  ok("additional medicare 0.9%", r.parts.addlMed, 830.25);
  ok("NIIT limited to the gain", r.parts.niit, 484.5);
  ok("CA state tax at 9.3%", r.parts.state, 12555);
  ok("true tax on equity", r.trueTax, 46265.875, 0.01);
  ok("federal withheld at 22%", r.withholding.fed, 26895);
  ok("CA withheld at 10.23%", r.withholding.state, 12506.175, 0.01);
  ok("withheld total", r.withholding.total, 42004.05, 0.01);
  ok("gap", r.gap, 4261.825, 0.01);
  ok("total federal tax for the year", r.safeHarbor.totalFederalTax, 62117.25, 0.01);
  ok("110% prior-year safe harbour", r.safeHarbor.target, 55905.525, 0.01);
  ok("still to pay in", r.safeHarbor.stillToPay, 7905.525, 0.01);
  ok("balance due at filing", r.safeHarbor.balanceDue, 14117.25, 0.01);
  ok("penalty risk flagged", r.safeHarbor.penaltyRisk, true);
  ok("per-quarter plan", r.plan.perQuarter, 1976.38125, 0.01);
  ok("per-paycheck plan", r.plan.perPaycheck, 658.79375, 0.01);

  /* ------------------------------------------------------ mandatory 37% above $1M */
  var big = E.compute({ year: 2027, status: "mfj", salary: 400000, rsu: 1300000, state: "TX", whRate: 22 });
  ok("37% applies above $1M of supplemental wages", big.withholding.fed, 0.22 * 1000000 + 0.37 * (1300000 - 1000000), 0.01);

  /* ------------------------------------------------------------- SS wage base */
  var ss = E.compute({ year: 2027, status: "single", salary: 180000, rsu: 20000, state: "TX" });
  ok("SS tax stops at the 2027 wage base", ss.parts.ficaSS, (192300 - 180000) * 0.062, 0.01);
  var ss26 = E.compute({ year: 2026, status: "single", salary: 170000, rsu: 20000, state: "TX" });
  ok("SS tax stops at the 2026 wage base", ss26.parts.ficaSS, (184500 - 170000) * 0.062, 0.01);

  /* ------------------------------------------------------- safe harbour 100% */
  var low = E.compute({ year: 2027, status: "single", salary: 120000, rsu: 30000, state: "TX",
    priorTax: 15000, priorAGI: 140000, paid: 20000 });
  ok("prior AGI under $150k uses 100%", low.safeHarbor.priorPct, 1.0);
  ok("safe harbour is the smaller of the two", low.safeHarbor.target,
     Math.min(0.9 * low.safeHarbor.totalFederalTax, 15000), 0.01);

  /* ------------------------------------------------------------ no state tax */
  var tx = E.compute({ year: 2027, status: "single", salary: 200000, rsu: 100000, state: "TX" });
  ok("Texas withholds no state tax", tx.withholding.state, 0);
  ok("Texas charges no state tax", tx.parts.state, 0);

  /* ------------------------------------------------------------ definitions */
  ok("zero equity makes no gap", E.compute({ year: 2027, status: "single", salary: 100000 }).gap, 0);
  ok("negative inputs are rejected", E.compute({ year: 2027, salary: -5, rsu: -100 }).equity.total, 0);

  /* an itemised deduction larger than the standard one raises the tax */
  var std = E.compute({ year: 2027, status: "mfj", salary: 300000, rsu: 100000, state: "TX" });
  var item = E.compute({ year: 2027, status: "mfj", salary: 300000, rsu: 100000, state: "TX", itemized: 50000 });
  ok("itemised deduction above the standard cuts the year tax",
     item.safeHarbor.totalFederalTax < std.safeHarbor.totalFederalTax, true);
  ok("a bigger deduction can leave the equity slice taxed the same", item.trueTax === std.trueTax, true);

  var pass = 0, fails = [];
  tests.forEach(function (t) { if (t.pass) pass++; else fails.push(t); });
  (typeof window !== "undefined" ? window : globalThis).__loodaRSUTests = {
    total: tests.length, pass: pass, fail: fails.length,
    failures: fails.map(function (t) { return t.name + " → got " + t.actual + ", expected " + t.expected; })
  };
  if (typeof console !== "undefined" && console.log) {
    console.log("RSU engine tests: " + pass + " passed, " + fails.length + " failed of " + tests.length);
    fails.forEach(function (t) { console.log("  x " + t.name + " → got " + t.actual + ", expected " + t.expected); });
  }
})();

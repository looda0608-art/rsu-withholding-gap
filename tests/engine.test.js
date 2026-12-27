/* LoodaTools · rsu-withholding-gap · engine tests
 * Run with:  python3 run_tests_quickjs.py
 */
(function () {
  "use strict";
  var E = (typeof LoodaRSU !== "undefined") ? LoodaRSU : require("../engine.js");
  var tests = [];
  function ok(name, actual, expected, tol) {
    tol = tol === undefined ? 0.005 : tol;
    var pass = (typeof expected === "string") ? String(actual) === expected : Math.abs(actual - expected) <= tol;
    tests.push({ name: name, pass: !!pass, actual: actual, expected: expected });
  }

  var BASE = {
    year: 2027, status: "mfj", salary: 220000, rsu: 120000, vestFreq: 4, nso: 0,
    espp: 15000, esppType: "qualifying", state: "CA", stateWh: 0.1023, stateRate: 0.093,
    whRate: 0.22, priorTax: 52000, priorAGI: 350000, paid: 48000, paychecks: 12,
    itemized: 0, installmentsDue: 3
  };
  function run(over) {
    var s = {};
    for (var k in BASE) s[k] = BASE[k];
    for (var j in over) s[j] = over[j];
    return E.compute(s);
  }

  /* --------------------------------------------------- the published example */
  var r = run({});
  ok("year federal tax matches the worked example", r.safeHarbor.totalFederalTax, 62097, 0.02);
  ok("90% of this year's tax", r.safeHarbor.ninetyPercent, 55887.30, 0.02);
  ok("110% of prior tax above the AGI line", r.safeHarbor.priorYear, 57200, 0.01);
  ok("prior AGI above $150,000 lifts the rate to 110%", r.safeHarbor.priorPct, 1.10);
  ok("safe harbor target", r.safeHarbor.target, 55887.30, 0.02);
  ok("still to pay", r.safeHarbor.stillToPay, 7887.30, 0.02);
  ok("per paycheck to the safe harbor", r.plan.perPaycheck, 657.28, 0.01);
  ok("Step 4(c) equals the per-paycheck figure", r.plan.step4c, r.plan.perPaycheck);
  ok("90% rule governs here", r.safeHarbor.governing.rule, "ninety");

  /* ------------------------------------------------------------ quarterly card */
  ok("quarterly requirement is a quarter of the target", r.safeHarbor.quarters[0].required, 55887.30 / 4, 0.02);
  ok("Q1 cumulative", r.safeHarbor.quarters[0].cumulative, 13971.83, 0.02);
  ok("Q3 cumulative", r.safeHarbor.quarters[2].cumulative, 41915.48, 0.02);
  ok("Q4 cumulative is the whole target", r.safeHarbor.quarters[3].cumulative, 55887.30, 0.02);
  ok("Q1 met with 48,000 in", r.safeHarbor.quarters[0].status, "met");
  ok("Q3 met with 48,000 in", r.safeHarbor.quarters[2].status, "met");
  ok("Q4 still upcoming", r.safeHarbor.quarters[3].status, "upcoming");
  ok("required by the installments already due", r.safeHarbor.requiredNow, 41915.48, 0.02);
  ok("no catch-up gap", r.safeHarbor.gapNow, 0);
  ok("no catch-up per paycheck", r.plan.step4cCatchUp, 0);
  ok("installments counted", r.safeHarbor.installmentsDue, 3);

  /* ------------------------------------------------------- behind on installments */
  var short = run({ paid: 20000 });
  ok("installment gap", short.safeHarbor.gapNow, 21915.48, 0.02);
  ok("catch-up per paycheck", short.plan.step4cCatchUp, 1826.29, 0.01);
  ok("the year-end plan is larger than the catch-up", short.plan.perPaycheck > short.plan.step4cCatchUp, true);
  ok("Q2 short as of today", short.safeHarbor.quarters[1].shortfall, 7943.65, 0.02);
  ok("Q3 short as of today", short.safeHarbor.quarters[2].status, "short");

  /* -------------------------------------------------------- prior-year rule wins */
  var prior = run({ priorTax: 50000 });
  ok("110% of a lower prior-year tax", prior.safeHarbor.priorYear, 55000, 0.01);
  ok("prior-year rule governs", prior.safeHarbor.governing.rule, "prior110");
  ok("target is the prior-year figure", prior.safeHarbor.target, 55000, 0.01);
  ok("still to pay under the prior-year rule", prior.safeHarbor.stillToPay, 7000, 0.01);
  ok("governing label names 110%", prior.safeHarbor.governing.label.indexOf("110%") === 0, true);

  /* ------------------------------------------------------------ no AGI surcharge */
  var lowAGI = run({ priorAGI: 120000 });
  ok("100% of prior tax below the AGI line", lowAGI.safeHarbor.priorPct, 1.00);

  /* ------------------------------------------------------------- edge quarters */
  var none = run({ installmentsDue: 0 });
  ok("no installment due yet", none.safeHarbor.requiredNow, 0);
  ok("every quarter upcoming", none.safeHarbor.quarters.every(function (q) { return q.status === "upcoming"; }), true);
  var all = run({ installmentsDue: 4 });
  ok("all four installments due", all.safeHarbor.requiredNow, 55887.30, 0.02);
  ok("Q4 short when the target is not fully in", all.safeHarbor.quarters[3].status, "short");
  ok("Q4 shortfall", all.safeHarbor.quarters[3].shortfall, 7887.30, 0.02);
  ok("installmentsDue is clamped", run({ installmentsDue: 9 }).safeHarbor.installmentsDue, 4);

  /* ---------------------------------------------------------- paid over target */
  var over = run({ paid: 70000 });
  ok("overpaid leaves nothing to pay", over.safeHarbor.stillToPay, 0);
  ok("no penalty risk when overpaid", over.safeHarbor.penaltyRisk, false);

  /* ------------------------------------------------ the 110% threshold itself */
  ok("prior-year AGI line is $150,000 for MFJ", run({}).safeHarbor.priorThreshold, 150000);
  ok("prior-year AGI line is $150,000 for single", run({ status: "single" }).safeHarbor.priorThreshold, 150000);
  ok("prior-year AGI line is $75,000 for MFS", run({ status: "mfs" }).safeHarbor.priorThreshold, 75000);
  ok("exactly $150,000 stays at 100%", run({ priorAGI: 150000 }).safeHarbor.priorPct, 1.00);
  ok("one dollar over becomes 110%", run({ priorAGI: 150001 }).safeHarbor.priorPct, 1.10);
  ok("MFS at $75,000 stays at 100%", run({ status: "mfs", priorAGI: 75000 }).safeHarbor.priorPct, 1.00);
  ok("MFS one dollar over becomes 110%", run({ status: "mfs", priorAGI: 75001 }).safeHarbor.priorPct, 1.10);
  ok("prior-year AGI is echoed for the verdict text", run({}).safeHarbor.priorAGI, 350000);

  /* ------------------------------------------------- state vs federal split */
  var ca = run({});
  ok("state tax covers the gain the withholding never touches", ca.parts.state > ca.withholding.state, true);
  ok("state tax on the whole equity slice", ca.parts.state, 135000 * 0.093, 0.02);
  ok("state withheld only on RSU + NSO at 10.23% (ESPP has no withholding)", ca.withholding.state, 120000 * 0.1023, 0.02);
  /* RSU-01: statutory ESPP income is neither FICA wages (IRC §3121(a)(22)) nor withheld (§421(b), §423(c)) */
  ok("ESPP ordinary income is not in FICA wages", ca.parts.ficaMed, 120000 * 0.0145, 0.02);
  ok("federal withholding only on RSU + NSO", ca.withholding.fed, 0.22 * 120000, 0.02);
  ok("true tax on the equity", ca.trueTax, 46213, 0.02);
  ok("withheld total", ca.withholding.total, 41226, 0.02);
  ok("gap after the ESPP fix", ca.gap, 4987, 0.02);
  var disq = run({ esppType: "disqualifying" });
  ok("disqualifying ESPP: nothing withheld", disq.withholding.state, 120000 * 0.1023, 0.02);
  ok("disqualifying ESPP: gap", disq.gap, 5650, 0.02);
  var esppOnly = run({ rsu: 0, espp: 50000, esppType: "disqualifying" });
  ok("ESPP only: nothing withheld", esppOnly.withholding.total, 0, 0.02);
  ok("ESPP only: gap equals the true tax", esppOnly.gap, 16021, 0.02);
  var noEspp = run({ espp: 0 });
  ok("no ESPP: gap unchanged by the fix", noEspp.gap, 655, 0.02);
  var wa = run({ state: "WA", stateWh: 0, stateRate: 0 });
  ok("Washington has no state wage tax", wa.parts.state, 0);
  ok("no state gap in Washington", wa.parts.state - wa.withholding.state, 0);

  /* ------------------------------------------------------ supplemental cap edge */
  var big = run({ rsu: 1500000, espp: 0, salary: 220000 });
  ok("37% applies only above $1,000,000 of supplemental wages",
     big.withholding.fed, 0.22 * 1000000 + 0.37 * 500000, 1);
  ok("the cap is a constant the page can cite", E.SUPP_CAP, 1000000);

  var pass = 0, fails = [];
  tests.forEach(function (t) { if (t.pass) pass++; else fails.push(t); });
  (typeof window !== "undefined" ? window : globalThis).__loodaRSUTests = {
    total: tests.length, pass: pass, fail: fails.length,
    failures: fails.map(function (t) { return t.name + " → got " + t.actual + ", expected " + t.expected; })
  };
  if (typeof console !== "undefined" && console.log) {
    console.log("RSU withholding engine tests: " + pass + " passed, " + fails.length + " failed of " + tests.length);
    fails.forEach(function (t) { console.log("  x " + t.name + " → got " + t.actual + ", expected " + t.expected); });
  }
})();

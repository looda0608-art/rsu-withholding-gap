/* LoodaTools · rsu-withholding-gap · calculation engine
 * Pure functions, no DOM: the page, the QuickJS test runner and the Python
 * cross-check all drive this same file.
 *
 * Primary sources for every constant:
 *   2026 / 2027 brackets, standard deduction, 0-15-20% gain bands
 *        : IRS Rev. Proc. 2025-32 (§4.01, §4.15, §4.03),
 *          IRS Rev. Proc. 2026-35 (§3.01, §3.15, §3.03) — IR-2026-133, 2026-11-05
 *   Social Security wage base $184,500 (2026) / $192,300 (2027)
 *        : SSA cost-of-living notice, 91 FR 67380 (2026-10-26)
 *   Supplemental wage withholding 22%, mandatory 37% above $1,000,000
 *        : Treas. Reg. §31.3402(g)-1; IRS Pub. 15 (Circular E)
 *   Additional Medicare tax 0.9% and 3.8% NIIT, thresholds $200k / $250k / $125k
 *        : IRC §3101(b)(2), §1411 (statutory, not indexed)
 *   Safe harbour 90% current / 100% prior / 110% when prior AGI exceeds $150k
 *        : IRC §6654(d)(1)(B)–(C), (d)(2)(C); de minimis $1,000 §6654(e)(1)
 *   California 10.23% on bonuses and stock options, 6.6% other supplemental
 *        : R&TC §18663(b)–(c); EDD DE 44
 *   New York 11.70% supplemental rate : NYS-50-T-NYS (rev. 1/27)
 *   Washington: no wage income tax; 7% excise on long-term gains above $290,000
 *   for 2026, 9.9% above $1,000,000 : RCW 82.87.040, WA DOR
 */
(function (root) {
  "use strict";

  var YEARS = [2026, 2027];

  var TAX = {
    2026: {
      bracket: {
        single: [[0, .10], [12400, .12], [50400, .22], [105700, .24], [201775, .32], [256225, .35], [640600, .37]],
        mfj:    [[0, .10], [24800, .12], [100800, .22], [211400, .24], [403550, .32], [512450, .35], [768700, .37]],
        mfs:    [[0, .10], [12400, .12], [50400, .22], [105700, .24], [201775, .32], [256225, .35], [384350, .37]],
        hoh:    [[0, .10], [17700, .12], [67500, .22], [105700, .24], [201750, .32], [256200, .35], [640600, .37]]
      },
      std: { single: 16100, mfj: 32200, mfs: 16100, hoh: 24150 },
      ltcg: { single: [49450, 545500], mfj: [98900, 613700], mfs: [49450, 306850], hoh: [66200, 579600] },
      ssBase: 184500
    },
    2027: {
      bracket: {
        single: [[0, .10], [12800, .12], [52025, .22], [109125, .24], [208325, .32], [264550, .35], [661375, .37]],
        mfj:    [[0, .10], [25600, .12], [104050, .22], [218250, .24], [416650, .32], [529100, .35], [793650, .37]],
        mfs:    [[0, .10], [12800, .12], [52025, .22], [109125, .24], [208325, .32], [264550, .35], [396825, .37]],
        hoh:    [[0, .10], [18250, .12], [69650, .22], [109100, .24], [208300, .32], [264550, .35], [661350, .37]]
      },
      std: { single: 16600, mfj: 33200, mfs: 16600, hoh: 24925 },
      ltcg: { single: [51050, 563200], mfj: [102100, 633600], mfs: [51050, 316800], hoh: [68350, 598400] },
      ssBase: 192300
    }
  };

  /* state: wh = flat supplemental rate payroll may use, rate = the marginal
     state rate the equity income is really taxed at, cap = WA capital gains */
  var STATES = {
    CA: {
      name: "California", wh: 0.1023, rate: 0.093, cgTax: true,
      whNote: "10.23% flat on bonuses and stock options (R&TC §18663); 6.6% on other supplemental pay",
      note: "Marginal 9.3% around $340k of joint income, 12.3% at the top, plus the 1% mental-health surcharge above $1,000,000."
    },
    NY: {
      name: "New York", wh: 0.1170, rate: 0.0685, cgTax: true,
      whNote: "11.70% supplemental rate, and the same rate applies to RSU and option income",
      note: "Marginal 6.85% around $340k of joint income; NYC residents add up to 3.876% and Yonkers 1.95975%."
    },
    WA: {
      name: "Washington", wh: 0, rate: 0, cgTax: true,
      whNote: "No wage income tax, so payroll withholds nothing on your vest",
      note: "No tax on wages or RSU income. Long-term gains above $290,000 (2026) pay 7%, and 9.9% above $1,000,000, which can catch shares held a year after vesting."
    },
    TX: {
      name: "Texas", wh: 0, rate: 0, cgTax: false,
      whNote: "No state income tax",
      note: "No state income tax and no capital-gains tax."
    },
    FL: {
      name: "Florida", wh: 0, rate: 0, cgTax: false,
      whNote: "No state income tax",
      note: "No state income tax and no capital-gains tax."
    }
  };

  var NIIT = { mfj: 250000, mfs: 125000, other: 200000 };
  var ADDL_MED = { mfj: 250000, mfs: 125000, other: 200000 };
  var SUPP_CAP = 1000000;          // mandatory 37% above $1M of supplemental wages
  var DE_MINIMIS = 1000;           // §6654(e)(1)
  var QUARTERS = [
    { label: "Q1", due: "April 15" },
    { label: "Q2", due: "June 15" },
    { label: "Q3", due: "September 15" },
    { label: "Q4", due: "January 15" }
  ];

  function num(v, d) { var n = typeof v === "number" ? v : parseFloat(v); return isFinite(n) ? n : (d || 0); }
  function clamp(v, lo, hi) { return v < lo ? lo : (v > hi ? hi : v); }
  /* rates are decimal fractions (0.22). A value above 1 is read as a percent (22),
     so a form field can pass either without silently clamping to the maximum. */
  function rate(v, dflt) {
    var n = num(v, dflt);
    if (Math.abs(n) > 1) n = n / 100;
    return clamp(n, 0, 0.6);
  }

  function ordinaryTax(year, status, taxable) {
    var b = TAX[year].bracket[status], tax = 0;
    for (var i = 0; i < b.length; i++) {
      var lo = b[i][0], hi = (i + 1 < b.length) ? b[i + 1][0] : Infinity;
      if (taxable > lo) tax += (Math.min(taxable, hi) - lo) * b[i][1];
    }
    return tax;
  }
  function marginalRate(year, status, taxable) {
    var b = TAX[year].bracket[status], r = b[0][1];
    for (var i = 1; i < b.length; i++) if (taxable > b[i][0]) r = b[i][1];
    return r;
  }
  function capitalGainsTax(year, status, ordTaxable, gain) {
    if (!(gain > 0)) return 0;
    var bands = TAX[year].ltcg[status], z = bands[0], f = bands[1];
    var total = ordTaxable + gain, cursor = ordTaxable, tax = 0;
    var steps = [[z, 0], [f, .15], [Infinity, .20]];
    for (var i = 0; i < steps.length; i++) {
      var stop = Math.min(total, steps[i][0]);
      if (stop > cursor) { tax += (stop - cursor) * steps[i][1]; cursor = stop; }
      if (cursor >= total) break;
    }
    return tax;
  }
  function capitalGainsRate(year, status, ordTaxable) {
    var bands = TAX[year].ltcg[status];
    if (ordTaxable >= bands[1]) return 0.20;
    if (ordTaxable >= bands[0]) return 0.15;
    return 0;
  }
  function threshold(table, status) { return status === "mfj" ? table.mfj : status === "mfs" ? table.mfs : table.other; }

  /* ESPP: a qualifying disposition splits the gain into a small ordinary piece
     (the discount at grant or purchase, estimated here at 15% of the gain) and
     long-term capital gain. A disqualifying sale soon after purchase is almost
     entirely ordinary compensation income. */
  function esppSplit(gain, type) {
    if (gain <= 0) return { ordinary: 0, capital: 0 };
    if (type === "qualifying") return { ordinary: gain * 0.15, capital: gain * 0.85 };
    return { ordinary: gain, capital: 0 };
  }

  function compute(input) {
    var inp = input || {};
    var year = YEARS.indexOf(+inp.year) >= 0 ? +inp.year : 2027;
    var status = ["single", "mfj", "mfs", "hoh"].indexOf(inp.status) >= 0 ? inp.status : "single";
    var Y = TAX[year];

    var salary = Math.max(0, num(inp.salary));
    var rsu = Math.max(0, num(inp.rsu));
    var nso = Math.max(0, num(inp.nso));
    var espp = Math.max(0, num(inp.espp));
    var esppType = inp.esppType === "disqualifying" ? "disqualifying" : "qualifying";
    var split = esppSplit(espp, esppType);

    var stateKey = STATES[inp.state] ? inp.state : "CA";
    var st = STATES[stateKey];
    var stateRate = rate(inp.stateRate === undefined ? st.rate : inp.stateRate, st.rate);
    var stateWh = rate(inp.stateWh === undefined ? st.wh : inp.stateWh, st.wh);
    var whRate = rate(inp.whRate === undefined ? 0.22 : inp.whRate, 0.22);
    var vestFreq = clamp(num(inp.vestFreq, 4), 1, 12);
    var priorTax = Math.max(0, num(inp.priorTax));
    var priorAGI = Math.max(0, num(inp.priorAGI));
    var paid = Math.max(0, num(inp.paid));
    var paychecks = clamp(num(inp.paychecks, 12), 1, 52);
    var itemized = Math.max(0, num(inp.itemized));
    var installmentsDue = clamp(num(inp.installmentsDue, 3), 0, 4);

    var equityOrd = rsu + nso + split.ordinary;
    /* Statutory ESPP (§423) income is taxable compensation but is neither FICA wages
       (IRC §3121(a)(22)) nor subject to income tax withholding (IRC §421(b), §423(c)). */
    var payrollOrd = rsu + nso;
    var equityGain = split.capital;
    var equityTotal = equityOrd + equityGain;

    var ded = Math.max(Y.std[status], itemized);
    var wagesBefore = salary;
    var wagesAfter = salary + equityOrd;
    var ficaWagesAfter = salary + payrollOrd;
    var taxableSalary = Math.max(0, salary - ded);
    var taxableTotal = Math.max(0, salary + equityOrd + equityGain - ded);
    var ordTaxableTotal = Math.max(0, taxableTotal - equityGain);

    var fedOrdTaxFull = ordinaryTax(year, status, ordTaxableTotal);
    var fedOrdTaxSalary = ordinaryTax(year, status, Math.max(0, taxableSalary));
    var fedOrd = fedOrdTaxFull - fedOrdTaxSalary;
    var cgTax = capitalGainsTax(year, status, ordTaxableTotal, equityGain);
    var fed = fedOrd + cgTax;

    /* payroll taxes on the equity slice */
    var ssBase = Y.ssBase;
    var ssWages = Math.max(0, Math.min(ficaWagesAfter, ssBase) - Math.min(wagesBefore, ssBase));
    var ficaSS = ssWages * 0.062;
    var ficaMed = payrollOrd * 0.0145;
    var fica = ficaSS + ficaMed;
    var addlThresh = threshold(ADDL_MED, status);
    var addlMed = Math.max(0, ficaWagesAfter - Math.max(wagesBefore, addlThresh)) * 0.009;

    var magi = wagesAfter + equityGain;
    var niit = Math.min(equityGain, Math.max(0, magi - threshold(NIIT, status))) * 0.038;

    var stateTax = equityTotal * stateRate;

    var trueTax = fed + fica + addlMed + niit + stateTax;

    /* what payroll actually sends in */
    var fedWH = whRate * Math.min(payrollOrd, SUPP_CAP) + 0.37 * Math.max(0, payrollOrd - SUPP_CAP);
    var stateWithheld = payrollOrd * stateWh;
    var withheld = fedWH + stateWithheld + fica + addlMed;

    var gap = trueTax - withheld;

    /* safe harbour on the whole year's federal income tax */
    var totalFederalTax = fedOrdTaxFull + cgTax + niit + addlMed;
    var priorThreshold = (status === "mfs" ? 75000 : 150000);
    var priorPct = priorAGI > priorThreshold ? 1.10 : 1.00;
    var safeHarbor = Math.min(0.90 * totalFederalTax, priorPct * priorTax);
    var stillToPay = Math.max(0, safeHarbor - paid);
    var balanceDue = totalFederalTax - paid;

    /* ---- quarterly safe harbor verdict ----------------------------------
     * Form 2210 Part III splits the required annual payment into four equal
     * installments due April 15, June 15, September 15 and January 15. Withholding
     * is treated as paid evenly through the year, so the amount already in covers
     * every installment up to the one that has fallen due. */
    var quarterReq = safeHarbor * 0.25;
    var quarters = QUARTERS.map(function (q, i) {
      var cum = quarterReq * (i + 1);
      var passed = (i + 1) <= installmentsDue;
      var gap = passed ? Math.max(0, cum - paid) : 0;
      return {
        n: i + 1, label: q.label, due: q.due, cumulative: cum, required: quarterReq,
        paid: passed ? paid : null, shortfall: gap,
        status: !passed ? "upcoming" : (gap > 0.5 ? "short" : "met")
      };
    });
    var dueIndex = Math.max(0, Math.min(installmentsDue, 4) - 1);
    var requiredNow = installmentsDue > 0 ? quarterReq * installmentsDue : 0;
    var gapNow = Math.max(0, requiredNow - paid);
    var effective = equityTotal > 0 ? trueTax / equityTotal : 0;
    var withheldRate = equityTotal > 0 ? withheld / equityTotal : 0;

    function governing() {
      if (0.90 * totalFederalTax <= priorPct * priorTax) {
        return { rule: "ninety", label: "90% of this year's federal tax", amount: 0.90 * totalFederalTax };
      }
      return {
        rule: priorPct > 1 ? "prior110" : "prior100",
        label: (priorPct > 1 ? "110%" : "100%") + " of last year's federal tax",
        amount: priorPct * priorTax
      };
    }
    var gov = governing();

    return {
      input: {
        year: year, status: status, salary: salary, rsu: rsu, nso: nso, espp: espp, esppType: esppType,
        state: stateKey, stateRate: stateRate, stateWh: stateWh, whRate: whRate, vestFreq: vestFreq,
        priorTax: priorTax, priorAGI: priorAGI, paid: paid, paychecks: paychecks, itemized: itemized,
        installmentsDue: installmentsDue
      },
      state: st,
      equity: {
        ordinary: equityOrd, capital: equityGain, total: equityTotal,
        rsu: rsu, nso: nso, esppOrdinary: split.ordinary, esppCapital: split.capital
      },
      wages: { before: wagesBefore, after: wagesAfter, magi: magi },
      deduction: ded,
      taxable: { salary: taxableSalary, total: taxableTotal, ordinary: ordTaxableTotal },
      parts: {
        fedOrdinary: fedOrd, fedCapital: cgTax, fed: fed,
        ficaSS: ficaSS, ficaMed: ficaMed, fica: fica,
        addlMed: addlMed, niit: niit, state: stateTax
      },
      trueTax: trueTax,
      withholding: {
        fedRate: whRate, fed: fedWH, stateRate: stateWh, state: stateWithheld,
        fica: fica + addlMed, total: withheld
      },
      gap: gap,
      effectiveRate: effective,
      withheldRate: withheldRate,
      gapRate: equityTotal > 0 ? gap / equityTotal : 0,
      marginal: marginalRate(year, status, ordTaxableTotal),
      cgRate: capitalGainsRate(year, status, ordTaxableTotal),
      safeHarbor: {
        totalFederalTax: totalFederalTax, target: safeHarbor, priorPct: priorPct,
        priorThreshold: priorThreshold, priorAGI: priorAGI,
        ninetyPercent: 0.90 * totalFederalTax, priorYear: priorPct * priorTax,
        paid: paid, stillToPay: stillToPay, balanceDue: balanceDue,
        penaltyRisk: balanceDue > DE_MINIMIS && stillToPay > 0,
        deMinimis: DE_MINIMIS,
        governing: gov, quarters: quarters,
        installmentsDue: installmentsDue, requiredNow: requiredNow, gapNow: gapNow,
        gapPerPaycheck: paychecks > 0 ? gapNow / paychecks : 0
      },
      plan: {
        perQuarter: stillToPay / 4,
        perPaycheck: stillToPay / paychecks,
        perVest: Math.max(0, gap) / vestFreq,
        quarters: QUARTERS,
        paychecks: paychecks,
        vestFreq: vestFreq,
        step4c: stillToPay / paychecks,
        step4cCatchUp: paychecks > 0 ? gapNow / paychecks : 0
      },
      notes: buildNotes({
        status: status, year: year, equity: equityTotal, gap: gap, fedWH: fedWH,
        stateWh: stateWh, stateKey: stateKey, gapRate: equityTotal > 0 ? gap / equityTotal : 0,
        effective: equityTotal > 0 ? trueTax / equityTotal : 0,
        withheldRate: equityTotal > 0 ? withheld / equityTotal : 0,
        safeHarbor: safeHarbor, paid: paid, totalFederalTax: totalFederalTax,
        esppType: esppType, espp: espp, cgRate: capitalGainsRate(year, status, ordTaxableTotal)
      })
    };
  }

  function buildNotes(o) {
    var notes = [];
    if (o.equity <= 0) {
      notes.push({ kind: "info", text: "Add RSU, option or ESPP income to see the withholding gap." });
      return notes;
    }
    if (o.gap > 0) {
      notes.push({
        kind: "danger",
        text: "The equity really costs " + pct(o.effective, 1) + " in tax and payroll kept " + pct(o.withheldRate, 1) +
          ". The " + money(o.gap) + " difference lands in April."
      });
    }
    if (!o.stateWh && o.stateKey !== "WA" && o.stateKey !== "TX" && o.stateKey !== "FL") {
      notes.push({ kind: "warn", text: "Payroll withheld no state tax on the equity, so the state bill is part of the gap." });
    }
    if (o.paid >= o.safeHarbor && o.totalFederalTax > o.paid) {
      notes.push({ kind: "info", text: "You are inside the safe harbour but still owe " + money(o.totalFederalTax - o.paid) + " at filing — no penalty, still a cheque." });
    }
    if (o.esppType === "qualifying" && o.espp > 0) {
      notes.push({ kind: "info", text: "A qualifying ESPP disposition is split here as about 15% ordinary income and 85% long-term gain. Your Form 3922 and the actual holding period decide the real split." });
    }
    if (o.cgRate === 0.15 || o.cgRate === 0.20) {
      notes.push({ kind: "info", text: "The ESPP capital gain sits in the " + pct(o.cgRate, 0) + " band, stacked on top of your other taxable income." });
    }
    return notes;
  }

  function money(n) {
    if (n === null || n === undefined || !isFinite(n)) return "—";
    return (n < 0 ? "−$" : "$") + Math.abs(Math.round(n)).toLocaleString("en-US");
  }
  function pct(n, dp) {
    if (!isFinite(n)) return "—";
    return (n * 100).toFixed(dp === undefined ? 1 : dp) + "%";
  }
  function statusLabel(s) {
    return { single: "Single", mfj: "Married filing jointly", mfs: "Married filing separately", hoh: "Head of household" }[s] || s;
  }

  var api = {
    YEARS: YEARS, TAX: TAX, STATES: STATES, QUARTERS: QUARTERS, SUPP_CAP: SUPP_CAP, DE_MINIMIS: DE_MINIMIS,
    compute: compute, ordinaryTax: ordinaryTax, marginalRate: marginalRate,
    capitalGainsTax: capitalGainsTax, capitalGainsRate: capitalGainsRate, esppSplit: esppSplit,
    money: money, pct: pct, statusLabel: statusLabel, rate: rate
  };
  if (typeof module === "object" && module.exports) module.exports = api;
  root.LoodaRSU = api;
})(typeof globalThis !== "undefined" ? globalThis : this);

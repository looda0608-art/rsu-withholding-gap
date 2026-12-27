#!/usr/bin/env python3
"""Independent Python re-computation of the RSU / NSO / ESPP withholding engine.

Rebuilt from Rev. Proc. 2025-32 / 2026-35, the SSA wage base, 26 CFR
§31.3402(g)-1, IRC §3101(b)(2), §1411 and §6654 — no code shared with engine.js.

    python3 tests/crosscheck.py
"""
import json
import os
import sys

import quickjs

HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.dirname(HERE)

BRACKETS = {
    2026: {
        "single": [(0, .10), (12400, .12), (50400, .22), (105700, .24), (201775, .32), (256225, .35), (640600, .37)],
        "mfj": [(0, .10), (24800, .12), (100800, .22), (211400, .24), (403550, .32), (512450, .35), (768700, .37)],
        "mfs": [(0, .10), (12400, .12), (50400, .22), (105700, .24), (201775, .32), (256225, .35), (384350, .37)],
        "hoh": [(0, .10), (17700, .12), (67500, .22), (105700, .24), (201750, .32), (256200, .35), (640600, .37)],
    },
    2027: {
        "single": [(0, .10), (12800, .12), (52025, .22), (109125, .24), (208325, .32), (264550, .35), (661375, .37)],
        "mfj": [(0, .10), (25600, .12), (104050, .22), (218250, .24), (416650, .32), (529100, .35), (793650, .37)],
        "mfs": [(0, .10), (12800, .12), (52025, .22), (109125, .24), (208325, .32), (264550, .35), (396825, .37)],
        "hoh": [(0, .10), (18250, .12), (69650, .22), (109100, .24), (208300, .32), (264550, .35), (661350, .37)],
    },
}
STD = {2026: {"single": 16100, "mfj": 32200, "mfs": 16100, "hoh": 24150},
       2027: {"single": 16600, "mfj": 33200, "mfs": 16600, "hoh": 24925}}
LTCG = {2026: {"single": (49450, 545500), "mfj": (98900, 613700), "mfs": (49450, 306850), "hoh": (66200, 579600)},
        2027: {"single": (51050, 563200), "mfj": (102100, 633600), "mfs": (51050, 316800), "hoh": (68350, 598400)}}
SS_BASE = {2026: 184500, 2027: 192300}
STATE = {"CA": (0.1023, 0.093), "NY": (0.1170, 0.0685), "WA": (0.0, 0.0), "TX": (0.0, 0.0), "FL": (0.0, 0.0)}
NIIT = {"mfj": 250000, "mfs": 125000, "other": 200000}


def ordinary(year, status, ti):
    t = 0.0
    for i, (lo, rate) in enumerate(BRACKETS[year][status]):
        hi = BRACKETS[year][status][i + 1][0] if i + 1 < len(BRACKETS[year][status]) else float("inf")
        if ti > lo:
            t += (min(ti, hi) - lo) * rate
    return t


def cg_tax(year, status, ord_ti, gain):
    if gain <= 0:
        return 0.0
    z, f = LTCG[year][status]
    total = ord_ti + gain
    tax = 0.0
    cursor = ord_ti
    for stop, rate in ((z, 0.0), (f, 0.15), (float("inf"), 0.20)):
        s = min(total, stop)
        if s > cursor:
            tax += (s - cursor) * rate
            cursor = s
        if cursor >= total:
            break
    return tax


def thr(table, status):
    return table["mfj"] if status == "mfj" else table["mfs"] if status == "mfs" else table["other"]


def compute(i):
    year = i["year"]
    status = i["status"]
    salary = max(0.0, i["salary"])
    rsu = max(0.0, i.get("rsu", 0))
    nso = max(0.0, i.get("nso", 0))
    espp = max(0.0, i.get("espp", 0))
    qual = i.get("esppType", "qualifying") == "qualifying"
    espp_ord = espp * 0.15 if qual else espp
    espp_cap = espp * 0.85 if qual else 0.0

    eq_ord = rsu + nso + espp_ord
    eq_total = eq_ord + espp_cap

    ded = max(STD[year][status], i.get("itemized", 0.0))
    taxable_salary = max(0.0, salary - ded)
    taxable_total = max(0.0, salary + eq_ord + espp_cap - ded)
    ord_taxable = max(0.0, taxable_total - espp_cap)

    fed = (ordinary(year, status, ord_taxable) - ordinary(year, status, taxable_salary)) + \
        cg_tax(year, status, ord_taxable, espp_cap)

    before, after = salary, salary + eq_ord
    # IRC §3121(a)(22): statutory ESPP (§423) income is not FICA wages
    payroll_ord = rsu + nso
    fica_after = salary + payroll_ord
    ss_base = SS_BASE[year]
    ss_wages = max(0.0, min(fica_after, ss_base) - min(before, ss_base))
    fica = ss_wages * 0.062 + payroll_ord * 0.0145
    addl_thr = thr({"mfj": 250000, "mfs": 125000, "other": 200000}, status)
    addl = max(0.0, fica_after - max(before, addl_thr)) * 0.009
    magi = after + espp_cap
    niit = min(espp_cap, max(0.0, magi - thr(NIIT, status))) * 0.038
    st_wh, st_rate = STATE[i.get("state", "CA")]
    state_tax = eq_total * st_rate
    true_tax = fed + fica + addl + niit + state_tax

    wh_rate = i.get("whRate", 0.22)
    # IRC §421(b) / §423(c): no income tax withholding on statutory ESPP income
    fed_wh = wh_rate * min(payroll_ord, 1000000) + 0.37 * max(0.0, payroll_ord - 1000000)
    state_wh = payroll_ord * st_wh
    withheld = fed_wh + state_wh + fica + addl

    total_fed = ordinary(year, status, ord_taxable) + cg_tax(year, status, ord_taxable, espp_cap) + niit + addl
    prior_thr = 75000 if status == "mfs" else 150000
    pct = 1.10 if i.get("priorAGI", 0) > prior_thr else 1.00
    target = min(0.90 * total_fed, pct * i.get("priorTax", 0))
    paid = i.get("paid", 0.0)
    still = max(0.0, target - paid)
    q = target * 0.25
    due = max(0, min(4, int(i.get("installmentsDue", 3))))
    gap_now = max(0.0, q * due - paid)
    paychecks = max(1.0, float(i.get("paychecks", 12)))

    return dict(gap=true_tax - withheld, true_tax=true_tax,
                parts=dict(fed=fed, fica=fica, addl=addl, niit=niit, state=state_tax),
                withheld=withheld, state_wh=state_wh, fed_wh=fed_wh,
                target=target, still=still, prior_pct=pct, prior_thr=prior_thr,
                step4c=still / paychecks, catch=gap_now / paychecks, gap_now=gap_now,
                total_fed=total_fed)


SCEN = [
    dict(year=2027, status="mfj", salary=220000, rsu=120000, nso=0, espp=15000, esppType="qualifying",
         state="CA", whRate=0.22, stateWh=0.1023, stateRate=0.093, priorTax=52000, priorAGI=350000,
         paid=48000, paychecks=12, itemized=0, installmentsDue=3),
    dict(year=2027, status="single", salary=180000, rsu=300000, nso=50000, espp=0, esppType="qualifying",
         state="CA", whRate=0.22, priorTax=60000, priorAGI=200000, paid=40000, paychecks=18, itemized=15000,
         installmentsDue=2),
    dict(year=2026, status="mfj", salary=400000, rsu=200000, nso=0, espp=40000, esppType="disqualifying",
         state="CA", whRate=0.22, priorTax=110000, priorAGI=1200000, paid=120000, paychecks=6, itemized=40000,
         installmentsDue=4),
    dict(year=2026, status="mfs", salary=250000, rsu=150000, nso=0, espp=0, esppType="qualifying",
         state="NY", whRate=0.22, priorTax=70000, priorAGI=74000, paid=65000, paychecks=12, itemized=0,
         installmentsDue=1),
    dict(year=2027, status="hoh", salary=120000, rsu=60000, nso=0, espp=8000, esppType="qualifying",
         state="WA", whRate=0.22, priorTax=18000, priorAGI=90000, paid=14000, paychecks=24, itemized=0,
         installmentsDue=0),
    dict(year=2026, status="single", salary=150000, rsu=1200000, nso=200000, espp=0, esppType="qualifying",
         state="CA", whRate=0.22, priorTax=300000, priorAGI=900000, paid=250000, paychecks=10, itemized=20000,
         installmentsDue=3),
    dict(year=2027, status="mfj", salary=60000, rsu=20000, nso=0, espp=3000, esppType="disqualifying",
         state="TX", whRate=0.22, priorTax=4000, priorAGI=80000, paid=3000, paychecks=26, itemized=0,
         installmentsDue=4),
    dict(year=2026, status="mfj", salary=220000, rsu=120000, nso=0, espp=15000, esppType="qualifying",
         state="CA", whRate=0.37, priorTax=52000, priorAGI=350000, paid=48000, paychecks=12, itemized=0,
         installmentsDue=3),
]

FAILS = []
N = [0]


def cmp(tag, a, b, tol=0.02):
    N[0] += 1
    if abs(float(a) - float(b)) > tol:
        FAILS.append(f"{tag}: js={a} py={b}")


def main():
    ctx = quickjs.Context()
    ctx.eval("var globalThis_ = globalThis; var console={log:function(){}};")
    with open(os.path.join(REPO, "engine.js"), encoding="utf-8") as fh:
        ctx.eval(fh.read())
    for idx, sc in enumerate(SCEN, 1):
        py = compute(sc)
        js = json.loads(ctx.eval("JSON.stringify(LoodaRSU.compute(" + json.dumps(sc) + "))"))
        tag = f"#{idx} {sc['year']}/{sc['status']}/{sc['state']}"
        cmp(tag + " true tax", js["trueTax"], py["true_tax"])
        cmp(tag + " gap", js["gap"], py["gap"])
        cmp(tag + " federal part", js["parts"]["fed"], py["parts"]["fed"])
        cmp(tag + " FICA", js["parts"]["fica"], py["parts"]["fica"])
        cmp(tag + " additional Medicare", js["parts"]["addlMed"], py["parts"]["addl"])
        cmp(tag + " NIIT", js["parts"]["niit"], py["parts"]["niit"])
        cmp(tag + " state tax", js["parts"]["state"], py["parts"]["state"])
        cmp(tag + " fed withheld", js["withholding"]["fed"], py["fed_wh"])
        cmp(tag + " state withheld", js["withholding"]["state"], py["state_wh"])
        cmp(tag + " withheld total", js["withholding"]["total"], py["withheld"])
        cmp(tag + " safe harbor target", js["safeHarbor"]["target"], py["target"])
        cmp(tag + " still to pay", js["safeHarbor"]["stillToPay"], py["still"])
        cmp(tag + " prior-year pct", js["safeHarbor"]["priorPct"], py["prior_pct"])
        cmp(tag + " prior-year threshold", js["safeHarbor"]["priorThreshold"], py["prior_thr"])
        cmp(tag + " Step 4(c) per paycheck", js["plan"]["step4c"], py["step4c"])
        cmp(tag + " catch-up per paycheck", js["plan"]["step4cCatchUp"], py["catch"])
        cmp(tag + " gap now", js["safeHarbor"]["gapNow"], py["gap_now"])
        cmp(tag + " total federal tax", js["safeHarbor"]["totalFederalTax"], py["total_fed"])
    print(f"RSU cross-check: {N[0]} comparisons over {len(SCEN)} scenarios, {len(FAILS)} mismatches")
    for f in FAILS[:40]:
        print("  x " + f)
    return 1 if FAILS else 0


if __name__ == "__main__":
    sys.exit(main())

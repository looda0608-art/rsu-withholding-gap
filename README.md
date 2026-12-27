# RSU Withholding Gap & Safe Harbor Calculator (2026)

Your employer withholds 22% on RSU vesting and NSO exercise — and nothing at all on a statutory §423 ESPP sale — but your real rate may be 24%, 32% or higher. This tool shows what the equity slice actually costs, the gap payroll left behind, the W-4 Step 4(c) amount that closes it, and the safe harbor that avoids the Form 2210 underpayment penalty.

**Live tool:** https://loodatools.com/rsu-withholding-gap/

## What it answers

- **The equity slice** — RSU vest value, NSO spread and ESPP discount counted at the right character (ordinary vs capital), against the 2026/2027 brackets and standard deduction.
- **What payroll withheld** — the 22% flat supplemental rate (37% above $1,000,000), the wages already reported, and the dollar shortfall that is left.
- **W-4 Step 4(c)** — the extra withholding per remaining paycheck to cover the gap inside the same tax year.
- **Safe harbor verdict** — 90% of this year's tax, or 100%/110% of last year's return (IRC §6654), which rule actually governs, the amount to pay, and the quarterly deadlines with each quarter's shortfall.
- **State treatment** — the state rate the withholding should have used (and the states with no income tax, plus a note on NYC/Yonkers local tax).
- Shareable link, copy summary, PNG result card.

## Files

```
index.html      page, SEO meta, FAQ JSON-LD, GA4
engine.js       pure calculation engine (browser + QuickJS)
app.js          UI, share URL, copy summary, PNG result card
style.css       styles
tests/          engine tests (hand-computed), headless Chromium verification
run_tests_quickjs.py   runs the engine test file through QuickJS
404.html robots.txt sitemap.xml og.png
```

## Sources

IRC §3402(g) supplemental wage withholding; IRC §6654 and Form 2210 (including Schedule AI annualized income); 2026 Form W-4 (Step 4(c), Deductions Worksheet); Rev. Proc. 2025-32 (2026 brackets and standard deduction); Rev. Proc. 2026-35 (2027); state revenue department withholding tables. Every expectation in the test file is computed by hand from the statute or the form, not read back from the engine.

## Privacy & usage

No sign-up, no account. Vest amounts, salaries and tax figures stay in the browser — nothing is uploaded or stored on a server. Estimates for education only — not tax advice.

Part of [LoodaTools](https://loodatools.com/) — free, browser-local calculators and file tools. [English hub](https://loodatools.com/en/) · [한국어 허브](https://loodatools.com/) · [About](https://loodatools.com/about/) · [Privacy](https://loodatools.com/privacy/)

## Related calculators

| Calculator | Live | What it pairs with |
|---|---|---|
| Schedule 1-A stack + W-4 Step 4(b) | https://loodatools.com/schedule-1a-w4/ | the other W-4 box, for tips/overtime/senior/car-loan deductions |
| CA & CO state AMT | https://loodatools.com/ca-co-amt-calc/ | ISO exercises that also trigger state AMT |
| Tax-loss harvesting | https://loodatools.com/tax-harvest/ | offset the capital gain a vest or sale creates |
| CliffMap — US federal tax cliffs | https://loodatools.com/cliffmap/ | where the extra equity income lands among the 2026 cliffs |
| Roth conversion + IRMAA | https://loodatools.com/roth-irmaa-optimizer/ | use the same marginal rate to decide on a conversion |

## Keywords

**English:** RSU withholding 22% not enough, RSU tax calculator 2026, supplemental wage withholding gap, NSO exercise tax calculator, ESPP disqualifying disposition tax, W-4 Step 4(c) extra withholding, Form 2210 safe harbor, 110% prior year safe harbor, underpayment penalty calculator, equity compensation tax, no sign-up tax calculator

**한국어:** RSU 원천징수 계산기, 양도제한조건부주식 세금, 스톡옵션 세금 계산, ESPP 세금, 미국 원천징수 부족분, W-4 추가 원천징수, 언더페이먼트 페널티, 무가입 세금 계산기

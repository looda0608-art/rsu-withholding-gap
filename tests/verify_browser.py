#!/usr/bin/env python3
"""Headless Chromium verification of the RSU withholding page.

    LD_LIBRARY_PATH=/workspace/.libs/usr/lib/x86_64-linux-gnu:/workspace/.libs/gl \
        python3 tests/verify_browser.py
"""
import http.server
import json
import math
import os
import socketserver
import sys
import threading

import quickjs
from playwright.sync_api import sync_playwright

HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.dirname(HERE)
SHOTS = os.path.join(HERE, "shots")
PORT = 8782
BASE = f"http://127.0.0.1:{PORT}"

os.makedirs(SHOTS, exist_ok=True)
results = []


def check(name, cond, detail=""):
    results.append({"name": name, "ok": bool(cond), "detail": str(detail)[:400]})
    print(("  ok   " if cond else "  FAIL ") + name + ((" — " + str(detail)[:240]) if (detail and not cond) else ""))


def money(n):
    return ("−$" if n < 0 else "$") + f"{int(math.floor(abs(n) + 0.5)):,}"


def engine():
    ctx = quickjs.Context()
    ctx.eval("var window = globalThis; var console = { log: function(){} };")
    with open(os.path.join(REPO, "engine.js"), encoding="utf-8") as f:
        ctx.eval(f.read())
    return ctx


class Handler(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *a, **kw):
        super().__init__(*a, directory=REPO, **kw)

    def log_message(self, *a):
        pass


SCEN = ("{year:2027,status:'mfj',salary:220000,rsu:120000,vestFreq:4,nso:0,espp:15000,"
        "esppType:'qualifying',state:'CA',stateWh:0.1023,stateRate:0.093,whRate:0.22,"
        "priorTax:52000,priorAGI:350000,paid:48000,paychecks:12,itemized:0,installmentsDue:3}")


def main():
    ctx = engine()
    socketserver.TCPServer.allow_reuse_address = True
    httpd = socketserver.TCPServer(("127.0.0.1", PORT), Handler)
    threading.Thread(target=httpd.serve_forever, daemon=True).start()
    try:
        with sync_playwright() as p:
            browser = p.chromium.launch(args=["--no-sandbox"])
            page = browser.new_context(viewport={"width": 1280, "height": 1000},
                                       accept_downloads=True).new_page()
            errors, console = [], []
            page.on("pageerror", lambda e: errors.append(str(e)))
            page.on("console", lambda m: console.append((m.type, m.text)) if m.type == "error" else None)
            page.goto(BASE + "/", wait_until="load")
            page.wait_for_timeout(400)

            r = json.loads(ctx.eval("JSON.stringify(LoodaRSU.compute(%s))" % SCEN))
            sh = r["safeHarbor"]

            check("no page errors", not errors, errors[:3])
            check("no console errors", not console, console[:3])
            check("GA4 present", page.evaluate("!!document.querySelector('script[src*=\"googletagmanager\"]')"))
            title = page.title()
            check("title within 35-60 chars", 35 <= len(title) <= 60, (len(title), title))
            check("canonical intact", page.get_attribute("link[rel=canonical]", "href") == "https://loodatools.com/rsu-withholding-gap/")
            check("og:image intact", "og.png" in (page.get_attribute("meta[property='og:image']", "content") or ""))
            check("E-E-A-T bar intact", page.locator("aside.eat").count() == 1)
            check("feedback banner intact", page.locator("aside.idb").count() == 1)

            check("gap unchanged", page.inner_text("#bigGap") == "+" + money(r["gap"]), (page.inner_text("#bigGap"), r["gap"]))
            check("safe harbor stat unchanged", page.inner_text("#kSafe") == money(sh["target"]),
                  (page.inner_text("#kSafe"), sh["target"]))

            # W-4 Step 4(c) card
            check("Step 4(c) per paycheck", page.inner_text("#s4cBig") == money(r["plan"]["perPaycheck"]),
                  (page.inner_text("#s4cBig"), money(r["plan"]["perPaycheck"])))
            check("Step 4(c) is $659", page.inner_text("#s4cBig") == "$659", page.inner_text("#s4cBig"))
            check("Step 4(c) catch-up shown", page.inner_text("#s4cCatch") == money(r["plan"]["step4cCatchUp"]),
                  (page.inner_text("#s4cCatch"), r["plan"]["step4cCatchUp"]))
            check("catch-up reads zero when covered", page.inner_text("#s4cCatch") == "$0", page.inner_text("#s4cCatch"))
            check("Step 4(c) note explains even payment", "paid evenly" in page.inner_text("#s4cNote"),
                  page.inner_text("#s4cNote")[:160])

            # quarterly verdict
            check("verdict names the 90% rule", "90% of this year's" in page.inner_text("#safeVerdict"),
                  page.inner_text("#safeVerdict")[:200])
            check("verdict shows both lines", money(sh["ninetyPercent"]) in page.inner_text("#safeVerdict")
                  and money(sh["priorYear"]) in page.inner_text("#safeVerdict"), page.inner_text("#safeVerdict"))
            qrows = page.eval_on_selector_all("#qBody tr", "e => e.length")
            check("four installment rows", qrows == 4, qrows)
            qt = page.inner_text("#qBody")
            check("Q1 cumulative shown", money(sh["quarters"][0]["cumulative"]) in qt, qt[:120])
            check("Q4 cumulative shown", money(sh["quarters"][3]["cumulative"]) in qt, qt[-120:])
            check("met status shown", "Met" in qt)
            check("upcoming status shown", "Upcoming" in qt)
            check("Schedule AI note", "Schedule AI" in page.inner_text("#safeNotes"))

            # changing the deadline moves the catch-up
            page.select_option("#installmentsDue", "3")
            page.fill("#paid", "20000")
            page.wait_for_timeout(300)
            r2 = json.loads(ctx.eval("JSON.stringify(LoodaRSU.compute(%s))" % SCEN.replace("paid:48000", "paid:20000")))
            check("catch-up per paycheck recomputed", page.inner_text("#s4cCatch") == money(r2["plan"]["step4cCatchUp"]),
                  (page.inner_text("#s4cCatch"), r2["plan"]["step4cCatchUp"]))
            check("short rows appear", "Short" in page.inner_text("#qBody"))
            check("verdict reports the missing amount", money(r2["safeHarbor"]["stillToPay"]) in page.inner_text("#safeVerdict"),
                  page.inner_text("#safeVerdict")[:200])

            page.select_option("#installmentsDue", "0")
            page.wait_for_timeout(250)
            check("no deadline passed → no catch-up", page.inner_text("#s4cCatch") == "$0", page.inner_text("#s4cCatch"))
            check("all rows upcoming", page.inner_text("#qBody").count("Upcoming") == 4, page.inner_text("#qBody"))
            page.select_option("#installmentsDue", "3")
            page.fill("#paid", "48000")
            page.wait_for_timeout(250)

            check("compare table has four columns", page.eval_on_selector_all("#compare table thead th", "e => e.length") == 4)
            check("compare table names Step 4(c)", "Step 4(c)" in page.inner_text("#compare"))
            check("official links present",
                  page.eval_on_selector_all("#compare a[href^='https://']", "e => e.length") >= 5)

            # --- v2 surface: safe-harbor threshold, state gap, comparison table
            check("v2 badge present", "v2" in page.inner_text(".badges"), page.inner_text(".badges")[:90])
            check("update log present", page.locator(".updatelog").count() == 1)
            check("dateModified is 2026-12-17",
                  "2026-12-17" in (page.evaluate("document.querySelector('script[type=\"application/ld+json\"]').textContent") or ""))
            sh = r["safeHarbor"]
            check("verdict states the prior-year AGI line", money(sh["priorThreshold"]) in page.inner_text("#safeVerdict"),
                  page.inner_text("#safeVerdict")[:260])
            state_gap = r["parts"]["state"] - r["withholding"]["state"]
            tbl = page.inner_text("#tbody")
            check("state gap row shown", "State gap" in tbl, tbl[-260:])
            check("state gap value matches the engine", money(state_gap) in tbl, tbl[-260:])
            check("payroll taxes flagged as fully withheld", "Payroll taxes withheld in full" in tbl, tbl[-260:])
            check("RSU vs NSO vs ESPP table present", page.locator("#kinds table tbody tr").count() == 7,
                  page.locator("#kinds table tbody tr").count())
            check("comparison table separates FICA treatment", "FICA" in page.inner_text("#kinds"))
            check("hint states the $1M line is cumulative per employer",
                  "cumulative" in page.inner_text("#inputs").lower(), page.inner_text("#inputs")[:200])
            check("MFS $75,000 threshold documented",
                  "75,000" in page.evaluate("document.querySelector('#faq').textContent"),
                  page.evaluate("document.querySelector('#faq').textContent")[:200])

            with page.expect_download(timeout=15000) as dl:
                page.click("#pngBtn")
            dl.value.save_as(os.path.join(SHOTS, "card.png"))
            from PIL import Image
            check("PNG card is 1080x1350", Image.open(os.path.join(SHOTS, "card.png")).size == (1080, 1350))

            page.screenshot(path=os.path.join(SHOTS, "desktop.png"), full_page=True)
            check("no overflow at 1280", page.evaluate("document.documentElement.scrollWidth <= window.innerWidth + 1"),
                  page.evaluate("[document.documentElement.scrollWidth, window.innerWidth]"))

            page.set_viewport_size({"width": 390, "height": 844})
            page.goto(BASE + "/", wait_until="load")
            page.wait_for_timeout(400)
            page.screenshot(path=os.path.join(SHOTS, "mobile.png"), full_page=True)
            over = page.evaluate("""() => {
                const vw = window.innerWidth, bad = [];
                document.querySelectorAll('body *').forEach(el => {
                    const r = el.getBoundingClientRect();
                    if (r.width > 0 && (r.right > vw + 1.5 || r.left < -1.5)) {
                        const st = getComputedStyle(el);
                        if (st.position === 'absolute' || st.position === 'fixed') return;
                        let a = el.parentElement;
                        while (a && a !== document.body) {
                            const s2 = getComputedStyle(a);
                            if (s2.overflowX === 'auto' || s2.overflowX === 'scroll') return;
                            a = a.parentElement;
                        }
                        bad.push(el.tagName + (el.id ? '#' + el.id : '') + ' ' + Math.round(r.left) + '..' + Math.round(r.right));
                    }
                });
                return bad.slice(0, 5);
            }""")
            check("no element overflows at 390", not over, over)
            check("no sideways scroll at 390", page.evaluate("document.documentElement.scrollWidth <= window.innerWidth + 1"),
                  page.evaluate("[document.documentElement.scrollWidth, window.innerWidth]"))
            check("Step 4(c) card visible at 390", page.is_visible("#s4cBig"))
            check("quarterly table scrolls inside its wrap",
                  page.evaluate("(() => {const w=document.querySelector('#safeCard .table-wrap');return w.scrollWidth>=w.clientWidth;})()"))

            page.click("#themeBtn")
            page.wait_for_timeout(250)
            page.screenshot(path=os.path.join(SHOTS, "mobile-dark.png"), full_page=True)
            check("dark mode keeps the Step 4(c) figure", "$" in page.inner_text("#s4cBig"), page.inner_text("#s4cBig"))
            browser.close()
    finally:
        httpd.shutdown()

    failed = [r for r in results if not r["ok"]]
    print(f"\n{len(results) - len(failed)}/{len(results)} browser checks passed")
    with open(os.path.join(HERE, "browser-report.json"), "w") as f:
        json.dump(results, f, indent=1)
    if failed:
        sys.exit(1)


if __name__ == "__main__":
    main()

#!/usr/bin/env python3
"""Run the w2-vs-1099-cost engine tests through QuickJS (no Node here).

    python3 run_tests_quickjs.py
"""
import json
import os
import sys

import quickjs

HERE = os.path.dirname(os.path.abspath(__file__))
REPO = HERE

ctx = quickjs.Context()
ctx.eval("var window = globalThis; var console = { log: function(){}, error: function(){} };")
for name in ("engine.js", "tests/engine.test.js"):
    with open(os.path.join(REPO, name), encoding="utf-8") as f:
        ctx.eval(f.read())

res = json.loads(ctx.eval("JSON.stringify(window.__loodaRSUTests)"))
print(f"RSU withholding engine tests: {res['pass']} passed, {res['fail']} failed of {res['total']}")
for f in res["failures"]:
    print("  x " + f)
sys.exit(1 if res["fail"] else 0)

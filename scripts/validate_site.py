#!/usr/bin/env python3
"""Validate index.html and data JSON files before deploying to GitHub Pages."""

from __future__ import annotations

import json
import re
import subprocess
import sys
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
HTML_PATH = ROOT / "index.html"
JSON_PATHS = [
    ROOT / "data" / "portfolio.json",
    ROOT / "data" / "nav_history.json",
    ROOT / "data" / "daily_market.json",
]

REQUIRED_MARKERS = [
    "RESEARCH STUDY: IPO LOCKUP BACKTEST START",
    "RESEARCH STUDY: IPO LOCKUP BACKTEST END",
    "RESEARCH STUDY: CRYPTO FINTECH TRIO START",
    "RESEARCH STUDY: CRYPTO FINTECH TRIO END",
    "JOURNAL PNL CHART START",
    "JOURNAL PNL CHART END",
    "AUTO MARKET HYDRATION START",
    "AUTO MARKET HYDRATION END",
]


def main() -> int:
    html = HTML_PATH.read_text(encoding="utf-8")

    # 1. Required markers intact
    for marker in REQUIRED_MARKERS:
        if marker not in html:
            print(f"[fail] Missing required marker in index.html: {marker}", file=sys.stderr)
            return 1
    print(f"[ok] All {len(REQUIRED_MARKERS)} structural markers present")

    # 2. Validate all inline <script> blocks with node --check
    scripts = re.findall(r"<script[^>]*>(.*?)</script>", html, re.S)
    checked = 0
    for idx, src in enumerate(scripts):
        if not src.strip():
            continue
        with tempfile.NamedTemporaryFile("w", suffix=".js", encoding="utf-8", delete=False) as tf:
            tf.write(src)
            tmp_path = Path(tf.name)
        try:
            res = subprocess.run(["node", "--check", str(tmp_path)], capture_output=True, text=True)
            if res.returncode != 0:
                print(f"[fail] JS syntax error in <script> #{idx}:\n{res.stderr}", file=sys.stderr)
                return 1
            checked += 1
        finally:
            tmp_path.unlink(missing_ok=True)
    print(f"[ok] Passed node --check on {checked} script blocks")

    # 3. Validate custom blocks contain zero exclamation marks in strings and zero Traditional-only CJK
    custom_blocks = [
        ("IPO LOCKUP BACKTEST", r"/\* RESEARCH STUDY: IPO LOCKUP BACKTEST START \*/(.*?)/\* RESEARCH STUDY: IPO LOCKUP BACKTEST END \*/"),
        ("CRYPTO FINTECH TRIO", r"/\* RESEARCH STUDY: CRYPTO FINTECH TRIO START \*/(.*?)/\* RESEARCH STUDY: CRYPTO FINTECH TRIO END \*/"),
        ("JOURNAL PNL CHART", r"/\* JOURNAL PNL CHART START \*/(.*?)/\* JOURNAL PNL CHART END \*/"),
        ("AUTO MARKET HYDRATION", r"/\* AUTO MARKET HYDRATION START \*/(.*?)/\* AUTO MARKET HYDRATION END \*/"),
    ]
    for name, pattern in custom_blocks:
        matches = re.findall(pattern, html, re.S)
        for m in matches:
            strings = re.findall(r'"([^"]*)"|\'([^\']*)\'', m)
            flat = "".join(a + b for a, b in strings)
            if "!" in flat or "！" in flat:
                print(f"[fail] Exclamation mark found in custom block: {name}", file=sys.stderr)
                return 1
            non_gb = sorted(set(ch for ch in flat if "\u4e00" <= ch <= "\u9fff" and not ch.encode("gb2312", "ignore")))
            if non_gb:
                print(f"[fail] Non-GB2312 (likely Traditional) chars in {name}: {non_gb}", file=sys.stderr)
                return 1
    print("[ok] Custom blocks passed zero-exclamation & Simplified Chinese checks")

    # 4. Validate JSON data files
    for jp in JSON_PATHS:
        if jp.exists():
            json.loads(jp.read_text(encoding="utf-8"))
            print(f"[ok] Valid JSON: {jp.relative_to(ROOT)}")

    return 0


if __name__ == "__main__":
    raise SystemExit(main())

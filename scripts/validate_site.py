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
    "RESEARCH STUDY: STABLECOIN TBILL CHAIN START",
    "RESEARCH STUDY: STABLECOIN TBILL CHAIN END",
    "JOURNAL PNL CHART START",
    "JOURNAL PNL CHART END",
    "AUTO MARKET HYDRATION START",
    "AUTO MARKET HYDRATION END",
    "OFFHOURS PANEL START",
    "OFFHOURS PANEL END",
]

EXTERNAL_JS_FILES = [
    ROOT / "assets" / "offhours.js",
]


JS_TOKEN_RE = re.compile(r'/\*.*?\*/|//[^\n]*|"(?:\\.|[^"\\\n])*"|\'(?:\\.|[^\'\\\n])*\'', re.S)


def extract_js_strings(src_text: str) -> str:
    parts: list[str] = []
    for m in JS_TOKEN_RE.finditer(src_text):
        tok = m.group(0)
        if tok.startswith("/*") or tok.startswith("//"):
            continue
        parts.append(tok[1:-1])
    return "".join(parts)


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
    print(f"[ok] Passed node --check on {checked} inline script blocks")

    # 2b. Validate external JS assets with node --check and string checks
    for js_path in EXTERNAL_JS_FILES:
        if not js_path.exists():
            print(f"[fail] Missing external JS asset: {js_path.relative_to(ROOT)}", file=sys.stderr)
            return 1
        res = subprocess.run(["node", "--check", str(js_path)], capture_output=True, text=True)
        if res.returncode != 0:
            print(f"[fail] JS syntax error in {js_path.relative_to(ROOT)}:\n{res.stderr}", file=sys.stderr)
            return 1
        flat = extract_js_strings(js_path.read_text(encoding="utf-8"))
        if "!" in flat or "！" in flat:
            print(f"[fail] Exclamation mark found in {js_path.relative_to(ROOT)}", file=sys.stderr)
            return 1
        non_gb = sorted(set(ch for ch in flat if "\u4e00" <= ch <= "\u9fff" and not ch.encode("gb2312", "ignore")))
        if non_gb:
            print(f"[fail] Non-GB2312 (likely Traditional) chars in {js_path.relative_to(ROOT)}: {non_gb}", file=sys.stderr)
            return 1
        print(f"[ok] Validated external JS: {js_path.relative_to(ROOT)}")

    # 3. Validate custom blocks contain zero exclamation marks in strings and zero Traditional-only CJK
    custom_blocks = [
        ("IPO LOCKUP BACKTEST", r"/\* RESEARCH STUDY: IPO LOCKUP BACKTEST START \*/(.*?)/\* RESEARCH STUDY: IPO LOCKUP BACKTEST END \*/"),
        ("CRYPTO FINTECH TRIO", r"/\* RESEARCH STUDY: CRYPTO FINTECH TRIO START \*/(.*?)/\* RESEARCH STUDY: CRYPTO FINTECH TRIO END \*/"),
        ("STABLECOIN TBILL CHAIN", r"/\* RESEARCH STUDY: STABLECOIN TBILL CHAIN START \*/(.*?)/\* RESEARCH STUDY: STABLECOIN TBILL CHAIN END \*/"),
        ("JOURNAL PNL CHART", r"/\* JOURNAL PNL CHART START \*/(.*?)/\* JOURNAL PNL CHART END \*/"),
        ("AUTO MARKET HYDRATION", r"/\* AUTO MARKET HYDRATION START \*/(.*?)/\* AUTO MARKET HYDRATION END \*/"),
    ]
    for name, pattern in custom_blocks:
        matches = re.findall(pattern, html, re.S)
        for m in matches:
            flat = extract_js_strings(m)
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

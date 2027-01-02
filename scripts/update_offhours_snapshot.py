#!/usr/bin/env python3
"""Fetch read-only Hyperliquid 24/7 market snapshot (Trade.xyz HIP-3 + core BTC)
for the off-hours watch panel fallback branch (`data-live`).

Zero external pip dependencies (Python 3.12 stdlib only).
"""

from __future__ import annotations

import datetime as dt
import json
import sys
import urllib.error
import urllib.request
from pathlib import Path

API_URL = "https://api.hyperliquid.xyz/info"
USER_AGENT = "mokmok-trade-offhours/1.0"

TRACKED_XYZ = {
    "SP500", "XYZ100", "CL", "BRENTOIL", "GOLD", "SILVER", "COPPER",
    "TLT", "JPY", "EUR",
    "NVDA", "AAPL", "MSFT", "GOOGL", "AMZN", "META", "TSLA",
    "SKHY", "SKHX", "MU", "TSM", "SOXL", "SOXS",
    "ANT", "SPCX", "RKLB", "CRCL", "COIN", "MSTR", "HOOD", "STRC",
}
TRACKED_CORE = {"BTC", "ETH"}


def probe_cors() -> None:
    """Log Hyperliquid /info CORS preflight headers for diagnostics."""
    req = urllib.request.Request(
        API_URL,
        method="OPTIONS",
        headers={
            "Origin": "https://mokmok222.github.io",
            "Access-Control-Request-Method": "POST",
            "Access-Control-Request-Headers": "content-type",
            "User-Agent": USER_AGENT,
        },
    )
    try:
        with urllib.request.urlopen(req, timeout=10) as resp:
            hdrs = {k.lower(): v for k, v in resp.headers.items()}
            print(
                "[diag] OPTIONS status=", resp.status,
                "acao=", hdrs.get("access-control-allow-origin"),
                "acah=", hdrs.get("access-control-allow-headers"),
                "acam=", hdrs.get("access-control-allow-methods"),
            )
    except Exception as exc:
        print(f"[diag] OPTIONS probe error: {exc}")


def post_info(payload: dict) -> object:
    data = json.dumps(payload).encode("utf-8")
    req = urllib.request.Request(
        API_URL,
        data=data,
        method="POST",
        headers={
            "Content-Type": "application/json",
            "Origin": "https://mokmok222.github.io",
            "User-Agent": USER_AGENT,
        },
    )
    with urllib.request.urlopen(req, timeout=20) as resp:
        raw = resp.read().decode("utf-8")
        return json.loads(raw)


def extract_subset(raw_resp: object, dex_prefix: str, wanted: set[str]) -> dict[str, dict]:
    if not isinstance(raw_resp, list) or len(raw_resp) < 2:
        raise RuntimeError(f"Unexpected Hyperliquid response shape for dex={dex_prefix!r}")
    meta = raw_resp[0] if isinstance(raw_resp[0], dict) else {}
    ctxs = raw_resp[1] if isinstance(raw_resp[1], list) else []
    universe = meta.get("universe") if isinstance(meta.get("universe"), list) else []

    out: dict[str, dict] = {}
    for u, c in zip(universe, ctxs):
        if not isinstance(u, dict) or not isinstance(c, dict):
            continue
        if u.get("isDelisted"):
            continue
        full_name = str(u.get("name") or "")
        bare = full_name.split(":", 1)[1] if ":" in full_name else full_name
        if bare not in wanted and full_name not in wanted:
            continue
        key = full_name if (dex_prefix and ":" in full_name) else (f"{dex_prefix}:{bare}" if dex_prefix else bare)
        out[key] = {
            "name": full_name,
            "maxLeverage": u.get("maxLeverage"),
            "markPx": c.get("markPx"),
            "oraclePx": c.get("oraclePx"),
            "midPx": c.get("midPx"),
            "prevDayPx": c.get("prevDayPx"),
            "dayNtlVlm": c.get("dayNtlVlm"),
            "openInterest": c.get("openInterest"),
            "funding": c.get("funding"),
            "impactPxs": c.get("impactPxs"),
        }
    return out


def main() -> int:
    out_path = Path(sys.argv[1]) if len(sys.argv) > 1 else Path("offhours_live.json")

    probe_cors()

    xyz_raw = post_info({"type": "metaAndAssetCtxs", "dex": "xyz"})
    core_raw = post_info({"type": "metaAndAssetCtxs"})

    xyz_map = extract_subset(xyz_raw, "xyz", TRACKED_XYZ)
    core_map = extract_subset(core_raw, "", TRACKED_CORE)

    missing_xyz = sorted(s for s in TRACKED_XYZ if f"xyz:{s}" not in xyz_map)
    print(f"[ok] Fetched xyz={len(xyz_map)} core={len(core_map)} missing_xyz={missing_xyz}")

    snapshot = {
        "schema_version": 1,
        "generated_at_utc": dt.datetime.now(dt.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "source": "github-actions-hyperliquid-snapshot",
        "xyz": xyz_map,
        "core": core_map,
    }
    out_path.parent.mkdir(parents=True, exist_ok=True)
    out_path.write_text(json.dumps(snapshot, ensure_ascii=False, separators=(",", ":")) + "\n", encoding="utf-8")
    print(f"[ok] Wrote {out_path} ({out_path.stat().st_size} bytes)")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

#!/usr/bin/env python3
"""Fetch official US post-close market data and update data/daily_market.json.

Uses only the Python standard library (zero external pip dependencies).
Designed to run via GitHub Actions every weekday after US market close
(16:30+ America/New_York) or manually via workflow_dispatch / CLI.
"""

from __future__ import annotations

import argparse
import datetime as dt
import json
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path
from zoneinfo import ZoneInfo

ROOT = Path(__file__).resolve().parent.parent
PORTFOLIO_PATH = ROOT / "data" / "portfolio.json"
HISTORY_PATH = ROOT / "data" / "nav_history.json"
OUTPUT_PATH = ROOT / "data" / "daily_market.json"

NY_TZ = ZoneInfo("America/New_York")
USER_AGENT = "Mozilla/5.0"


def fetch_yahoo_chart(symbol: str, range_str: str = "10d") -> dict:
    """Query Yahoo Finance v8 chart API with query1 -> query2 fallback and gentle retry."""
    encoded = urllib.parse.quote(symbol, safe="")
    last_err: Exception | None = None
    hosts = ("query1.finance.yahoo.com", "query2.finance.yahoo.com")
    for attempt in range(3):
        for host in hosts:
            url = f"https://{host}/v8/finance/chart/{encoded}?range={range_str}&interval=1d"
            req = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
            try:
                with urllib.request.urlopen(req, timeout=15) as resp:
                    payload = json.loads(resp.read().decode("utf-8"))
                result = payload.get("chart", {}).get("result")
                if result:
                    return result[0]
            except Exception as exc:
                last_err = exc
                time.sleep(0.5 * (attempt + 1))
        time.sleep(1.5 * (attempt + 1))
    raise RuntimeError(f"Failed to fetch {symbol}: {last_err}")


def extract_completed_quote(symbol: str, allow_intraday: bool, now_ny: dt.datetime) -> dict:
    """Return latest completed daily close, previous close, daily % change, and 52W anchors."""
    res = fetch_yahoo_chart(symbol, range_str="10d")
    meta = res.get("meta") or {}
    timestamps = res.get("timestamp") or []
    quote_obj = (res.get("indicators", {}).get("quote") or [{}])[0]
    closes = quote_obj.get("close") or []

    bars: list[tuple[str, float]] = []
    seen: dict[str, float] = {}
    for ts, close in zip(timestamps, closes):
        if close is None:
            continue
        bar_dt_ny = dt.datetime.fromtimestamp(ts, tz=NY_TZ)
        day_str = bar_dt_ny.strftime("%Y-%m-%d")
        seen[day_str] = float(close)
    for day_str in sorted(seen.keys()):
        bars.append((day_str, seen[day_str]))

    today_ny_str = now_ny.strftime("%Y-%m-%d")
    # For US equities/indices/ETFs during regular session before 16:05 NY time,
    # exclude today's incomplete intraday bar unless explicitly allowed.
    us_session_ticker = (
        not symbol.endswith(".SS")
        and symbol != "^HSI"
        and not symbol.endswith("=X")
        and not symbol.endswith("=F")
        and not symbol.endswith("-USD")
    )
    if (not allow_intraday) and us_session_ticker and bars and bars[-1][0] == today_ny_str:
        if (now_ny.hour, now_ny.minute) < (16, 5):
            bars.pop()

    if bars:
        as_of, last_close = bars[-1]
        prev_close = bars[-2][1] if len(bars) >= 2 else float(meta.get("chartPreviousClose") or last_close)
    else:
        # Futures such as BZ=F / CL=F may omit quote.close in daily chart response
        reg_price = meta.get("regularMarketPrice")
        if reg_price is None:
            raise RuntimeError(f"No close or regularMarketPrice for {symbol}")
        last_close = float(reg_price)
        prev_close = float(meta.get("chartPreviousClose") or meta.get("previousClose") or last_close)
        reg_time = meta.get("regularMarketTime")
        if reg_time:
            as_of = dt.datetime.fromtimestamp(reg_time, tz=NY_TZ).strftime("%Y-%m-%d")
        else:
            as_of = today_ny_str

    chg_pct = ((last_close / prev_close) - 1.0) * 100.0 if prev_close else 0.0
    low_52 = meta.get("fiftyTwoWeekLow")
    high_52 = meta.get("fiftyTwoWeekHigh")
    return {
        "symbol": symbol,
        "date": as_of,
        "close": round(last_close, 4),
        "prev_close": round(prev_close, 4),
        "chg_pct": round(chg_pct, 2),
        "low_52w": round(float(low_52), 2) if low_52 is not None else None,
        "high_52w": round(float(high_52), 2) if high_52 is not None else None,
    }


def main() -> int:
    parser = argparse.ArgumentParser(description="Update daily_market.json after US market close.")
    parser.add_argument("--require-after-close", action="store_true", help="Exit cleanly if NY local time is before 16:15 (DST guard for dual cron schedules).")
    parser.add_argument("--allow-intraday", action="store_true", help="Include today's bar even before 16:05 NY time.")
    parser.add_argument("--force", action="store_true", help="Rewrite daily_market.json even if market date is unchanged.")
    args = parser.parse_args()

    now_ny = dt.datetime.now(NY_TZ)
    print(f"[info] Current NY time: {now_ny.strftime('%Y-%m-%d %H:%M:%S %Z')}")

    if args.require_after_close:
        if now_ny.weekday() >= 5:
            print("[skip] Weekend in New York. Skipping.")
            return 0
        if (now_ny.hour, now_ny.minute) < (16, 15):
            print("[skip] Before 16:15 America/New_York (DST pre-close slot). Skipping.")
            return 0

    portfolio = json.loads(PORTFOLIO_PATH.read_text(encoding="utf-8"))
    nav_history = json.loads(HISTORY_PATH.read_text(encoding="utf-8")) if HISTORY_PATH.exists() else []
    existing = json.loads(OUTPUT_PATH.read_text(encoding="utf-8")) if OUTPUT_PATH.exists() else {}

    # Check SPX first to establish official US market close date
    spx_q = extract_completed_quote("^GSPC", args.allow_intraday, now_ny)
    as_of_date = spx_q["date"]
    print(f"[info] Official US market close date detected: {as_of_date} (SPX {spx_q['close']:.2f}, {spx_q['chg_pct']:+.2f}%)")

    if (not args.force) and existing.get("as_of_date") == as_of_date:
        print(f"[skip] daily_market.json is already up to date for {as_of_date}.")
        return 0

    # Collect unique tickers to fetch
    tickers: set[str] = set()
    for sym in portfolio.get("macro_tickers", {}).values():
        tickers.add(sym)
    for sym in portfolio.get("offhours_baselines", {}).values():
        tickers.add(sym)
    for pos in portfolio.get("active_positions", []):
        tickers.add(pos["ticker"])
        if pos.get("underlying"):
            tickers.add(pos["underlying"])
    for item in portfolio.get("radar_watchlist", []):
        tickers.add(item["tick"])
    for sym in portfolio.get("extra_watchlist", []):
        tickers.add(sym)

    quotes: dict[str, dict] = {"^GSPC": spx_q}
    errors: list[str] = []
    for sym in sorted(tickers):
        if sym == "^GSPC":
            continue
        try:
            quotes[sym] = extract_completed_quote(sym, args.allow_intraday, now_ny)
            time.sleep(0.12)
        except Exception as exc:
            errors.append(f"{sym}: {exc}")
            print(f"[warn] {sym} failed: {exc}", file=sys.stderr)

    # Calculate active holdings & portfolio NAV
    model = portfolio["portfolio_model"]
    base_nav = float(model["base_nav_at_entry"])
    cash_w_entry = float(model["cash_weight_at_entry"])
    active_out: list[dict] = []

    weighted_equity_factor = cash_w_entry
    prev_weighted_equity_factor = cash_w_entry
    total_long_exp = 0.0
    total_short_exp = 0.0

    for pos in portfolio.get("active_positions", []):
        t = pos["ticker"]
        q = quotes.get(t)
        if not q:
            raise RuntimeError(f"Missing live quote for active holding {t}")
        entry = float(pos["entry_price"])
        init_w = float(pos["initial_weight"])
        lev = float(pos["leverage"])
        close_p = float(q["close"])
        prev_p = float(q["prev_close"])

        ratio = close_p / entry
        prev_ratio = prev_p / entry
        weighted_equity_factor += init_w * ratio
        prev_weighted_equity_factor += init_w * prev_ratio

        und_sym = pos.get("underlying")
        und_q = quotes.get(und_sym) if und_sym else None
        active_out.append({
            "ticker": t,
            "name": pos["name"],
            "buy_date": pos["buy_date"],
            "entry_price": entry,
            "close": round(close_p, 2),
            "prev_close": round(prev_p, 2),
            "daily_chg_pct": q["chg_pct"],
            "return_pct": round((ratio - 1.0) * 100.0, 2),
            "leverage": lev,
            "initial_weight_pct": round(init_w * 100.0, 2),
            "underlying": und_sym,
            "underlying_close": round(und_q["close"], 2) if und_q else None,
            "underlying_chg_pct": und_q["chg_pct"] if und_q else None,
            "stop_range": pos.get("stop_range"),
            "target_range": pos.get("target_range"),
            "underlying_stop": pos.get("underlying_stop"),
            "notes": pos.get("notes", ""),
            "_raw_val": init_w * ratio,
        })

    # Normalize weights and compute net exposures
    for p in active_out:
        w_now = (p["_raw_val"] / weighted_equity_factor) * 100.0
        p["weight_pct"] = round(w_now, 1)
        p["contribution_pp"] = round((p["return_pct"] / 100.0) * p["weight_pct"], 2)
        exp = w_now * p["leverage"]
        if exp >= 0:
            total_long_exp += exp
        else:
            total_short_exp += exp
        del p["_raw_val"]

    cash_weight_pct = round((cash_w_entry / weighted_equity_factor) * 100.0, 1)
    # Ensure displayed weights sum to 100.0 cleanly
    if active_out:
        sum_active = sum(p["weight_pct"] for p in active_out)
        cash_weight_pct = round(100.0 - sum_active, 1)

    nav_now = base_nav * weighted_equity_factor
    nav_prev = base_nav * prev_weighted_equity_factor
    cum_ret_pct = round((nav_now - 1.0) * 100.0, 2)
    daily_port_chg_pct = round(((nav_now / nav_prev) - 1.0) * 100.0, 2) if nav_prev else 0.0

    peak_pct = max(float(model["recorded_peak_pct"]), cum_ret_pct)
    peak_date = as_of_date if cum_ret_pct > float(model["recorded_peak_pct"]) else model["recorded_peak_date"]
    drawdown_from_peak_pp = round(cum_ret_pct - peak_pct, 2)

    # Benchmark window returns (from window_start)
    b_start = portfolio["benchmarks_start"]
    benchmarks_out: dict[str, dict] = {}
    bench_meta = [
        ("spx", "^GSPC", "标普 500"),
        ("nasdaq", "^IXIC", "纳指"),
        ("hsi", "^HSI", "恒生"),
        ("sse", "000001.SS", "上证"),
    ]
    for bid, bsym, bname in bench_meta:
        bq = quotes.get(bsym)
        if bq:
            start_v = float(b_start[bsym])
            win_ret = round(((bq["close"] / start_v) - 1.0) * 100.0, 2)
            benchmarks_out[bid] = {
                "symbol": bsym,
                "name": bname,
                "start": start_v,
                "close": round(bq["close"], 2),
                "daily_chg_pct": bq["chg_pct"],
                "window_ret_pct": win_ret,
                "date": bq["date"],
            }

    spx_win_ret = benchmarks_out["spx"]["window_ret_pct"]
    excess_vs_spx_pp = round(cum_ret_pct - spx_win_ret, 2)

    # Macro ribbon snapshot
    macro_out: dict[str, dict] = {}
    for key, sym in portfolio.get("macro_tickers", {}).items():
        if sym in quotes:
            q = quotes[sym]
            macro_out[key] = {
                "symbol": sym,
                "close": round(q["close"], 2),
                "chg_pct": q["chg_pct"],
                "date": q["date"],
            }

    # Radar snapshot
    radar_out: list[dict] = []
    for item in portfolio.get("radar_watchlist", []):
        sym = item["tick"]
        q = quotes.get(sym)
        now_p = round(q["close"], 2) if q else None
        low_v = item["low"]
        high_v = item["high"]
        if q and low_v is not None and q["low_52w"] is not None:
            low_v = min(low_v, q["low_52w"])
        if q and high_v is not None and item["stop"] is None and q["high_52w"] is not None:
            high_v = max(high_v, q["high_52w"])
        dd_high = round(((now_p / high_v) - 1.0) * 100.0, 1) if (now_p and high_v) else None
        radar_out.append({
            "tick": sym,
            "name": item["name"],
            "now": now_p,
            "chg_pct": q["chg_pct"] if q else None,
            "date": q["date"] if q else None,
            "zone": item["zone"],
            "low": low_v,
            "high": high_v,
            "stop": item["stop"],
            "dd_from_high_pct": dd_high,
        })

    extra_out: dict[str, dict] = {}
    for sym in portfolio.get("extra_watchlist", []):
        if sym in quotes:
            q = quotes[sym]
            extra_out[sym] = {
                "close": round(q["close"], 2),
                "chg_pct": q["chg_pct"],
                "date": q["date"],
            }

    offhours_out: dict[str, dict] = {}
    for key, sym in portfolio.get("offhours_baselines", {}).items():
        if sym in quotes:
            q = quotes[sym]
            dec = 4 if sym.endswith("=X") else (3 if sym == "HG=F" else 2)
            offhours_out[key] = {
                "symbol": sym,
                "close": round(q["close"], dec),
                "chg_pct": q["chg_pct"],
                "date": q["date"],
            }

    # Update nav_history.json idempotently
    short_d = f"{int(as_of_date[5:7])}/{as_of_date[8:10]}"
    updated_hist = [row for row in nav_history if row.get("date") != as_of_date]
    updated_hist.append({"date": as_of_date, "d": short_d, "v": cum_ret_pct, "approx": 1})
    updated_hist.sort(key=lambda r: r["date"])
    HISTORY_PATH.write_text(json.dumps(updated_hist, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")

    output = {
        "as_of_date": as_of_date,
        "generated_at_utc": dt.datetime.now(dt.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "source": "github-actions-yahoo-v8",
        "portfolio": {
            "window_start": portfolio["window_start"],
            "cum_return_pct": cum_ret_pct,
            "daily_chg_pct": daily_port_chg_pct,
            "excess_vs_spx_pp": excess_vs_spx_pp,
            "peak_return_pct": peak_pct,
            "peak_date": peak_date,
            "drawdown_from_peak_pp": drawdown_from_peak_pp,
            "cash_weight_pct": cash_weight_pct,
            "long_exposure_pct": round(total_long_exp, 1),
            "short_exposure_pct": round(total_short_exp, 1),
            "net_exposure_pct": round(total_long_exp + total_short_exp, 1),
            "active_positions": active_out,
        },
        "benchmarks": benchmarks_out,
        "macro": macro_out,
        "radar": radar_out,
        "extra_watchlist": extra_out,
        "offhours_baselines": offhours_out,
        "nav_history": updated_hist,
        "fetch_errors": errors,
    }
    OUTPUT_PATH.write_text(json.dumps(output, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(f"[ok] Updated daily_market.json for {as_of_date}: cum={cum_ret_pct:+.2f}%, excess={excess_vs_spx_pp:+.2f}pp, errors={len(errors)}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

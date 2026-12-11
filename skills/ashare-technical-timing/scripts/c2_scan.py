"""C2 实盘扫描：周线MACD红柱 / 日线DIF>0 / J<13 / 收盘>MA60 /
低点高点抬高 / 当日量<前5日均量。

用法::

    python c2_scan.py
    python c2_scan.py --min-fund 55 --top 30
    python c2_scan.py --no-fund
"""

from __future__ import annotations

import argparse
import json
import sys
import time
from pathlib import Path

import numpy as np
import pandas as pd

_SKILLS = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(_SKILLS / "_lib"))
sys.path.insert(0, str(_SKILLS / "ashare-fundamental-screening" / "scripts"))
sys.path.insert(0, str(_SKILLS / "ashare-technical-timing" / "scripts"))

import technical_v3 as V3  # noqa: E402
from market_scan import build_fundamental, load_qfq_bulk  # noqa: E402
from ashare_data import latest_trade_date  # noqa: E402

OUT = Path("E:/HERMES DOC/quant/skill_output/c2_scan")


def atr14(df: pd.DataFrame) -> float:
    h, l, c = df["high"].to_numpy(float), df["low"].to_numpy(float), df["close"].to_numpy(float)
    if len(c) < 15:
        return float("nan")
    tr = np.maximum(h[1:] - l[1:], np.maximum(abs(h[1:] - c[:-1]), abs(l[1:] - c[:-1])))
    return float(tr[-14:].mean())


def main(argv=None) -> int:
    ap = argparse.ArgumentParser(description="C2 六条件扫描")
    ap.add_argument("--date", default=None)
    ap.add_argument("--min-fund", type=float, default=0)
    ap.add_argument("--top", type=int, default=40)
    ap.add_argument("--no-fund", action="store_true")
    ap.add_argument("--out", default=str(OUT))
    args = ap.parse_args(argv)

    t0 = time.time()
    as_of = args.date or latest_trade_date()
    bars = load_qfq_bulk(as_of, days=700)
    print(f"行情 {len(bars)} 只，{time.time()-t0:.1f}s", flush=True)
    fund = pd.DataFrame()
    if not args.no_fund:
        fund = build_fundamental(as_of).set_index("ts_code")
        print(f"基本面 {len(fund)} 只，{time.time()-t0:.1f}s", flush=True)

    rows = []
    for code, df in bars.items():
        df = df[df["date"] <= pd.to_datetime(as_of)].reset_index(drop=True)
        sig = V3.c2_signal(df)
        if not sig or not sig["trigger"]:
            continue
        close = sig["close"]
        ma20 = float(df["close"].tail(20).mean())
        low10 = float(df["low"].tail(10).min())
        atr = atr14(df)
        stop = min(ma20, low10, close - 2 * atr) if atr == atr else min(ma20, low10)
        row = {"ts_code": code, "close": close, "j": sig["j"], "dif": sig["dif"],
               "weekly_hist": sig["weekly_hist"], "pct_ma60": sig["pct_ma60"],
               "vol_ratio5": sig["vol_ratio5"], "struct": sig["struct_method"],
               "ma20": round(ma20, 2), "stop": round(stop, 2),
               "stop_pct": round((stop / close - 1) * 100, 2),
               "target_1r": round(close + (close - stop), 2)}
        if not fund.empty and code in fund.index:
            f = fund.loc[code]
            row.update({"name": f["name"], "industry": f["industry"],
                        "fund_score": round(float(f["score"]), 1),
                        "fund_tier": f["fund_tier"], "fund_flags": "; ".join(f["flags"])})
        else:
            row.update({"name": "", "industry": "", "fund_score": np.nan,
                        "fund_tier": "", "fund_flags": ""})
        rows.append(row)

    df = pd.DataFrame(rows)
    if df.empty:
        print(f"{as_of} 没有满足 C2 六条件的标的")
        return 0
    if args.min_fund:
        df = df[df["fund_score"].fillna(0) >= args.min_fund]
    df = df.sort_values(["fund_score", "j"], ascending=[False, True]).reset_index(drop=True)
    df["rank"] = np.arange(1, len(df) + 1)

    outdir = Path(args.out)
    outdir.mkdir(parents=True, exist_ok=True)
    tag = as_of
    cols = ["rank", "ts_code", "name", "industry", "close", "j", "dif", "weekly_hist",
            "pct_ma60", "vol_ratio5", "struct", "stop", "stop_pct", "target_1r",
            "fund_score", "fund_tier", "fund_flags"]
    df[cols].to_csv(outdir / f"c2_{tag}.csv", index=False, encoding="utf-8-sig")
    (outdir / f"c2_{tag}.json").write_text(json.dumps({
        "as_of": as_of, "n": len(df),
        "rows": json.loads(df[cols].to_json(orient="records", force_ascii=False)),
    }, ensure_ascii=False, indent=2), encoding="utf-8")

    L = [f"# C2 扫描 · {as_of}", ""]
    L.append("条件：周线 MACD 红柱、日线 DIF>0、KDJ J<13、收盘>MA60、低点高点抬高、"
             "当日量<前 5 日均量；全部按当日收盘。")
    L.append(f"- 命中 **{len(df)}** 只")
    L.append("")
    L.append("| # | 代码 | 名称 | 行业 | 现价 | J | DIF | 周MACD柱 | 距MA60 | 量/5日均 | 结构 | 止损 | 基本面 |")
    L.append("|---|---|---|---|---|---|---|---|---|---|---|---|---|")
    for _, r in df.head(args.top).iterrows():
        L.append(f"| {r['rank']} | {r['ts_code']} | {r['name']} | {r['industry']} | {r['close']:.2f} | "
                 f"{r['j']:.1f} | {r['dif']:.3f} | {r['weekly_hist']:.3f} | {r['pct_ma60']:+.1f}% | "
                 f"{r['vol_ratio5']:.2f} | {r['struct']} | {r['stop']:.2f}（{r['stop_pct']:+.1f}%） | "
                 f"{r['fund_score']:.1f}/{r['fund_tier']} |")
    L.append("")
    L.append("> 止损 = min(MA20, 近10日低点, 收盘-2×ATR)；目标 1R = 现价 + (现价-止损)。不构成投资建议。")
    (outdir / f"c2_{tag}.md").write_text("\n".join(L), encoding="utf-8")
    print("\n".join(L[:30]))
    print(f"\n输出：{outdir / f'c2_{tag}.md'}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

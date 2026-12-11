"""C 方案实盘扫描：上涨趋势 + 回踩（可选缩量），输出候选与止损位。

用法::

    python pullback_scan.py                    # 默认要求缩量 ≤0.7
    python pullback_scan.py --shrink none      # 不强制缩量（回测里更稳）
    python pullback_scan.py --pull -0.08 0.01 --dd -0.15 -0.02
    python pullback_scan.py --min-fund 60 --top 30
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

OUT = Path("E:/HERMES DOC/quant/skill_output/pullback_scan")


def atr14(df: pd.DataFrame) -> float:
    h, l, c = df["high"].to_numpy(float), df["low"].to_numpy(float), df["close"].to_numpy(float)
    if len(c) < 15:
        return float("nan")
    tr = np.maximum(h[1:] - l[1:], np.maximum(abs(h[1:] - c[:-1]), abs(l[1:] - c[:-1])))
    return float(tr[-14:].mean())


def main(argv=None) -> int:
    ap = argparse.ArgumentParser(description="上涨趋势缩量回踩扫描")
    ap.add_argument("--date", default=None)
    ap.add_argument("--shrink", default="0.7", help="缩量阈值（近3日均量/20日均量），none 为不要求")
    ap.add_argument("--pull", nargs=2, type=float, default=[-0.08, 0.01],
                    help="收盘相对 MA20 的区间，默认 -0.08 0.01")
    ap.add_argument("--dd", nargs=2, type=float, default=[-0.15, -0.02],
                    help="距 20 日高点的回撤区间，默认 -0.15 -0.02")
    ap.add_argument("--min-fund", type=float, default=0)
    ap.add_argument("--top", type=int, default=40)
    ap.add_argument("--no-fund", action="store_true", help="跳过基本面打分（更快）")
    ap.add_argument("--out", default=str(OUT))
    args = ap.parse_args(argv)

    t0 = time.time()
    as_of = args.date or latest_trade_date()
    shrink = None if str(args.shrink).lower() == "none" else float(args.shrink)
    bars = load_qfq_bulk(as_of, days=320)
    print(f"行情 {len(bars)} 只，{time.time()-t0:.1f}s", flush=True)

    fund = pd.DataFrame()
    if not args.no_fund:
        fund = build_fundamental(as_of).set_index("ts_code")
        print(f"基本面 {len(fund)} 只，{time.time()-t0:.1f}s", flush=True)

    rows = []
    for code, df in bars.items():
        df = df[df["date"] <= pd.to_datetime(as_of)].reset_index(drop=True)
        sig = V3.pullback_signal(df, shrink_th=shrink, pull_lo=args.pull[0],
                                 pull_hi=args.pull[1], dd_lo=args.dd[0], dd_hi=args.dd[1])
        if not sig or not sig["trigger"]:
            continue
        close = float(df["close"].iloc[-1])
        ma20 = float(df["close"].tail(20).mean())
        low10 = float(df["low"].tail(10).min())
        atr = atr14(df)
        stop = min(ma20, low10, close - 2 * atr) if atr == atr else min(ma20, low10)
        row = {"ts_code": code, "close": round(close, 2),
               "pct_ma20": sig["pct_ma20"], "pct_high20": sig["pct_high20"],
               "vol_ratio": sig["vol_ratio"], "rsi14": sig["rsi14"],
               "ma20": round(ma20, 2), "stop": round(stop, 2),
               "stop_pct": round((stop / close - 1) * 100, 2),
               "target_1r": round(close + (close - stop), 2)}
        if not fund.empty and code in fund.index:
            f = fund.loc[code]
            row.update({"name": f["name"], "industry": f["industry"],
                        "fund_score": round(float(f["score"]), 1),
                        "fund_tier": f["fund_tier"],
                        "fund_flags": "; ".join(f["flags"])})
        else:
            row.update({"name": "", "industry": "", "fund_score": np.nan,
                        "fund_tier": "", "fund_flags": ""})
        rows.append(row)

    df = pd.DataFrame(rows)
    if df.empty:
        print(f"{as_of} 没有满足条件的标的（趋势+回踩+缩量）")
        return 0
    df = df[df["fund_score"].fillna(0) >= args.min_fund] if args.min_fund else df
    df = df.sort_values(["fund_score", "vol_ratio"], ascending=[False, True]).reset_index(drop=True)
    df["rank"] = np.arange(1, len(df) + 1)

    outdir = Path(args.out)
    outdir.mkdir(parents=True, exist_ok=True)
    tag = f"{as_of}_shrink{'none' if shrink is None else args.shrink}"
    cols = ["rank", "ts_code", "name", "industry", "close", "pct_ma20", "pct_high20",
            "vol_ratio", "rsi14", "ma20", "stop", "stop_pct", "target_1r",
            "fund_score", "fund_tier", "fund_flags"]
    df[cols].to_csv(outdir / f"pullback_{tag}.csv", index=False, encoding="utf-8-sig")
    (outdir / f"pullback_{tag}.json").write_text(json.dumps({
        "as_of": as_of, "shrink": shrink, "pull": args.pull, "dd": args.dd,
        "n": len(df), "rows": json.loads(df[cols].to_json(orient="records", force_ascii=False)),
    }, ensure_ascii=False, indent=2), encoding="utf-8")

    L = [f"# 上涨趋势回踩扫描 · {as_of}", ""]
    L.append(f"- 条件：收盘>MA60、MA20>MA60、MA60 抬升；收盘在 MA20 的 {args.pull[0]:.0%}~{args.pull[1]:.0%}；"
             f"距 20 日高回撤 {args.dd[0]:.0%}~{args.dd[1]:.0%}；RSI14<70；"
             + ("**要求缩量 ≤" + str(args.shrink) if shrink is not None else "**不要求缩量**"))
    L.append(f"- 命中 **{len(df)}** 只；基本面分为 ashare-fundamental-screening 的四维分")
    L.append("")
    L.append("| # | 代码 | 名称 | 行业 | 现价 | 距MA20 | 距20日高 | 量比(3/20) | RSI | 止损 | 基本面 |")
    L.append("|---|---|---|---|---|---|---|---|---|---|---|")
    for _, r in df.head(args.top).iterrows():
        L.append(f"| {r['rank']} | {r['ts_code']} | {r['name']} | {r['industry']} | {r['close']:.2f} | "
                 f"{r['pct_ma20']:+.1f}% | {r['pct_high20']:+.1f}% | {r['vol_ratio']:.2f} | "
                 f"{r['rsi14']:.0f} | {r['stop']:.2f}（{r['stop_pct']:+.1f}%） | "
                 f"{r['fund_score']:.1f}/{r['fund_tier']} |")
    L.append("")
    L.append("> 止损 = min(MA20, 近10日低点, 收盘-2×ATR)；目标 1R = 现价 + (现价-止损)。"
             "不构成投资建议。")
    (outdir / f"pullback_{tag}.md").write_text("\n".join(L), encoding="utf-8")
    print("\n".join(L[:40]))
    print(f"\n输出：{outdir / f'pullback_{tag}.md'}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

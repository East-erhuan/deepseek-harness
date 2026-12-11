"""C 方案参数检验：上涨趋势 + 回踩 + 不同「缩量」阈值。

回答两个问题：
  1. 回踩本身是否比「只在趋势中」更好？
  2. 「缩量」这个条件加不加、阈值取多少，有没有区别？

用法::

    python validate_c.py --sample 1200
"""

from __future__ import annotations

import argparse
import json
import random
import sys
import time
from pathlib import Path

import numpy as np
import pandas as pd

_SKILLS = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(_SKILLS / "_lib"))
sys.path.insert(0, str(_SKILLS / "ashare-fundamental-screening" / "scripts"))
sys.path.insert(0, str(_SKILLS / "ashare-technical-timing" / "scripts"))

from market_scan import load_qfq_bulk  # noqa: E402
from validate_score import trade_dates_after  # noqa: E402

DATES = ["20191231", "20200630", "20201231", "20210630", "20211231", "20220630",
         "20221231", "20230630", "20231231", "20240630", "20241231", "20250630",
         "20251231", "20260331", "20260630"]
OUT = Path("E:/HERMES DOC/quant/skill_output/technical_v3")

SHRINKS = [None, 1.0, 0.9, 0.8, 0.7, 0.6]
PULLS = [(-0.05, 0.02), (-0.08, 0.01), (-0.10, 0.00)]


def rsi(close: np.ndarray, n: int = 14) -> float:
    d = np.diff(close[-(n + 1):])
    g = np.where(d > 0, d, 0).mean()
    l = np.where(d < 0, -d, 0).mean()
    return 100.0 if l == 0 else 100 - 100 / (1 + g / l)


def main(argv=None) -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--dates", default=",".join(DATES))
    ap.add_argument("--sample", type=int, default=1200)
    args = ap.parse_args(argv)

    t0 = time.time()
    rows = []
    dates = args.dates.split(",")
    for di, d in enumerate(dates, 1):
        end = trade_dates_after(d, 70)
        bars = load_qfq_bulk(end, days=700)
        ts = pd.to_datetime(d)
        codes = [c for c, g in bars.items() if len(g[g["date"] <= ts]) >= 140]
        random.Random(int(d) + 11).shuffle(codes)
        codes = codes[:args.sample]
        for c in codes:
            g = bars[c]
            h = g[g["date"] <= ts]
            i = len(h) - 1
            if i + 20 >= len(g):
                continue
            close = h["close"].to_numpy(float)
            vol = h["vol"].to_numpy(float)
            f20 = (g["close"].iloc[i + 20] / close[-1] - 1) * 100
            f60 = (g["close"].iloc[i + 60] / close[-1] - 1) * 100 if i + 60 < len(g) else np.nan
            ma20 = close[-20:].mean()
            ma60 = close[-60:].mean()
            ma60p = close[-80:-20].mean()
            ma120 = close[-120:].mean() if len(close) >= 120 else np.nan
            high20 = close[-20:].max()
            v20 = vol[-20:].mean()
            v3 = vol[-3:].mean()
            trend = close[-1] > ma60 and ma20 > ma60 and ma60 > ma60p
            trend120 = trend and (ma120 == ma120) and close[-1] > ma120
            dd = close[-1] / high20 - 1
            cool = rsi(close[-15:]) < 70
            row = {"date": d, "code": c, "fwd20": f20, "fwd60": f60,
                   "trend": trend, "trend120": trend120, "dd": dd, "cool": cool,
                   "vr": v3 / v20 if v20 > 0 else np.nan}
            for lo, hi in PULLS:
                pull = lo <= close[-1] / ma20 - 1 <= hi
                row[f"pull_{lo}_{hi}"] = pull and -0.15 <= dd <= -0.02
            rows.append(row)
        print(f"[{di}/{len(dates)}] {d} n={len(rows)}", flush=True)
        del bars

    df = pd.DataFrame(rows)
    # 按日期去均值
    df["ex20"] = df["fwd20"] - df.groupby("date")["fwd20"].transform("mean")
    df["ex60"] = df["fwd60"] - df.groupby("date")["fwd60"].transform("mean")

    result = []
    for trend_col in ("trend", "trend120"):
        base = df[df[trend_col] & df["cool"]]
        for lo, hi in PULLS:
            pull_col = f"pull_{lo}_{hi}"
            for s in SHRINKS:
                sub = base[base[pull_col]]
                if s is not None:
                    sub = sub[sub["vr"] <= s]
                if len(sub) < 20:
                    continue
                result.append({
                    "trend": trend_col, "pull": f"{lo:.0%}~{hi:.0%}",
                    "shrink": "无" if s is None else f"≤{s}",
                    "n": int(len(sub)),
                    "ex20": round(float(sub["ex20"].mean()), 2),
                    "ex60": round(float(sub["ex60"].mean()), 2),
                    "win20": round(float((sub["fwd20"] > 0).mean()) * 100, 1)})
    result.sort(key=lambda x: -x["ex20"])

    out = {"n_stock_days": int(len(df)), "elapsed_s": round(time.time() - t0, 0),
           "results": result}
    OUT.mkdir(parents=True, exist_ok=True)
    (OUT / "validate_c.json").write_text(json.dumps(out, ensure_ascii=False, indent=2),
                                         encoding="utf-8")

    L = ["# C 方案参数检验：上涨趋势 + 回踩 + 缩量阈值", ""]
    L.append(f"- 样本：{len(dates)} 期 × 每日 {args.sample} 只，合计 {len(df)} 个股票-日")
    L.append("- 条件：趋势（收盘>MA60、MA20>MA60、MA60抬升）+ 回踩区间 + 距20日高回撤 2%~15% + RSI14<70")
    L.append("- 超额 = 个股 20/60 日收益 − 当日全样本均值；未计成本")
    L.append("")
    L.append("| 趋势定义 | 回踩区间 | 缩量 | 触发 | 20日超额 | 60日超额 | 20日胜率 |")
    L.append("|---|---|---|---|---|---|---|")
    for r in result:
        tn = "MA60" if r["trend"] == "trend" else "MA60+MA120"
        L.append(f"| {tn} | {r['pull']} | {r['shrink']} | {r['n']} | {r['ex20']:+.2f}% | "
                 f"{r['ex60']:+.2f}% | {r['win20']:.1f}% |")
    L.append("")
    L.append("> 读法：同一回踩区间、同一趋势定义下，纵向比较不同缩量阈值；"
             "「无」= 不要求缩量。样本为当前上市池，有幸存者偏差，未计成本。")
    (OUT / "validate_c.md").write_text("\n".join(L), encoding="utf-8")
    print("\n".join(L))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

"""C2 检验：用户定义的六条件（周线MACD红柱 / 日线DIF>0 / J<13 / 收盘>MA60 /
低点高点抬高 / 当日量<前5日均量）。

同时拆出「去掉某个条件」的变体，看每条条件的边际贡献。

用法::

    python validate_c2.py --sample 2000
    python validate_c2.py --dates 20260630 --sample 300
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

import technical_v3 as V3  # noqa: E402
from market_scan import load_qfq_bulk  # noqa: E402
from validate_score import trade_dates_after  # noqa: E402

DATES = ["20191231", "20200630", "20201231", "20210630", "20211231", "20220630",
         "20221231", "20230630", "20231231", "20240630", "20241231", "20250630",
         "20251231", "20260331", "20260630"]
OUT = Path("E:/HERMES DOC/quant/skill_output/technical_c2")

COND_KEYS = ["weekly_macd_red", "daily_dif_pos", "j_below_13", "above_ma60",
             "higher_lows_highs", "volume_below_ma5"]


def f(x, nd=2, pct=True):
    try:
        if x is None or (isinstance(x, float) and np.isnan(x)):
            return "—"
        return f"{float(x):+.{nd}f}" + ("%" if pct else "")
    except (TypeError, ValueError):
        return "—"


def flags(sig: dict) -> dict:
    c = sig["conditions"]
    return {
        "C2_all": all(c.values()),
        "C2_no_vol": all(c[k] for k in COND_KEYS if k != "volume_below_ma5"),
        "C2_no_j": all(c[k] for k in COND_KEYS if k != "j_below_13"),
        "C2_core": all(c[k] for k in ("weekly_macd_red", "daily_dif_pos",
                                      "above_ma60", "higher_lows_highs")),
        "C2_j_loose": all(c[k] for k in COND_KEYS if k != "j_below_13")
                      and sig["j"] < 20,
    }


def main(argv=None) -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--dates", default=",".join(DATES))
    ap.add_argument("--sample", type=int, default=2000)
    args = ap.parse_args(argv)

    t0 = time.time()
    rows = []
    dates = args.dates.split(",")
    for di, d in enumerate(dates, 1):
        end = trade_dates_after(d, 70)
        bars = load_qfq_bulk(end, days=700)
        ts = pd.to_datetime(d)
        codes = [c for c, g in bars.items() if len(g[g["date"] <= ts]) >= 130]
        random.Random(int(d) + 3).shuffle(codes)
        codes = codes[:args.sample]
        n_hit = 0
        for c in codes:
            g = bars[c]
            h = g[g["date"] <= ts].reset_index(drop=True)
            i = len(h) - 1
            if i + 20 >= len(g):
                continue
            sig = V3.c2_signal(h)
            if sig is None:
                continue
            f20 = (g["close"].iloc[i + 20] / h["close"].iloc[-1] - 1) * 100
            f60 = (g["close"].iloc[i + 60] / h["close"].iloc[-1] - 1) * 100 if i + 60 < len(g) else np.nan
            row = {"date": d, "code": c, "fwd20": f20, "fwd60": f60,
                   "j": sig["j"], "vol_ratio5": sig["vol_ratio5"],
                   "pct_ma60": sig["pct_ma60"]}
            row.update(sig["conditions"])
            row.update(flags(sig))
            rows.append(row)
            n_hit += int(row["C2_all"])
        print(f"[{di}/{len(dates)}] {d} 样本 {len(codes)}，C2 命中 {n_hit}", flush=True)
        del bars

    df = pd.DataFrame(rows)
    if df.empty:
        print("没有样本", file=sys.stderr)
        return 1
    df["ex20"] = df["fwd20"] - df.groupby("date")["fwd20"].transform("mean")
    df["ex60"] = df["fwd60"] - df.groupby("date")["fwd60"].transform("mean")

    variants = ["C2_all", "C2_no_vol", "C2_no_j", "C2_core", "C2_j_loose"]
    res = {}
    for v in variants:
        sub = df[df[v]]
        res[v] = {"n": int(len(sub)),
                  "ex20": round(float(sub["ex20"].mean()), 2) if len(sub) else None,
                  "ex60": round(float(sub["ex60"].mean()), 2) if len(sub) else None,
                  "win20": round(float((sub["fwd20"] > 0).mean()) * 100, 1) if len(sub) else None,
                  "win60": round(float((sub["fwd60"] > 0).mean()) * 100, 1) if len(sub) else None}

    # 逐条条件的边际：单条件触发组
    cond_stats = {}
    for k in COND_KEYS:
        sub = df[df[k]]
        cond_stats[k] = {"n": int(len(sub)),
                         "ex20": round(float(sub["ex20"].mean()), 2) if len(sub) else None}

    per_date = (df[df["C2_all"]].groupby("date").size().to_dict())

    out = {"n_total": int(len(df)), "per_date_hits": per_date,
           "variants": res, "conditions": cond_stats,
           "elapsed_s": round(time.time() - t0, 0)}
    OUT.mkdir(parents=True, exist_ok=True)
    (OUT / "validation_c2.json").write_text(json.dumps(out, ensure_ascii=False, indent=2),
                                            encoding="utf-8")

    L = ["# C2 六条件检验", ""]
    L.append("条件：周线MACD红柱、日线DIF>0、KDJ J<13、收盘>MA60、低点高点抬高、当日量<前5日均量；"
             "全部按当日收盘计算。")
    L.append(f"- 样本：{len(dates)} 期 × 每日 {args.sample} 只，合计 {len(df)} 个股票-日；"
             f"耗时 {time.time()-t0:.0f}s")
    L.append("- 超额 = 个股 20/60 日收益 − 当日全样本均值；未计成本")
    L.append("")
    L.append("## 变体对比")
    L.append("")
    L.append("| 变体 | 触发 | 20日超额 | 60日超额 | 20日胜率 | 60日胜率 |")
    L.append("|---|---|---|---|---|---|")
    names = {"C2_all": "C2 全部六条", "C2_no_vol": "去掉量能条件",
             "C2_no_j": "去掉 J<13", "C2_core": "核心四条（周红+DIF+MA60+结构）",
             "C2_j_loose": "J<20 放宽"}
    for v in variants:
        s = res[v]
        L.append(f"| {names[v]} | {s['n']} | {f(s['ex20'])} | {f(s['ex60'])} | "
                 f"{s['win20'] or '—'}% | {s['win60'] or '—'}% |")
    L.append("")
    L.append("## 单条件触发组的 20 日超额")
    L.append("")
    L.append("| 条件 | 触发数 | 20日超额 |")
    L.append("|---|---|---|")
    cn = {"weekly_macd_red": "周线MACD红柱", "daily_dif_pos": "日线DIF>0",
          "j_below_13": "J<13", "above_ma60": "收盘>MA60",
          "higher_lows_highs": "低点高点抬高", "volume_below_ma5": "量<5日均量"}
    for k in COND_KEYS:
        s = cond_stats[k]
        L.append(f"| {cn[k]} | {s['n']} | {f(s['ex20'])} |")
    L.append("")
    L.append("## 逐期 C2 命中数")
    L.append("")
    L.append("| 日期 | 命中 |")
    L.append("|---|---|")
    for d in dates:
        L.append(f"| {d} | {per_date.get(d, 0)} |")
    L.append("")
    L.append("> 样本为当前上市池，有幸存者偏差；未计成本；C2 条件较严，弱市命中会明显减少。"
             "不构成投资建议。")
    (OUT / "validation_c2.md").write_text("\n".join(L), encoding="utf-8")
    print("\n".join(L[-35:]))
    print(f"\n输出：{OUT / 'validation_c2.md'}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

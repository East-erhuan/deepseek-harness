"""v3 检验：B（12-1 动量 + 行业 RS）与 C（上涨趋势缩量回踩）。

对照 v1/v2 的历史结果（读取 technical_v2/validation_v2.json），输出：
  - B_raw / B_vol 的 IC、分层多空、前 10% 收益
  - C 的触发次数、20/60 日超额、胜率；并拆出「缩量」与「趋势但不回踩」两个对照
  - 逐期明细与汇总 Markdown

用法::

    python validate_v3.py --sample 600
    python validate_v3.py --dates 20260630 --sample 300
"""

from __future__ import annotations

import argparse
import gc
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
from ashare_data import stock_names  # noqa: E402

DATES = ["20191231", "20200630", "20201231", "20210630", "20211231", "20220630",
         "20221231", "20230630", "20231231", "20240630", "20241231", "20250630",
         "20251231", "20260331", "20260630"]
OUT = Path("E:/HERMES DOC/quant/skill_output/technical_v3")


def _f(x, nd=2, pct=True):
    try:
        if x is None or (isinstance(x, float) and np.isnan(x)):
            return "—"
        return f"{float(x):+.{nd}f}" + ("%" if pct else "")
    except (TypeError, ValueError):
        return "—"


def rank_ic(x, y):
    sub = pd.concat([x, y], axis=1).dropna()
    if len(sub) < 30:
        return float("nan")
    return float(sub.iloc[:, 0].rank().corr(sub.iloc[:, 1].rank()))


def run_date(d: str, sample: int, ind_map: dict) -> tuple[pd.DataFrame, dict]:
    end = trade_dates_after(d, 70)
    bars = load_qfq_bulk(end, days=700)
    ts = pd.to_datetime(d)

    # 全市场 60 日收益（用于行业 RS 的行业中位数）
    all_ret60 = {}
    for c, g in bars.items():
        h = g[g["date"] <= ts]
        if len(h) >= 61:
            all_ret60[c] = h["close"].iloc[-1] / h["close"].iloc[-61] - 1
    ind_ret = {}
    for c, r in all_ret60.items():
        ind = ind_map.get(c, "未分类")
        ind_ret.setdefault(ind, []).append(r)
    ind_med = {k: float(np.median(v)) for k, v in ind_ret.items() if len(v) >= 5}
    mkt_med = float(np.median(list(all_ret60.values()))) if all_ret60 else 0.0

    codes = [c for c in bars if len(bars[c][bars[c]["date"] <= ts]) >= 130]
    random.Random(int(d) + 7).shuffle(codes)
    codes = codes[:sample]

    rows = []
    for c in codes:
        g = bars[c]
        hist = g[g["date"] <= ts].reset_index(drop=True)
        i = len(hist) - 1
        if i + 20 >= len(g):
            continue
        f20 = (g["close"].iloc[i + 20] / g["close"].iloc[i] - 1) * 100
        f60 = (g["close"].iloc[i + 60] / g["close"].iloc[i] - 1) * 100 if i + 60 < len(g) else np.nan

        mom = V3.momentum_components(hist)
        sig = V3.pullback_signal(hist)
        row = {"code": c, "fwd20": f20, "fwd60": f60,
               "trend_only": bool(sig and sig["trend_only"]),
               "c_trigger": bool(sig and sig["trigger"]) if sig else False,
               "c_shrink": bool(sig and sig["trend"] and sig["pullback"]
                                and sig["drawdown"] and sig["cool"] and sig["shrink"]) if sig else False,
               "c_noshrink": bool(sig and sig["trend"] and sig["pullback"]
                                  and sig["drawdown"] and sig["cool"]) if sig else False}
        if mom:
            ind = ind_map.get(c, "未分类")
            rs60 = mom["ret60"] - ind_med.get(ind, mkt_med) * 100
            row.update({"mom12": mom["mom12"], "mom6": mom["mom6"],
                        "rs60": rs60, "vol60": mom["vol60"]})
        rows.append(row)

    df = pd.DataFrame(rows)
    for col in ("mom12", "mom6", "rs60", "vol60"):
        if col not in df.columns:
            df[col] = np.nan
    # B 的两个版本：分位组合；B_vol 先做波动率调整再排名
    for col in ("mom12", "mom6", "rs60"):
        df[f"r_{col}"] = df[col].rank(pct=True)
        df[f"rv_{col}"] = (df[col] / df["vol60"].replace(0, np.nan)).rank(pct=True)
    df["B_raw"] = (0.5 * df["r_mom12"] + 0.3 * df["r_mom6"] + 0.2 * df["r_rs60"]) * 100
    df["B_vol"] = (0.5 * df["rv_mom12"] + 0.3 * df["rv_mom6"] + 0.2 * df["rv_rs60"]) * 100

    meta = {"date": d, "n": len(df), "n_B": int(df["B_raw"].notna().sum()),
            "n_C": int(df["c_trigger"].sum()),
            "n_C_noshrink": int(df["c_noshrink"].sum()),
            "n_trend": int(df["trend_only"].sum())}
    del bars
    gc.collect()
    return df, meta


def summarize(df: pd.DataFrame, meta: dict) -> dict:
    out = dict(meta)
    for k in ("B_raw", "B_vol"):
        out[f"ic20_{k}"] = round(rank_ic(df[k], df["fwd20"]), 3)
        q = df[k].rank(method="first", pct=True)
        top = df.loc[q >= 0.9, "fwd20"].mean()
        bot = df.loc[q <= 0.1, "fwd20"].mean()
        out[f"spread20_{k}"] = round(float(top - bot), 2) if pd.notna(top) and pd.notna(bot) else None
        out[f"top10_{k}"] = round(float(top), 2) if pd.notna(top) else None
    df = df.copy()
    df["ex20"] = df["fwd20"] - df["fwd20"].mean()
    df["ex60"] = df["fwd60"] - df["fwd60"].mean()
    for col in ("c_trigger", "c_shrink", "c_noshrink", "trend_only"):
        sub = df[df[col]]
        out[col] = {"n": int(len(sub)),
                    "ex20": round(float(sub["ex20"].mean()), 2) if len(sub) else None,
                    "ex60": round(float(sub["ex60"].mean()), 2) if len(sub) else None,
                    "win20": round(float((sub["fwd20"] > 0).mean()) * 100, 1) if len(sub) else None}
    return out


def main(argv=None) -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--dates", default=",".join(DATES))
    ap.add_argument("--sample", type=int, default=600)
    args = ap.parse_args(argv)

    names = stock_names()
    ind_map = dict(zip(names["ts_code"], names["industry"])) if not names.empty else {}
    t0 = time.time()
    results, frames = [], []
    dates = args.dates.split(",")
    for i, d in enumerate(dates, 1):
        d = d.strip()
        print(f"[{i}/{len(dates)}] {d} …", flush=True)
        df, meta = run_date(d, args.sample, ind_map)
        if df.empty:
            continue
        r = summarize(df, meta)
        results.append(r)
        df["date"] = d
        frames.append(df)
        print(f"  n={r['n']} B_IC={r['ic20_B_raw']} C={r['n_C']} "
              f"(无缩量 {r['n_C_noshrink']}) 趋势={r['n_trend']}", flush=True)

    if not results:
        print("没有结果", file=sys.stderr)
        return 1
    all_df = pd.concat(frames, ignore_index=True)

    # B 汇总
    bsum = {}
    for k in ("B_raw", "B_vol"):
        ics = pd.Series([r[f"ic20_{k}"] for r in results]).dropna()
        sp = [r[f"spread20_{k}"] for r in results if r.get(f"spread20_{k}") is not None]
        bsum[k] = {"ic20_mean": round(float(ics.mean()), 3),
                   "ic20_std": round(float(ics.std()), 3),
                   "ic20_icir": round(float(ics.mean() / ics.std()), 2) if ics.std() else None,
                   "ic20_pos_rate": round(float((ics > 0).mean()) * 100, 0),
                   "spread20_mean": round(float(np.mean(sp)), 2) if sp else None}

    # C 汇总（按日期去均值后池化）
    csum = {}
    for col in ("c_trigger", "c_shrink", "c_noshrink", "trend_only"):
        parts = []
        for d, g in all_df.groupby("date"):
            sub = g[g[col]]
            if len(sub) == 0:
                continue
            parts.append(pd.DataFrame({
                "ex20": sub["fwd20"] - g["fwd20"].mean(),
                "ex60": sub["fwd60"] - g["fwd60"].mean(),
                "win20": (sub["fwd20"] > 0).astype(float)}))
        if parts:
            p = pd.concat(parts)
            csum[col] = {"n": int(len(p)),
                         "ex20": round(float(p["ex20"].mean()), 2),
                         "ex60": round(float(p["ex60"].mean()), 2),
                         "win20": round(float(p["win20"].mean()) * 100, 1)}
        else:
            csum[col] = {"n": 0, "ex20": None, "ex60": None, "win20": None}

    # 读取 v1/v2 对照
    v12 = None
    p12 = _SKILLS / ".." / ".." / "HERMES DOC" / "quant" / "skill_output" / "technical_v2" / "validation_v2.json"
    p12 = Path("E:/HERMES DOC/quant/skill_output/technical_v2/validation_v2.json")
    if p12.exists():
        v12 = json.loads(p12.read_text(encoding="utf-8"))["summary"]

    elapsed = time.time() - t0
    out = {"dates": results, "B": bsum, "C": csum,
           "n_total": int(len(all_df)), "sample_per_date": args.sample,
           "elapsed_s": round(elapsed, 0)}
    OUT.mkdir(parents=True, exist_ok=True)
    (OUT / "validation_v3.json").write_text(json.dumps(out, ensure_ascii=False, indent=2),
                                            encoding="utf-8")

    L = ["# 技术面 v3 检验：B（12-1 动量 + 行业 RS）与 C（趋势缩量回踩）", ""]
    L.append(f"- 样本：{len(results)} 期 × 每日 {args.sample} 只（随机，≥130 根K线），"
             f"合计 {len(all_df)} 个股票-日；耗时 {elapsed:.0f}s")
    L.append("- 收益：前复权，未来 20/60 交易日；超额 = 个股收益 − 当日样本均值；未计成本")
    L.append("")
    L.append("## B：12-1 动量 + 行业相对强弱")
    L.append("")
    L.append("| 版本 | IC20 均值 | ICIR | IC>0 胜率 | 多空 spread20 |")
    L.append("|---|---|---|---|---|")
    for k, name in (("B_raw", "B 等权分位"), ("B_vol", "B 波动率调整")):
        s = bsum[k]
        L.append(f"| {name} | {_f(s['ic20_mean'], 3, False)} | {_f(s['ic20_icir'], 2, False)} | "
                 f"{s['ic20_pos_rate']:.0f}% | {_f(s.get('spread20_mean'))} |")
    if v12:
        for k, name in (("v1", "v1 原版（对照）"), ("v2", "v2 完整（对照）")):
            s = v12.get(k, {})
            L.append(f"| {name} | {_f(s.get('ic20_mean'), 3, False)} | {_f(s.get('ic20_icir'), 2, False)} | "
                     f"{s.get('ic20_pos_rate', 0):.0f}% | {_f(s.get('spread20_mean'))} |")
    L.append("")
    L.append("逐期 IC（B_raw）：")
    L.append("")
    L.append("| 日期 | 样本 | IC20 | 前10% | 全样本 |")
    L.append("|---|---|---|---|---|")
    for r in results:
        L.append(f"| {r['date']} | {r['n_B']} | {_f(r['ic20_B_raw'], 3, False)} | "
                 f"{_f(r.get('top10_B_raw'))} | {_f(r.get('spread20_B_raw'))}（spread） |")
    L.append("")
    L.append("## C：上涨趋势 + 缩量回踩（20 日超额）")
    L.append("")
    L.append("| 组合 | 触发数 | 20日超额 | 60日超额 | 20日胜率 |")
    L.append("|---|---|---|---|---|")
    for col, name in (("c_shrink", "趋势+回踩+缩量（C 严格）"),
                      ("c_noshrink", "趋势+回踩、不要求缩量"),
                      ("trend_only", "只在趋势中（不回踩）")):
        s = csum[col]
        L.append(f"| {name} | {s['n']} | {_f(s['ex20'])} | {_f(s['ex60'])} | "
                 f"{s['win20']:.1f}% |" if s["n"] else f"| {name} | 0 | — | — | — |")
    L.append("")
    L.append("逐期触发数（C 严格）：")
    L.append("")
    L.append("| 日期 | 样本 | 触发 | 趋势中 | 当日全样本20日 |")
    L.append("|---|---|---|---|---|")
    for r in results:
        L.append(f"| {r['date']} | {r['n']} | {r['n_C']} | {r['n_trend']} | — |")
    L.append("")
    L.append("> 说明：样本为当前上市池，存在幸存者偏差；C 的触发数在弱市可能为 0，"
             "属于策略特性。结论用于方向判断，不构成投资建议。")
    (OUT / "validation_v3.md").write_text("\n".join(L), encoding="utf-8")
    print("\n".join(L[-30:]))
    print(f"\n输出：{OUT / 'validation_v3.md'}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

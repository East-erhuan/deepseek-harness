"""v1 vs v2 技术面评分的历史对照检验。

每个日期只用当时可见数据打分，统计：
  - 评分与未来 20/60 日收益的秩相关（IC）
  - 前 10% 与后 10% 的前向收益差（多空 spread）
  - 各信号组相对当日全样本的超额收益（去市场均值）
  - v2 的两个改动分别贡献多少（heat 单独 / heat+gate）

用法::

    python validate_v2.py --sample 400
    python validate_v2.py --dates 20260630 --sample 300
    python validate_v2.py --from-json      # 用已有 JSON 重新出报告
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

import technical as T  # noqa: E402
import technical_v2 as V2  # noqa: E402
from market_scan import load_qfq_bulk  # noqa: E402
from validate_score import trade_dates_after  # noqa: E402

DATES = ["20191231", "20200630", "20201231", "20210630", "20211231", "20220630",
         "20221231", "20230630", "20231231", "20240630", "20241231", "20250630",
         "20251231", "20260331", "20260630"]
OUT = Path("E:/HERMES DOC/quant/skill_output/technical_v2")


def _f(x, nd: int = 1, pct: bool = True) -> str:
    try:
        if x is None or (isinstance(x, float) and np.isnan(x)):
            return "—"
        return f"{float(x):+.{nd}f}" + ("%" if pct else "")
    except (TypeError, ValueError):
        return "—"


def rank_ic(x: pd.Series, y: pd.Series) -> float:
    sub = pd.concat([x, y], axis=1).dropna()
    if len(sub) < 30:
        return float("nan")
    return float(sub.iloc[:, 0].rank().corr(sub.iloc[:, 1].rank()))


def run_date(d: str, sample: int) -> tuple[pd.DataFrame, dict]:
    end = trade_dates_after(d, 70)
    bars = load_qfq_bulk(end, days=480)
    codes = [c for c, g in bars.items()
             if len(g[g["date"] <= pd.to_datetime(d)]) >= 120]
    random.Random(int(d)).shuffle(codes)
    codes = codes[:sample]
    mk = T.market_temperature(d)
    breadth = (mk.get("breadth") or {}).get("pct_above_ma20")

    rows = []
    for c in codes:
        g = bars[c]
        hist = g[g["date"] <= pd.to_datetime(d)].reset_index(drop=True)
        if len(hist) < 120:
            continue
        try:
            r = T.analyze(c, days=250, as_of=d, market=mk, df=hist)
        except Exception:
            continue
        i = len(hist) - 1
        f20 = (g["close"].iloc[i + 20] / g["close"].iloc[i] - 1) * 100 if i + 20 < len(g) else np.nan
        f60 = (g["close"].iloc[i + 60] / g["close"].iloc[i] - 1) * 100 if i + 60 < len(g) else np.nan
        ov_heat = V2.overlay(r, use_gate=False)
        ov_full = V2.overlay(r, use_gate=True)
        rows.append({"code": c, "v1": r["timing"]["score"],
                     "heat": ov_heat["score"], "v2": ov_full["score"],
                     "sig_v1": r["timing"]["signal"], "sig_v2": ov_full["signal"],
                     "fwd20": f20, "fwd60": f60})
    df = pd.DataFrame(rows)
    del bars
    gc.collect()
    return df, {"date": d, "n": len(df), "breadth": breadth,
                "market_label": mk.get("label"), "coeff": mk.get("position_coeff")}


def summarize(df: pd.DataFrame, meta: dict) -> dict:
    out = dict(meta)
    out["ic20"] = {k: round(rank_ic(df[k], df["fwd20"]), 3) for k in ("v1", "heat", "v2")}
    out["ic60"] = {k: round(rank_ic(df[k], df["fwd60"]), 3) for k in ("v1", "heat", "v2")}
    out["mean"] = {k: round(float(df[k].mean()), 2) for k in ("fwd20", "fwd60")}
    for k in ("v1", "heat", "v2"):
        q = df[k].rank(method="first", pct=True)
        top = df.loc[q >= 0.9, "fwd20"].mean()
        bot = df.loc[q <= 0.1, "fwd20"].mean()
        out[f"spread20_{k}"] = round(float(top - bot), 2) if pd.notna(top) and pd.notna(bot) else None
        out[f"top10_{k}"] = round(float(top), 2) if pd.notna(top) else None
        top60 = df.loc[q >= 0.9, "fwd60"].mean()
        bot60 = df.loc[q <= 0.1, "fwd60"].mean()
        out[f"spread60_{k}"] = round(float(top60 - bot60), 2) if pd.notna(top60) and pd.notna(bot60) else None
    df = df.copy()
    df["ex20"] = df["fwd20"] - df["fwd20"].mean()
    df["ex60"] = df["fwd60"] - df["fwd60"].mean()
    out["signals_v1"] = {k: {"n": int(len(g)),
                             "ex20": round(float(g["ex20"].mean()), 2),
                             "ex60": round(float(g["ex60"].mean()), 2)}
                         for k, g in df.groupby("sig_v1")}
    out["signals_v2"] = {k: {"n": int(len(g)),
                             "ex20": round(float(g["ex20"].mean()), 2),
                             "ex60": round(float(g["ex60"].mean()), 2)}
                         for k, g in df.groupby("sig_v2")}
    return out


def render(results: list, summary: dict, sig_summary: dict, n_total: int,
           sample: int, elapsed: float) -> str:
    L = ["# 技术面评分 v1 vs v2 · 历史对照", ""]
    L.append(f"- 样本：{len(results)} 个交易日 × 每日 {sample} 只（随机，≥120 根K线），"
             f"合计 {n_total} 个股票-日；耗时 {elapsed:.0f}s")
    L.append("- 收益：前复权收盘，未来 20/60 交易日；未计交易成本")
    L.append("- v2 = v1 + 过热惩罚（20日涨幅>25%、偏离MA20>15%）+ regime 门控"
             "（宽度<30% 封顶15，<45% 封顶35）")
    L.append("")
    L.append("## 逐期结果（20 日）")
    L.append("")
    L.append("| 日期 | 样本 | 宽度 | IC v1 | IC heat | IC v2 | 前10% v1 | 前10% v2 | 全样本 |")
    L.append("|---|---|---|---|---|---|---|---|---|")
    for r in results:
        L.append(f"| {r['date']} | {r['n']} | {_f(r['breadth']*100, 0, False)}% | "
                 f"{_f(r['ic20']['v1'], 3, False)} | {_f(r['ic20']['heat'], 3, False)} | "
                 f"{_f(r['ic20']['v2'], 3, False)} | {_f(r.get('top10_v1'))} | "
                 f"{_f(r.get('top10_v2'))} | {_f(r['mean']['fwd20'])} |")
    L.append("")
    L.append("## 汇总")
    L.append("")
    L.append("| 版本 | IC20 均值 | IC20 标准差 | ICIR | IC>0 胜率 | 多空 spread20 | IC60 均值 |")
    L.append("|---|---|---|---|---|---|---|")
    for k, name in (("v1", "v1 原版"), ("heat", "v2 仅过热"), ("v2", "v2 完整")):
        s = summary[k]
        L.append(f"| {name} | {_f(s['ic20_mean'], 3, False)} | {s['ic20_std']:.3f} | "
                 f"{_f(s['ic20_icir'], 2, False)} | {s['ic20_pos_rate']:.0f}% | "
                 f"{_f(s.get('spread20_mean'))} | {_f(s['ic60_mean'], 3, False)} |")
    L.append("")
    L.append("## 信号组超额收益（相对当日全样本，池化）")
    L.append("")
    L.append("| 信号 | v1 样本 | v1 20日超额 | v1 60日超额 | v2 样本 | v2 20日超额 | v2 60日超额 |")
    L.append("|---|---|---|---|---|---|---|")
    for n in ["强烈买入", "买入", "观察", "减仓", "卖出"]:
        a = sig_summary["sig_v1"].get(n, {})
        b = sig_summary["sig_v2"].get(n, {})
        L.append(f"| {n} | {a.get('n', 0)} | {_f(a.get('ex20', 0))} | {_f(a.get('ex60', 0))} | "
                 f"{b.get('n', 0)} | {_f(b.get('ex20', 0))} | {_f(b.get('ex60', 0))} |")
    L.append("")
    L.append("> 说明：样本为当前上市股票池，存在幸存者偏差；收益未扣成本；IC 为 Spearman 秩相关。"
             "结论用于方向判断，不构成投资建议。")
    return "\n".join(L)


def main(argv=None) -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--dates", default=",".join(DATES))
    ap.add_argument("--sample", type=int, default=400)
    ap.add_argument("--from-json", action="store_true")
    args = ap.parse_args(argv)

    OUT.mkdir(parents=True, exist_ok=True)
    if args.from_json:
        data = json.loads((OUT / "validation_v2.json").read_text(encoding="utf-8"))
        md = render(data["dates"], data["summary"], data["signals"],
                    data["n_total"], data["sample_per_date"], data.get("elapsed_s", 0))
        (OUT / "validation_v2.md").write_text(md, encoding="utf-8")
        print(md)
        return 0

    t0 = time.time()
    results, frames = [], []
    dates = args.dates.split(",")
    for i, d in enumerate(dates, 1):
        d = d.strip()
        print(f"[{i}/{len(dates)}] {d} …", flush=True)
        df, meta = run_date(d, args.sample)
        if df.empty:
            print("  空样本，跳过", flush=True)
            continue
        r = summarize(df, meta)
        results.append(r)
        df["date"] = d
        frames.append(df)
        print(f"  n={r['n']} breadth={r['breadth']:.2f} ic20 v1={r['ic20']['v1']} "
              f"heat={r['ic20']['heat']} v2={r['ic20']['v2']}", flush=True)

    if not results:
        print("没有结果", file=sys.stderr)
        return 1
    all_df = pd.concat(frames, ignore_index=True)

    summary = {}
    for k in ("v1", "heat", "v2"):
        ics = pd.Series([r["ic20"][k] for r in results]).dropna()
        ics60 = pd.Series([r["ic60"][k] for r in results]).dropna()
        sp = [r[f"spread20_{k}"] for r in results if r.get(f"spread20_{k}") is not None]
        summary[k] = {
            "ic20_mean": round(float(ics.mean()), 3),
            "ic20_std": round(float(ics.std()), 3),
            "ic20_icir": round(float(ics.mean() / ics.std()), 2) if ics.std() else None,
            "ic20_pos_rate": round(float((ics > 0).mean()) * 100, 0),
            "spread20_mean": round(float(np.mean(sp)), 2) if sp else None,
            "ic60_mean": round(float(ics60.mean()), 3),
            "ic60_pos_rate": round(float((ics60 > 0).mean()) * 100, 0),
        }

    sig_summary = {}
    for k in ("sig_v1", "sig_v2"):
        all_df[f"ex20_{k}"] = all_df["fwd20"] - all_df.groupby("date")["fwd20"].transform("mean")
        all_df[f"ex60_{k}"] = all_df["fwd60"] - all_df.groupby("date")["fwd60"].transform("mean")
        sig_summary[k] = {name: {"n": int(len(g)),
                                 "ex20": round(float(g[f"ex20_{k}"].mean()), 2),
                                 "ex60": round(float(g[f"ex60_{k}"].mean()), 2)}
                          for name, g in all_df.groupby(k)}

    elapsed = time.time() - t0
    out = {"dates": results, "summary": summary, "signals": sig_summary,
           "n_total": int(len(all_df)), "sample_per_date": args.sample,
           "elapsed_s": round(elapsed, 0)}
    (OUT / "validation_v2.json").write_text(json.dumps(out, ensure_ascii=False, indent=2),
                                            encoding="utf-8")
    md = render(results, summary, sig_summary, len(all_df), args.sample, elapsed)
    (OUT / "validation_v2.md").write_text(md, encoding="utf-8")
    print(md)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

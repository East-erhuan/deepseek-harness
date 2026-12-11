"""技术面评分的历史分层检验（IC / 信号组前向收益）。

在指定历史交易日上，用当时可见的数据重算每只股票的技术评分，再统计
评分与未来 20/60 日收益的秩相关（IC），以及各信号组的平均前向收益。

用法::

    python validate_score.py --dates 20251231,20260630 --sample 1200
"""

from __future__ import annotations

import argparse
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
from market_scan import load_qfq_bulk  # noqa: E402
from ashare_data import connect  # noqa: E402


def trade_dates_after(date: str, n: int) -> str:
    con = connect()
    try:
        rows = [r[0] for r in con.execute(
            "SELECT DISTINCT trade_date FROM daily WHERE trade_date > ? "
            "ORDER BY trade_date LIMIT ?", (date, n))]
    finally:
        con.close()
    return rows[-1] if rows else date


def run_date(eval_date: str, sample: int, seed: int = 42, hold=(20, 60)) -> dict:
    end = trade_dates_after(eval_date, max(hold) + 5)
    bars = load_qfq_bulk(end, days=560)
    codes = [c for c, g in bars.items()
             if len(g[g["date"] <= pd.to_datetime(eval_date)]) >= 120]
    random.Random(seed).shuffle(codes)
    codes = codes[:sample]
    mk = T.market_temperature(eval_date)

    rows, failed = [], 0
    for i, code in enumerate(codes, 1):
        g = bars[code]
        hist = g[g["date"] <= pd.to_datetime(eval_date)].reset_index(drop=True)
        if len(hist) < 120:
            continue
        try:
            r = T.analyze(code, days=250, as_of=eval_date, market=mk, df=hist)
        except Exception:
            failed += 1
            continue
        idx = len(hist) - 1
        fwd = {}
        for h in hold:
            fwd[f"fwd{h}"] = (g["close"].iloc[idx + h] / g["close"].iloc[idx] - 1) * 100 \
                if idx + h < len(g) else np.nan
        rows.append({"code": code, "score": r["timing"]["score"],
                     "signal": r["timing"]["signal"], **fwd})
        if i % 300 == 0:
            print(f"  {eval_date} {i}/{len(codes)}", flush=True)

    df = pd.DataFrame(rows)
    out = {"date": eval_date, "n": len(df), "failed": failed, "ic": {}, "signals": {}}
    for h in hold:
        col = f"fwd{h}"
        sub = df.dropna(subset=["score", col])
        ic = sub["score"].rank().corr(sub[col].rank()) if len(sub) > 30 else None
        out["ic"][f"fwd{h}"] = round(float(ic), 3) if ic == ic else None
        # 五分组
        if len(sub) > 100:
            q = pd.qcut(sub["score"], 5, labels=["Q1低", "Q2", "Q3", "Q4", "Q5高"])
            out[f"quintile_fwd{h}"] = {str(k): round(float(v), 2)
                                       for k, v in sub.groupby(q, observed=True)[col].mean().items()}
            top = sub[q == "Q5高"][col].mean()
            bot = sub[q == "Q1低"][col].mean()
            out[f"spread{h}"] = round(float(top - bot), 2)
    out["signals"] = {
        k: {"n": int(len(g)),
            "fwd20": round(float(g["fwd20"].mean()), 2) if g["fwd20"].notna().any() else None,
            "fwd60": round(float(g["fwd60"].mean()), 2) if g["fwd60"].notna().any() else None,
            "win20": round(float((g["fwd20"] > 0).mean()) * 100, 1) if g["fwd20"].notna().any() else None}
        for k, g in df.groupby("signal")}
    out["all_mean"] = {"fwd20": round(float(df["fwd20"].mean()), 2),
                       "fwd60": round(float(df["fwd60"].mean()), 2)}
    return out


def main(argv=None):
    ap = argparse.ArgumentParser()
    ap.add_argument("--dates", default="20251231,20260630")
    ap.add_argument("--sample", type=int, default=1200)
    args = ap.parse_args(argv)
    t0 = time.time()
    results = []
    for d in args.dates.split(","):
        d = d.strip()
        print(f"== {d} ==", flush=True)
        results.append(run_date(d, args.sample))
    for r in results:
        print(f"\n[{r['date']}] n={r['n']} failed={r['failed']}")
        print("  IC:", r["ic"], " spread20:", r.get("spread20"), " spread60:", r.get("spread60"))
        print("  quintile20:", r.get("quintile_fwd20"))
        print("  all_mean:", r["all_mean"])
        for k, v in r["signals"].items():
            print(f"   {k}: {v}")
    print(f"\nelapsed {time.time() - t0:.0f}s")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

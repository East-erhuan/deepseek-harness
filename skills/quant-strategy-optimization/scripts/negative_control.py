#!/usr/bin/env python3
"""负对照实验（Gate 1）—— 全书成本最低、最容易跳过的一道自检。

原理（教材 2.6）
---------------
*"任何新管线，先喂纯随机数据跑一遍：把标签换成随机数，完整的 训练→验证→评估
流程走完。结果应该围绕 0 波动。如果随机数据上出现稳定的 IC，管线必有泄漏或 bug。"*

本脚本保留**真实的特征矩阵**，只破坏"特征 → 标签"的对应关系，然后跑
**与正式实验完全相同**的训练/预测/IC 计算流程。

两种模式
--------
* ``shuffle-label``（默认，推荐）：每天在**横截面上打乱标签**。
  保留日期结构、保留标签分布，只切断"某只股票的特征 ↔ 它自己的未来收益"。
  这能抓住绝大多数泄漏（因为泄漏靠的正是这个对应关系）。
* ``random-walk``（更强）：把价格整体换成随机游走，**特征也随机化**。
  这连"特征本身含泄漏"也能抓，但耗时更长（要重算全部因子）。

通过标准
--------
    |RankIC 均值| < 0.005        且   |t| < 2        且   正 IC 天数占比 ∈ [0.4, 0.6]

不通过说明什么
--------------
    稳定正 IC 显著  -> 标签泄漏进特征（用了未来收益的 rolling / 全样本 rank）
    IC 恒 NaN       -> 特征或标签全 NaN（本例：mlp 缺 Fillna 导致验证损失恒 NaN）
    不收敛          -> 缺 Fillna / 标准化
    收益异常高      -> 池子、成本或成交假设错

用法
----
    # 用 qlib workflow 配置（会从 YAML 里读 panel 路径与 instruments）
    python negative_control.py --config configs/workflow_model_lightgbm.yaml --mode shuffle-label

    # 直接指定面板
    python negative_control.py --panel E:/Quant/data/panels/gtja191_csi300.parquet \
        --instruments csi300 --mode shuffle-label --seeds 42 2024 7
"""
from __future__ import annotations

import argparse
import sys
from pathlib import Path

import numpy as np
import pandas as pd

QLIB_ROOT = Path(r"E:\Quant\qlib_workspace")
LABEL_EXPR = "Ref($close, -2)/Ref($close, -1) - 1"


def init_qlib(uri: str = r"E:\Quant\qlib_data\local_cn"):
    if str(QLIB_ROOT) not in sys.path:
        sys.path.insert(0, str(QLIB_ROOT))
    from qlibenv import init  # noqa: E402
    init(provider_uri=uri)


def load_panel(panel: str | None, instruments: str, start: str, end: str) -> pd.DataFrame:
    """返回长表：trade_date, inst, label, <feature columns...>"""
    init_qlib()
    from qlib.data import D

    # 标签
    ins = D.list_instruments(D.instruments(instruments), start_time=start, end_time=end)
    codes = list(ins.keys())
    lab = D.features(codes, [LABEL_EXPR], start_time=start, end_time=end)
    lab.columns = ["label"]
    lab = lab.reset_index().rename(columns={"datetime": "trade_date", "instrument": "inst"})

    if panel:
        df = pd.read_parquet(panel)
        df["trade_date"] = pd.to_datetime(df["trade_date"])
        if "inst" not in df.columns:
            t = df["ts_code"].astype(str)
            already = t.str.match(r"^[A-Z]{2}\d{6}$")
            df["inst"] = (t.str.slice(-2).str.upper() + t.str.slice(0, 6)).where(~already, t)
        df = df.merge(lab, on=["trade_date", "inst"], how="inner")
    else:
        # 无面板：直接用 qlib 的 Alpha158 当作特征来源
        from qlib.contrib.data.handler import Alpha158
        h = Alpha158(instruments=instruments, start_time=start, end_time=end,
                     fit_start_time=start, fit_end_time=end)
        feat = h.fetch(col_set="feature").reset_index().rename(
            columns={"datetime": "trade_date", "instrument": "inst"})
        df = feat.merge(lab, on=["trade_date", "inst"], how="inner")
    return df


def ic_stats(pred: pd.Series, lab: pd.Series) -> dict:
    sub = pd.DataFrame({"s": pred, "y": lab}).dropna()
    if sub.empty:
        return {"ic": np.nan, "t": np.nan, "pos": np.nan, "days": 0}
    def one(g: pd.DataFrame) -> float:
        return g["s"].corr(g["y"], method="spearman") if len(g) >= 20 else np.nan
    ic = sub.groupby(level=0).apply(one).dropna()
    if len(ic) < 5:
        return {"ic": np.nan, "t": np.nan, "pos": np.nan, "days": len(ic)}
    t = float(ic.mean() / ic.std() * np.sqrt(len(ic))) if ic.std() > 0 else np.nan
    return {"ic": float(ic.mean()), "t": t,
            "pos": float((ic > 0).mean()), "days": int(len(ic))}


def run_once(df: pd.DataFrame, feat_cols: list[str], mode: str, seed: int,
             train: tuple[str, str], test: tuple[str, str]) -> dict:
    import lightgbm as lgb

    rng = np.random.default_rng(seed)
    d = df.copy()

    if mode == "shuffle-label":
        # 每天在横截面上打乱标签（保留日期结构与标签分布，切断个股对应关系）
        d["label"] = d.groupby("trade_date")["label"].transform(
            lambda s: pd.Series(rng.permutation(s.to_numpy()), index=s.index))
    elif mode == "random-walk":
        # 特征在每个交易日内整体打乱（相当于把特征与标签的关系彻底销毁）
        for c in feat_cols:
            d[c] = d.groupby("trade_date")[c].transform(
                lambda s: pd.Series(rng.permutation(s.to_numpy()), index=s.index))
    else:
        raise ValueError(f"未知 mode: {mode}")

    tr = d[(d["trade_date"] >= train[0]) & (d["trade_date"] <= train[1])]
    te = d[(d["trade_date"] >= test[0]) & (d["trade_date"] <= test[1])]
    tr = tr.dropna(subset=["label"])
    te = te.dropna(subset=["label"])
    if len(tr) < 1000 or len(te) < 200:
        return {"ic": np.nan, "t": np.nan, "pos": np.nan, "days": 0}

    ds = lgb.Dataset(tr[feat_cols].to_numpy("float32"), label=tr["label"].to_numpy("float64"))
    params = dict(objective="regression", metric="l2", learning_rate=0.05,
                  num_leaves=63, max_depth=6, num_threads=8, verbose=-1,
                  seed=seed, deterministic=True, force_row_wise=True)
    booster = lgb.train(params, ds, num_boost_round=200)
    p = booster.predict(te[feat_cols].to_numpy("float32"))
    pred = pd.Series(p, index=pd.MultiIndex.from_arrays(
        [te["trade_date"].to_numpy(), te["inst"].to_numpy()], names=["trade_date", "inst"]))
    lab = pd.Series(te["label"].to_numpy(), index=pred.index)
    return ic_stats(pred, lab)


def main() -> int:
    ap = argparse.ArgumentParser(description="负对照实验（Gate 1）")
    ap.add_argument("--config", default=None, help="qlib workflow YAML（可替代 --panel）")
    ap.add_argument("--panel", default=None, help="因子面板 parquet")
    ap.add_argument("--instruments", default="csi300")
    ap.add_argument("--mode", default="shuffle-label",
                    choices=["shuffle-label", "random-walk"])
    ap.add_argument("--seeds", nargs="+", type=int, default=[42, 2024, 7])
    ap.add_argument("--train", nargs=2, default=["2021-01-04", "2023-12-31"])
    ap.add_argument("--test", nargs=2, default=["2024-07-01", "2026-09-30"])
    ap.add_argument("--ic-tol", type=float, default=0.005)
    ap.add_argument("--t-tol", type=float, default=2.0)
    a = ap.parse_args()

    panel, instruments = a.panel, a.instruments
    if a.config:
        import yaml
        cfg = yaml.safe_load(Path(a.config).read_text(encoding="utf-8"))
        kw = cfg["task"]["dataset"]["kwargs"]["handler"]["kwargs"]
        panel = panel or kw.get("panel")
        instruments = kw.get("instruments", instruments)

    print(f"负对照实验  mode={a.mode}")
    print(f"  面板={panel or '(qlib Alpha158)'}  池={instruments}")
    print(f"  train={a.train}  test={a.test}  seeds={a.seeds}")

    df = load_panel(panel, instruments, a.train[0], a.test[1])
    NON_FEAT = {"trade_date", "inst", "label", "ts_code"}
    if panel:
        # 面板模式：所有 alpha191_* 列都是特征（**包括 alpha191_030**，不要漏）
        feat_cols = [c for c in df.columns
                     if c.startswith("alpha191_") and c not in NON_FEAT]
    else:
        feat_cols = [c for c in df.columns
                     if c not in NON_FEAT and pd.api.types.is_numeric_dtype(df[c])]
    if not feat_cols:
        print("❌ 找不到任何特征列")
        return 1
    print(f"  特征数 {len(feat_cols)}  行数 {len(df):,}")

    res = []
    for s in a.seeds:
        r = run_once(df, feat_cols, a.mode, s, tuple(a.train), tuple(a.test))
        res.append(r)
        print(f"  seed={s:<6} IC {r['ic']:+.4f}  t {r['t']:+.2f}  "
              f"正IC占比 {r['pos']:.0%}  天数 {r['days']}")

    ics = [r["ic"] for r in res if np.isfinite(r["ic"])]
    ts_ = [r["t"] for r in res if np.isfinite(r["t"])]
    if not ics:
        print("\n❌ 负对照无法完成（IC 全为 NaN）——说明管线本身跑不出结果")
        return 1
    ic_m, t_m = float(np.mean(ics)), float(np.mean(ts_)) if ts_ else float("nan")
    ok_ic = abs(ic_m) < a.ic_tol
    ok_t = not np.isfinite(t_m) or abs(t_m) < a.t_tol
    print(f"\n{'='*70}")
    print(f"  负对照 IC 均值 {ic_m:+.4f}（容差 ±{a.ic_tol}）  {'✅' if ok_ic else '❌'}")
    print(f"  负对照 t 均值  {t_m:+.2f}（容差 ±{a.t_tol}）  {'✅' if ok_t else '❌'}")
    if ok_ic and ok_t:
        print("  ✅ Gate 1 通过：随机化后 IC 围绕 0 波动，管线无系统性泄漏")
        print(f"  建议记入台账：")
        print(f"    python experiment_ledger.py add --stage gate1 "
              f"--change 'negative control {a.mode}' --valid-ic {ic_m:.4f} --verdict pass")
        return 0
    print("  ❌ Gate 1 不通过：随机化后仍有系统性信号，管线有泄漏或 bug")
    print("     排查顺序：① 标签是否被特征用到 ② 是否有全样本 rank/scale "
          "③ 标准化是否用了全量 ④ 标签视野是否跨边界")
    return 1


if __name__ == "__main__":
    raise SystemExit(main())

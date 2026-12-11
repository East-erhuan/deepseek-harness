#!/usr/bin/env python3
"""带 purge + embargo 的滚动验证（Gate 3 核心）。

为什么必须 purge / embargo（教材 9.2）
-------------------------------------
标签是"未来 H 日收益"，那么**训练集末尾 H 天的样本，标签伸进了测试期**。
这不是抽象风险，是实打实的未来信息泄漏。

    错（多数人默认这么写）：
        [------------ train ------------][--- test ---]
                                         ↑ train 末 H 天标签已跨进 test

    对：
        [------------ train ------------][purge H][embargo E][--- test ---]
        train 右端 = test_start − (H + E) 个交易日

建议 `embargo = H`（教材：隔离宽度 ≥ 标签视野，示例 H=5 → 隔离 10 天）。
本仓库标签是 T+2 → H=2，建议 `--embargo 2`（合计隔离 4 个交易日）。

输出什么（教材 9.3）
-------------------
* 逐折 RankIC / ICIR
* **正 IC 折数 / 总折数**（比均值更硬）
* 全区间拼接后的 IC / ICIR（与逐折对比，差距大 = 某折在撑）
* `--decay`：IC 衰减曲线（对 K=1,2,3,5,10,20 日前瞻收益分别算 IC）
  → **用它决定换手，比扫 20 个构造看回测更符合纪律**
* `--grouped`：十分组单调性
* `--seeds`：神经网络必须多跑几个种子，报中位数 + 极差

用法
----
    python purged_walk_forward.py --panel E:/Quant/data/panels/gtja191_csi300.parquet \
        --label-horizon 2 --embargo 2 --decay --grouped

    python purged_walk_forward.py --panel ... --model lstm --seeds 42 2024 7

⚠️ 重要：内置模型是**最小基线，不是你的正式配置**
--------------------------------------------------
`--model lgbm` 用的是 `num_leaves=63 / max_depth=6 / 300 轮 / 无早停 / 无强正则`。
如果你正式实验用的是 qlib 的 `LGBModel`（`num_leaves=210 / max_depth=8 /
lambda_l1=205.7 / lambda_l2=581 / 早停 100 轮`），**本脚本的结果会明显更差**——
实测同一份 gtja191_csi300 面板，本脚本 3 折 IC ≈ 0，而 qlib 配置口径下同 3 折 IC ≈ +0.03。

**这不是 bug，是"没调过参的基线 vs 调过参的配置"的差别。**
本脚本的定位是**验证纪律的骨架**（purge/embargo、逐折指标、分组、衰减、多种子），
不是替代你的正式训练。**要复现正式结果，请把本脚本的 `train_predict()` 换成
读你的 qlib config 的模型构造**。
"""
from __future__ import annotations

import argparse
import sys
from pathlib import Path

import numpy as np
import pandas as pd

QLIB_ROOT = Path(r"E:\Quant\qlib_workspace")
DEFAULT_WINDOWS = ["2022H2", "2023H1", "2023H2", "2024H1", "2024H2",
                   "2025H1", "2025H2", "2026H1", "2026H2"]


def half_to_range(tag: str) -> tuple[str, str]:
    y, h = int(tag[:4]), tag[4:].upper()
    if h == "H1":
        return f"{y}-01-01", f"{y}-06-30"
    return f"{y}-07-01", f"{y}-12-31"


def init_qlib(uri: str = r"E:\Quant\qlib_data\local_cn"):
    if str(QLIB_ROOT) not in sys.path:
        sys.path.insert(0, str(QLIB_ROOT))
    from qlibenv import init  # noqa: E402
    init(provider_uri=uri)


def load_data(panel: str, instruments: str, start: str, end: str,
              horizons: list[int]) -> tuple[pd.DataFrame, pd.DataFrame]:
    """返回 (特征+标签长表, 各 K 日前瞻收益宽表)。"""
    init_qlib()
    from qlib.data import D

    ins = D.list_instruments(D.instruments(instruments), start_time=start, end_time=end)
    codes = list(ins.keys())

    # 各 K 的前瞻收益（用 qlib 表达式，避免自己 shift 出错）
    exprs = [f"Ref($close, -{k})/Ref($close, -1) - 1" for k in horizons]
    fwd = D.features(codes, exprs, start_time=start, end_time=end)
    fwd.columns = [f"fwd{k}" for k in horizons]
    fwd = fwd.reset_index().rename(columns={"datetime": "trade_date", "instrument": "inst"})

    df = pd.read_parquet(panel)
    df["trade_date"] = pd.to_datetime(df["trade_date"])
    if "inst" not in df.columns:
        t = df["ts_code"].astype(str)
        already = t.str.match(r"^[A-Z]{2}\d{6}$")
        df["inst"] = (t.str.slice(-2).str.upper() + t.str.slice(0, 6)).where(~already, t)
    df = df.merge(fwd, on=["trade_date", "inst"], how="inner")
    return df, fwd


def daily_ic(pred: pd.Series, y: pd.Series, min_n: int = 20) -> pd.Series:
    sub = pd.DataFrame({"s": pred, "y": y}).dropna()
    if sub.empty:
        return pd.Series(dtype="float64")
    out = sub.groupby(level=0).apply(
        lambda g: g["s"].corr(g["y"], method="spearman") if len(g) >= min_n else np.nan)
    return out.dropna()


def summarize(ic: pd.Series) -> dict:
    if len(ic) < 5:
        return {"ic": np.nan, "icir": np.nan, "t": np.nan, "pos": np.nan, "days": len(ic)}
    m, s = float(ic.mean()), float(ic.std())
    return {"ic": m, "icir": m / s if s > 0 else np.nan,
            "t": m / s * np.sqrt(len(ic)) if s > 0 else np.nan,
            "pos": float((ic > 0).mean()), "days": int(len(ic))}


def train_predict(tr: pd.DataFrame, te: pd.DataFrame, feats: list[str],
                  model: str, seed: int, label: str = "label") -> pd.Series:
    if model == "lgbm":
        import lightgbm as lgb
        ds = lgb.Dataset(tr[feats].to_numpy("float32"),
                         label=tr[label].to_numpy("float64"))
        params = dict(objective="regression", metric="l2", learning_rate=0.05,
                      num_leaves=63, max_depth=6, num_threads=8, verbose=-1,
                      seed=seed, deterministic=True, force_row_wise=True)
        b = lgb.train(params, ds, num_boost_round=300)
        p = b.predict(te[feats].to_numpy("float32"))
    elif model == "ridge":
        from sklearn.linear_model import Ridge
        X = tr[feats].to_numpy("float64")
        X = np.nan_to_num(X, nan=0.0, posinf=0.0, neginf=0.0)
        m = Ridge(alpha=1.0).fit(X, tr[label].to_numpy("float64"))
        p = m.predict(np.nan_to_num(te[feats].to_numpy("float64"), nan=0.0,
                                    posinf=0.0, neginf=0.0))
    else:
        raise ValueError(f"本脚本内置模型只有 lgbm / ridge；{model} 请自行接 qlib 模型")
    return pd.Series(p, index=pd.MultiIndex.from_arrays(
        [te["trade_date"].to_numpy(), te["inst"].to_numpy()],
        names=["trade_date", "inst"]))


def main() -> int:
    ap = argparse.ArgumentParser(description="带 purge+embargo 的滚动验证")
    ap.add_argument("--panel", required=True)
    ap.add_argument("--instruments", default="csi300")
    ap.add_argument("--label-horizon", type=int, default=2,
                    help="标签视野（T+2 → 2）")
    ap.add_argument("--embargo", type=int, default=2,
                    help="额外隔离天数，建议 = label_horizon")
    ap.add_argument("--windows", nargs="+", default=DEFAULT_WINDOWS)
    ap.add_argument("--train-start", default="2021-01-04")
    ap.add_argument("--model", default="lgbm", choices=["lgbm", "ridge"])
    ap.add_argument("--seeds", nargs="+", type=int, default=[42])
    ap.add_argument("--decay", action="store_true", help="算 IC 衰减曲线")
    ap.add_argument("--grouped", action="store_true", help="算十分组单调性")
    a = ap.parse_args()

    horizons = [1, 2, 3, 5, 10, 20] if a.decay else [a.label_horizon]
    label_col = f"fwd{a.label_horizon}"

    print(f"滚动验证  panel={a.panel}  池={a.instruments}  model={a.model}")
    if a.model == "lgbm":
        print("  ⚠️ 内置 LightGBM 是最小基线（63 叶 / 300 轮 / 无早停），"
              "与 qlib 正式配置不同，结果不可直接对比")
    print(f"  标签视野 H={a.label_horizon}  embargo={a.embargo} "
          f"→ 每折隔离 {a.label_horizon + a.embargo} 个交易日")
    print(f"  折数 {len(a.windows)}  seeds={a.seeds}")

    df, _ = load_data(a.panel, a.instruments, a.train_start, "2026-10-09",
                      sorted(set(horizons) | {a.label_horizon}))
    df = df.rename(columns={label_col: "label"})
    feats = [c for c in df.columns if c.startswith("alpha191_")]
    if not feats:
        feats = [c for c in df.columns
                 if c not in ("trade_date", "inst", "label", "ts_code")
                 and not c.startswith("fwd") and pd.api.types.is_numeric_dtype(df[c])]
    all_days = np.sort(df["trade_date"].unique())
    print(f"  特征 {len(feats)} 个，行 {len(df):,}，交易日 {len(all_days)}")

    gap = a.label_horizon + a.embargo
    per_seed_folds: dict[int, list[dict]] = {s: [] for s in a.seeds}
    all_pred: dict[int, list[pd.Series]] = {s: [] for s in a.seeds}

    for tag in a.windows:
        ts_, te_ = half_to_range(tag)
        i0 = int(np.searchsorted(all_days, np.datetime64(ts_)))
        # ★ purge + embargo：训练/验证的右端提前 gap 个交易日
        i_end = max(i0 - gap, 0)
        if i_end <= 5:
            print(f"  {tag}: 训练窗不足，跳过")
            continue
        train_end = all_days[i_end - 1]
        tr = df[(df["trade_date"] >= a.train_start) & (df["trade_date"] <= train_end)]
        te = df[(df["trade_date"] >= ts_) & (df["trade_date"] <= te_)]
        tr = tr.dropna(subset=["label"])
        te = te.dropna(subset=["label"])
        if len(tr) < 2000 or len(te) < 200:
            print(f"  {tag}: 样本不足（train {len(tr)} / test {len(te)}），跳过")
            continue

        for s in a.seeds:
            p = train_predict(tr, te, feats, a.model, s)
            y = pd.Series(te["label"].to_numpy(), index=p.index)
            st = summarize(daily_ic(p, y))
            per_seed_folds[s].append({"窗": tag, "train_end": str(train_end)[:10],
                                      **st})
            all_pred[s].append(p)

        st0 = per_seed_folds[a.seeds[0]][-1]
        print(f"  {tag}  train_end={str(train_end)[:10]}  "
              f"IC {st0['ic']:+.4f}  ICIR {st0['icir']:+.3f}  "
              f"t {st0['t']:+.2f}  正IC {st0['pos']:.0%}  ({st0['days']}天)")

    # ── 汇总 ──
    print(f"\n{'='*78}")
    for s in a.seeds:
        fd = per_seed_folds[s]
        if not fd:
            continue
        ics = [x["ic"] for x in fd if np.isfinite(x["ic"])]
        npos = int(sum(1 for x in ics if x > 0))
        print(f"  seed={s}: 折数 {len(fd)}  IC均值 {np.mean(ics):+.4f}  "
              f"ICIR均值 {np.nanmean([x['icir'] for x in fd]):+.3f}  "
              f"**正IC折 {npos}/{len(ics)}**")
        if all_pred[s]:
            pred = pd.concat(all_pred[s])
            y_all = df.set_index(["trade_date", "inst"]).loc[pred.index, "label"]
            oa = summarize(daily_ic(pred, y_all))
            print(f"           全区间拼接 IC {oa['ic']:+.4f}  ICIR {oa['icir']:+.3f}  "
                  f"t {oa['t']:+.2f}  正IC天 {oa['pos']:.0%}")

    if len(a.seeds) > 1:
        med = [np.median([x["ic"] for x in per_seed_folds[s] if np.isfinite(x["ic"])])
               for s in a.seeds if per_seed_folds[s]]
        rng = [max([x["ic"] for x in per_seed_folds[s] if np.isfinite(x["ic"])]) -
               min([x["ic"] for x in per_seed_folds[s] if np.isfinite(x["ic"])])
               for s in a.seeds if per_seed_folds[s]]
        print(f"\n  多种子：IC 中位数极差 = {max(med)-min(med):.4f}（跨种子）")
        print(f"  判定：若该极差 ≥ 模型间差异，则**模型间不可区分**")

    # ── IC 衰减曲线 ──
    if a.decay:
        print(f"\n{'='*78}")
        print("  IC 衰减曲线（用第一个 seed 最后一折的预测，对不同 K 的前瞻收益算 IC）")
        if all_pred[a.seeds[0]]:
            p = all_pred[a.seeds[0]][-1]
            sub = df.merge(p.rename("s").reset_index(), on=["trade_date", "inst"])
            idx = pd.MultiIndex.from_arrays([sub["trade_date"], sub["inst"]])
            s_ser = pd.Series(sub["s"].to_numpy(), index=idx)
            for k in horizons:
                col = f"fwd{k}"
                if col not in sub.columns:
                    continue
                st = summarize(daily_ic(s_ser, pd.Series(sub[col].to_numpy(), index=idx)))
                print(f"    K={k:>2}  IC {st['ic']:+.4f}  t {st['t']:+.2f}")
            print("    → IC 衰减到一半处的 K，就是持仓期的上界")

    # ── 十分组单调性 ──
    if a.grouped and all_pred[a.seeds[0]]:
        print(f"\n{'='*78}\n  十分组平均未来收益")
        p = all_pred[a.seeds[0]][-1]
        sub = df.merge(p.rename("s").reset_index(), on=["trade_date", "inst"]).dropna(
            subset=["s", "label"])
        sub["g"] = sub.groupby("trade_date")["s"].transform(
            lambda s: pd.qcut(s.rank(method="first"), 10, labels=False, duplicates="drop"))
        g = sub.groupby("g")["label"].mean()
        for k, v in g.items():
            print(f"    第 {int(k)+1:>2} 组  {v:+.5f}")
        mono = bool(np.all(np.diff(g.to_numpy()) > 0))
        print(f"    单调递增: {'✅' if mono else '❌ 不单调 → 即使 IC 显著也不可用'}")
        print(f"    第10组 − 第1组 = {g.iloc[-1]-g.iloc[0]:+.5f}")

    print(f"\n建议记入台账：")
    print(f"  python experiment_ledger.py add --stage gate3 "
          f"--change 'purge={a.label_horizon}+{a.embargo}' --verdict <pass|fail>")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

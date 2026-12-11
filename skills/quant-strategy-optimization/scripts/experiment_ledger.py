#!/usr/bin/env python3
"""实验台账 —— 记录每一次尝试，并据此对"最优结果"打折。

为什么需要它
-----------
教材 11.3：*"在同一块历史上试 100 个独立的'因子+参数'组合，在 5% 显著性水平下，
大约会有 5 个'看起来显著'——纯凭运气。"*

`E:\\Quant` 2026-10 那一轮试了上千次（13 模型 × 20 构造 × 4 池子 × 4 WF 臂），
按 5% 水平推算**光靠运气就该出现约 50 个 |t|>2**。而实际找到的"显著"结果
几乎全落在有幸存者偏差的池子上——这正是"试太多次"的典型症状。

台账的唯一作用：**让"我试了多少次"这件事从记忆变成数字。**

用法
----
    python experiment_ledger.py add --stage gate3 --change "purge=4" --valid-ic 0.021 --verdict pass
    python experiment_ledger.py add --stage gate4 --candidate "lgbm+gtja191+csi300" --excess 0.041 --n-attempts auto
    python experiment_ledger.py stats
    python experiment_ledger.py discount --n 213 --best-t 2.6
    python experiment_ledger.py list --stage gate3 --limit 10
"""
from __future__ import annotations

import argparse
import json
import math
import os
import time
from pathlib import Path

def default_path() -> Path:
    return Path(os.environ.get("QUANT_LEDGER", r"E:\Quant\logs\experiment_ledger.jsonl"))


def append(rec: dict, path: Path) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    rec = {"ts": time.strftime("%Y-%m-%dT%H:%M:%S"), **rec}
    with open(path, "a", encoding="utf-8") as f:
        f.write(json.dumps(rec, ensure_ascii=False) + "\n")


def load(path: Path) -> list[dict]:
    if not path.exists():
        return []
    out = []
    for line in path.read_text(encoding="utf-8").splitlines():
        line = line.strip()
        if line:
            try:
                out.append(json.loads(line))
            except json.JSONDecodeError:
                continue
    return out


def n_attempts(recs: list[dict]) -> int:
    """尝试次数 = 所有 gate1~gate4 的记录条数（含失败）。"""
    return sum(1 for r in recs if str(r.get("stage", "")).startswith("gate"))


def norm_sf(x: float) -> float:
    """标准正态上尾概率（双尾）。"""
    return math.erfc(abs(x) / math.sqrt(2))


def cmd_add(a) -> int:
    path = default_path()
    rec: dict = {"stage": a.stage}
    for k, v in (("change", a.change), ("candidate", a.candidate),
                 ("valid_ic", a.valid_ic), ("valid_icir", a.valid_icir),
                 ("folds_pos", a.folds_pos), ("excess", a.excess),
                 ("sharpe", a.sharpe), ("note", a.note),
                 ("verdict", a.verdict)):
        if v is not None:
            rec[k] = v
    if a.n_attempts is not None:
        rec["n_attempts"] = n_attempts(load(path)) if a.n_attempts == "auto" else int(a.n_attempts)
    append(rec, path)
    n = n_attempts(load(path))
    print(f"已记录 -> {path}")
    print(f"  当前累计尝试次数 N_attempts = {n}")
    if n > 100:
        print("  ⚠️ N > 100：按铁律 3，结论必须换样本外区间复验后才能称为结论")
    elif n > 20:
        print("  ⚠️ N > 20：报告需附 Bonferroni 校正后的 p 值")
    return 0


def cmd_stats(a) -> int:
    path = default_path()
    recs = load(path)
    if not recs:
        print(f"台账为空（{path}）")
        return 0
    print(f"台账 {path}")
    print(f"  总记录 {len(recs)}   N_attempts(game*) {n_attempts(recs)}")
    by_stage: dict[str, int] = {}
    for r in recs:
        by_stage[r.get("stage", "?")] = by_stage.get(r.get("stage", "?"), 0) + 1
    print("  分阶段：")
    for k in sorted(by_stage):
        print(f"    {k:10} {by_stage[k]:>5}")
    verdicts: dict[str, int] = {}
    for r in recs:
        if "verdict" in r:
            verdicts[r["verdict"]] = verdicts.get(r["verdict"], 0) + 1
    if verdicts:
        print(f"  判定分布：{verdicts}")
    n = n_attempts(recs)
    print(f"\n  多重检验预期：5% 水平下，光靠运气就该出现约 {max(1, n // 20)} 个'显著'结果")
    return 0


def cmd_discount(a) -> int:
    """按尝试次数对"最优 t 值"打折（Bonferroni 式）。"""
    n, t = int(a.n), float(a.best_t)
    p_raw = norm_sf(t)
    p_bonf = min(1.0, p_raw * max(n, 1))
    print(f"尝试次数 N = {n}")
    print(f"最优结果的 t = {t}")
    print(f"  名义双尾 p      = {p_raw:.4g}")
    print(f"  Bonferroni 校正 = {p_bonf:.4g}   (p × N)")
    if p_bonf < 0.05:
        print("  → 校正后仍显著（<0.05）")
    elif p_raw < 0.05:
        print("  → ⚠️ 名义显著但校正后不显著：**不能称为发现**，只能算探索性线索")
    else:
        print("  → 本来就不显著")
    if n > 100:
        print("  → 且 N > 100：即使校正后显著，也须换样本外区间复验")
    return 0


def cmd_list(a) -> int:
    recs = load(default_path())
    if a.stage:
        recs = [r for r in recs if r.get("stage") == a.stage]
    recs = recs[-a.limit:]
    for r in recs:
        keys = [f"{k}={v}" for k, v in r.items() if k not in ("ts",)]
        print(f"  {r.get('ts','')[:19]}  " + "  ".join(keys))
    if not recs:
        print("  （无记录）")
    return 0


def main() -> int:
    ap = argparse.ArgumentParser(description="实验台账")
    ap.add_argument("--path", default=None)
    sub = ap.add_subparsers(dest="cmd", required=True)

    p = sub.add_parser("add", help="追加一条实验记录")
    p.add_argument("--stage", required=True,
                   help="gate0/gate1/gate2/gate3/gate4 或 data/feature/model")
    p.add_argument("--change", default=None, help="这次改了什么")
    p.add_argument("--candidate", default=None, help="候选方案名")
    p.add_argument("--valid-ic", dest="valid_ic", type=float, default=None)
    p.add_argument("--valid-icir", dest="valid_icir", type=float, default=None)
    p.add_argument("--folds-pos", dest="folds_pos", default=None, help="如 7/9")
    p.add_argument("--excess", type=float, default=None, help="仅 gate4 用")
    p.add_argument("--sharpe", type=float, default=None)
    p.add_argument("--n-attempts", dest="n_attempts", default=None,
                   help="数字或 auto")
    p.add_argument("--verdict", default=None, help="pass/fail/final/explore")
    p.add_argument("--note", default=None)
    p.set_defaults(func=cmd_add)

    p = sub.add_parser("stats", help="汇总")
    p.set_defaults(func=cmd_stats)

    p = sub.add_parser("discount", help="按尝试次数对 t 值打折")
    p.add_argument("--n", required=True, type=int)
    p.add_argument("--best-t", dest="best_t", required=True, type=float)
    p.set_defaults(func=cmd_discount)

    p = sub.add_parser("list", help="列出记录")
    p.add_argument("--stage", default=None)
    p.add_argument("--limit", type=int, default=20)
    p.set_defaults(func=cmd_list)

    a = ap.parse_args()
    if a.path:
        os.environ["QUANT_LEDGER"] = a.path
    return a.func(a)


if __name__ == "__main__":
    raise SystemExit(main())

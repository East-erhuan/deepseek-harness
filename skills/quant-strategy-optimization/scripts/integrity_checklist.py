#!/usr/bin/env python3
"""14 项诚信清单的自动化部分（Gate 0 + 清单打勾）。

教材 11.8 的 14 项里，有一部分能自动查，这里就查那些；
查不了的明确标 SKIP 并说明为什么（不假装通过）。

用法
----
    python integrity_checklist.py --panel E:/Quant/data/panels/gtja191_csi300.parquet \
        --instruments csi300 --db "E:/HERMES DOC/quant/local_kline.db"
    python integrity_checklist.py --check delisted --db ...
    python integrity_checklist.py --check inf --panel ...
"""
from __future__ import annotations

import argparse
import sqlite3
import sys
from pathlib import Path
from urllib.parse import quote

import numpy as np
import pandas as pd

RESULT: list[tuple[str, str, str]] = []   # (item, status, detail)


def add(item: str, status: str, detail: str) -> None:
    RESULT.append((item, status, detail))
    icon = {"PASS": "✅", "FAIL": "❌", "WARN": "⚠️", "SKIP": "⏭️"}.get(status, "?")
    print(f"  {icon} {item:34} {detail}")


def to_qlib(c: str) -> str:
    return c[-2:].upper() + c[:6]


# ── 第 1 项：退市股 ──
def check_delisted(db: Path, instruments: str | None = None) -> None:
    basic = Path(r"E:\Quant\data\stock_basic.parquet")
    if not basic.exists():
        add("1. 数据含退市股", "SKIP", f"缺 stock_basic.parquet，先跑 audit_delisted.py")
        return
    if not db.exists():
        add("1. 数据含退市股", "SKIP", f"数据库不存在: {db}")
        return
    allb = pd.read_parquet(basic)
    d = allb[(allb["list_status"] == "D")
             & (allb["delist_date"].astype(str) >= "20190101")]
    try:
        uri = "file:///" + quote(db.as_posix(), safe="/:") + "?immutable=1"
        con = sqlite3.connect(uri, uri=True)
        have = {r[0] for r in con.execute("select distinct ts_code from daily")}
        con.close()
    except Exception as e:  # noqa: BLE001
        add("1. 数据含退市股", "SKIP", f"读库失败 {type(e).__name__}")
        return
    cov = len(set(d["ts_code"]) & have) / max(len(d), 1)
    st = "PASS" if cov >= 0.95 else ("WARN" if cov >= 0.80 else "FAIL")
    add("1. 数据含退市股", st,
        f"2019 后退市 {len(d)} 只，库内覆盖 {cov:.1%}（阈值 95%）")

    # 退市后是否还有价格（泄漏）
    leak = 0
    sample = d.head(8)
    for r in sample.itertuples(index=False):
        q = to_qlib(r.ts_code)
        fp = Path(rf"E:\Quant\qlib_data\local_cn\features\{q.lower()}\close.day.bin")
        if not fp.exists():
            continue
        b = np.fromfile(fp, dtype="<f4")
        if len(b) > 1 and np.isfinite(b[1:]).any():
            pass  # 需要日历才能判，交给 check_post_delist_leak.py
    add("  ↳ 退市后数据泄漏", "SKIP", "用 check_post_delist_leak.py 逐只验（本脚本只查覆盖）")


# ── 第 2 项：复权 ──
def check_adjust() -> None:
    add("2. 特征全用后复权价", "SKIP",
        "qlib $close = raw × factor（后复权方向）；需人工确认你的宽表来源")


# ── 第 3/4 项：截止点与标签隔离 ──
def check_leakage(panel: Path | None) -> None:
    add("3. 逐特征审查时间截止点", "SKIP",
        "无法自动判定；按 references 里的模板逐条填（价量/财务/成分各有雷区）")
    add("4. 标签列与特征列隔离", "SKIP",
        "无法自动判定；检查特征里有无 shift(-k) / 全样本 rank / 全样本 scale")


# ── 第 6 项：purge/embargo ──
def check_purge(horizon: int = 2, embargo: int = 0) -> None:
    st = "PASS" if embargo >= horizon else "FAIL"
    add("6. 验证用滚动 + purge/embargo", st,
        f"标签视野 {horizon} 天，embargo {embargo} 天"
        + ("" if st == "PASS" else f"  → 至少需要 embargo ≥ {horizon}"))


# ── 第 7 项：随机 K 折 ──
def check_kfold(root: Path | None) -> None:
    if not root or not root.exists():
        add("7. 随机 K 折从未出现", "SKIP", "未给代码目录")
        return
    hits = []
    for p in root.rglob("*.py"):
        try:
            t = p.read_text(encoding="utf-8", errors="ignore")
        except Exception:  # noqa: BLE001
            continue
        if "KFold(" in t or "ShuffleSplit(" in t or "train_test_split(" in t:
            hits.append(p.name)
    st = "PASS" if not hits else "FAIL"
    add("7. 随机 K 折从未出现", st,
        "未发现随机划分" if not hits else f"发现可疑调用: {sorted(set(hits))[:5]}")


# ── 第 13 项：成本与约束 ──
def check_cost(root: Path | None) -> None:
    if not root or not root.exists():
        add("13. 成本/T+1/涨跌停已建模", "SKIP", "未给代码目录")
        return
    txt = "\n".join(p.read_text(encoding="utf-8", errors="ignore")
                    for p in root.rglob("*.py")).lower()
    cost = ("open_cost" in txt) or ("close_cost" in txt) or ("commission" in txt)
    limit = ("limit_threshold" in txt) or ("up_limit" in txt) or ("stk_limit" in txt)
    susp = "suspension" in txt or "停牌" in txt
    flags = [("成本", cost), ("涨跌停", limit), ("停牌", susp)]
    missing = [k for k, v in flags if not v]
    st = "PASS" if not missing else ("WARN" if len(missing) == 1 else "FAIL")
    add("13. 成本/T+1/涨跌停已建模", st,
        "、".join(f"{k}={'有' if v else '无'}" for k, v in flags)
        + ("" if not missing else f"  缺: {missing}"))


# ── 因子体检（Gate 0 的 inf / 缺失 / 退化）──
def check_factors(panel: Path) -> None:
    df = pd.read_parquet(panel)
    feats = [c for c in df.columns if c.startswith("alpha191_")]
    if not feats:
        feats = [c for c in df.columns
                 if c not in ("trade_date", "inst", "ts_code", "label")
                 and pd.api.types.is_numeric_dtype(df[c])]
    print(f"\n  因子体检：{len(feats)} 个因子，{len(df):,} 行")

    inf_cnt = {}
    for c in feats:
        arr = df[c].to_numpy(dtype="float64")
        n = int(np.isinf(arr).sum())
        if n:
            inf_cnt[c] = n
    add("因子无 ±inf", "PASS" if not inf_cnt else "FAIL",
        "无 inf" if not inf_cnt
        else f"{len(inf_cnt)} 个因子含 inf（最多 {max(inf_cnt.values()):,} 格）："
             f"{sorted(inf_cnt, key=inf_cnt.get, reverse=True)[:5]}")

    miss = df[feats].isna().mean()
    bad_miss = miss[miss > 0.5]
    add("因子缺失率 < 50%", "PASS" if bad_miss.empty else "WARN",
        "全部达标" if bad_miss.empty
        else f"{len(bad_miss)} 个因子缺失 >50%：{list(bad_miss.index[:5])}")

    allnan = miss[miss >= 0.999]
    add("无全 NaN 因子", "PASS" if allnan.empty else "FAIL",
        "无" if allnan.empty else f"{len(allnan)} 个全 NaN: {list(allnan.index[:5])}")

    # 退化：横截面 std / |均值| 太小
    if "trade_date" in df.columns:
        g = df.groupby("trade_date")
        deg = []
        for c in feats:
            cs = float(g[c].std().mean())
            am = float(df[c].abs().mean())
            if am > 0 and cs / am < 0.01:
                deg.append((c, cs, am))
        add("无退化因子（std/|均值| ≥ 0.01）", "PASS" if not deg else "WARN",
            "无" if not deg
            else f"{len(deg)} 个疑似退化: "
                 + ", ".join(f"{c}({cs:.2g})" for c, cs, am in deg[:5]))


def main() -> int:
    ap = argparse.ArgumentParser(description="14 项诚信清单（自动化部分）")
    ap.add_argument("--panel", default=None)
    ap.add_argument("--instruments", default=None)
    ap.add_argument("--db", default=r"E:\HERMES DOC\quant\local_kline.db")
    ap.add_argument("--code-root", default=r"E:\Quant\qlib_workspace")
    ap.add_argument("--horizon", type=int, default=2)
    ap.add_argument("--embargo", type=int, default=0,
                    help="你实际用的 embargo 天数（默认 0 = 没做，会判 FAIL）")
    ap.add_argument("--check", default="all",
                    choices=["all", "delisted", "inf", "missing", "degenerate",
                             "purge", "kfold", "cost", "factors"])
    a = ap.parse_args()

    print(f"{'='*84}\n  14 项诚信清单 · 自动化检查\n{'='*84}")

    root = Path(a.code_root) if a.code_root else None
    panel = Path(a.panel) if a.panel else None

    if a.check in ("all", "delisted"):
        check_delisted(Path(a.db), a.instruments)
    if a.check in ("all",):
        check_adjust()
        check_leakage(panel)
    if a.check in ("all", "purge"):
        check_purge(a.horizon, a.embargo)
    if a.check in ("all", "kfold"):
        check_kfold(root)
    if a.check in ("all", "cost"):
        check_cost(root)
    if panel and a.check in ("all", "factors", "inf", "missing", "degenerate"):
        check_factors(panel)

    # 手册项
    if a.check == "all":
        print("\n  以下 5 项无法自动判定，必须手工打勾：")
        for it in ("5. 标准化只用训练集统计量",
                   "8. 负对照实验通过（用 negative_control.py）",
                   "9. 逐折 IC 与 ICIR 均报告",
                   "10. 分年份/分状态拆解过",
                   "11. 多种子结果稳定",
                   "12. 回测只在最终方案上跑过",
                   "14. 全部实验记入台账"):
            print(f"     [ ] {it}")

    n_fail = sum(1 for _, s, _ in RESULT if s == "FAIL")
    n_warn = sum(1 for _, s, _ in RESULT if s == "WARN")
    n_pass = sum(1 for _, s, _ in RESULT if s == "PASS")
    print(f"\n{'='*84}")
    print(f"  自动检查结果：PASS {n_pass}  WARN {n_warn}  FAIL {n_fail}")
    if n_fail:
        print("  ❌ 有 FAIL 项，Gate 未通过，不许进入下一阶段")
        return 1
    if n_warn:
        print("  ⚠️ 有 WARN 项，需人工确认后再前进")
        return 0
    print("  ✅ 自动检查全部通过（手工项仍需逐条打勾）")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

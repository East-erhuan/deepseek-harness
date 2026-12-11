"""A 股基本面选股：质量 × 成长 × 估值 × 安全垫 打分与筛选。

用法示例::

    python screen.py                          # 全市场综合排名 Top 40
    python screen.py --preset quality_growth  # 质量成长
    python screen.py --preset deep_value --top 30 --out D:/tmp
    python screen.py --explain 600519.SH      # 单只股票的评分明细
    python screen.py --list-presets

数据口径：本地 fina/income parquet（季报，YTD 累计）+ Tushare 当日 daily_basic。
ROE/ROIC/ROA 按季度年化（Q1×4、H1×2、Q3×4/3），仅用于横截面比较。
"""

from __future__ import annotations

import argparse
import json
import sys
from datetime import datetime
from pathlib import Path

import numpy as np
import pandas as pd

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "_lib"))
from ashare_data import (  # noqa: E402
    beneish_m,
    daily_basic,
    fund_dir,
    fundamentals_snapshot,
    latest_trade_date,
    normalize_code,
    universe,
    vip_snapshot,
)

OUT_DEFAULT = "E:/HERMES DOC/quant/skill_output/fundamental_screen"
FIN_INDUSTRIES = ("银行", "保险", "证券", "多元金融", "信托", "金融服务")

PRESETS = {
    "all": {
        "label": "综合排名（不额外过滤）",
        "filters": {},
        "weights": {"quality": 0.35, "growth": 0.30, "value": 0.25, "safety": 0.10},
    },
    "quality_growth": {
        "label": "质量成长：高 ROE + 持续增长 + 估值不离谱",
        "filters": {
            "roe_ann": (12, None), "rev_cagr3": (8, None),
            "netprofit_yoy": (5, None), "pe_ttm": (0, 50),
            "debt_to_assets": (None, 65), "ocf_to_eps": (0.6, None),
        },
        "weights": {"quality": 0.40, "growth": 0.32, "value": 0.18, "safety": 0.10},
    },
    "deep_value": {
        "label": "深度价值：低估值 + 有股息 + 不亏损",
        "filters": {
            "pe_ttm": (0, 12), "pb": (0, 1.5), "dv_ttm": (2, None),
            "roe_ann": (8, None), "debt_to_assets": (None, 70),
        },
        "weights": {"quality": 0.25, "growth": 0.15, "value": 0.45, "safety": 0.15},
    },
    "garp": {
        "label": "GARP：增长与估值匹配（PEG ≤ 1.2）",
        "filters": {
            "peg": (0, 1.2), "rev_cagr3": (12, None),
            "roe_ann": (12, None), "netprofit_yoy": (10, None),
        },
        "weights": {"quality": 0.32, "growth": 0.36, "value": 0.24, "safety": 0.08},
    },
    "dividend": {
        "label": "红利：高股息 + 现金流稳 + 负债可控",
        "filters": {
            "dv_ttm": (3, None), "roe_ann": (9, None),
            "debt_to_assets": (None, 60), "ocf_to_eps": (0.7, None),
        },
        "weights": {"quality": 0.30, "growth": 0.10, "value": 0.40, "safety": 0.20},
    },
}


# --------------------------------------------------------------------------
# 数据准备
# --------------------------------------------------------------------------
def _quarter(end_date: str) -> int:
    return {"0331": 1, "0630": 2, "0930": 3, "1231": 4}.get(str(end_date)[4:], 4)


def _prev_year(end_date: str, years: int = 1) -> str:
    return f"{int(str(end_date)[:4]) - years}{str(end_date)[4:]}"


def build_panel(as_of: str, include_st: bool = False, include_bj: bool = False,
                min_amount_wan: float = 1000.0, period: str | None = None) -> pd.DataFrame:
    """全市场基本面面板：财务 + 估值 + 行业 + 派生指标。

    优先 Tushare VIP 按报告期批量拉（最新、含资产负债表/现金流量表）；
    失败时退回本地 parquet（较旧、无资产负债表）。
    """
    uni = universe(date=as_of, exclude_st=not include_st,
                   exclude_bj=not include_bj, min_amount_wan=min_amount_wan)

    fina = pd.DataFrame()
    used_period = period
    try:
        fina, used_period = vip_snapshot(period=period)
        fina["end_date"] = used_period
        rename = {"n_income_attr_p": "is_n_income_attr_p", "revenue": "is_revenue",
                  "sell_exp": "is_sell_exp", "admin_exp": "is_admin_exp",
                  "rd_exp": "is_rd_exp"}
        fina = fina.rename(columns={k: v for k, v in rename.items() if k in fina.columns})
    except Exception as exc:
        print(f"[warn] VIP 快照失败，退回本地 parquet：{exc}", file=sys.stderr)
        fina = fundamentals_snapshot(as_of=as_of)

    df = uni.merge(fina, on="ts_code", how="inner")
    if df.empty:
        return df
    if used_period and str(used_period) > as_of:
        print(f"[warn] 报告期 {used_period} 晚于交易日 {as_of}，存在前视风险；"
              f"请用 --period 指定更早的报告期", file=sys.stderr)

    df["q"] = df["end_date"].map(_quarter)
    df["annual_factor"] = 4.0 / df["q"]
    # roe_waa（加权平均 ROE）比 roe 稳定：个别公司 roe 字段会返回 0.0049 这类异常值
    df["roe_used"] = df["roe_waa"].where(df["roe_waa"].notna(), df["roe"])
    for col in ("roe_used", "roic", "roa"):
        if col in df:
            df[f"{col}_ann"] = pd.to_numeric(df[col], errors="coerce") * df["annual_factor"]
    df["roe_ann"] = df["roe_used_ann"]

    df["eps"] = pd.to_numeric(df["eps"], errors="coerce")
    df["ocfps"] = pd.to_numeric(df["ocfps"], errors="coerce")
    df["bps"] = pd.to_numeric(df["bps"], errors="coerce")
    df["ocf_to_eps"] = np.where(df["eps"] > 0, df["ocfps"] / df["eps"], np.nan)
    df["deduction_ratio"] = np.where(
        df["is_n_income_attr_p"] > 0, df["profit_dedt"] / df["is_n_income_attr_p"], np.nan)
    exp = df[["is_sell_exp", "is_admin_exp", "is_rd_exp"]].fillna(0).sum(axis=1)
    df["expense_ratio"] = np.where(df["is_revenue"] > 0, exp / df["is_revenue"] * 100, np.nan)

    # 现金流与应计
    if "n_cashflow_act" in df:
        df["ocf_to_ni"] = np.where(df["is_n_income_attr_p"] > 0,
                                   df["n_cashflow_act"] / df["is_n_income_attr_p"], np.nan)
        df["accruals_pct"] = np.where(
            df["total_assets"] > 0,
            (df["is_n_income_attr_p"] - df["n_cashflow_act"]) / df["total_assets"] * 100, np.nan)

    # 应收 / 存货 / 商誉 / 有息负债
    if "accounts_receiv_ly" in df:
        df["rev_growth"] = np.where(df["revenue_ly"] > 0,
                                    df["is_revenue"] / df["revenue_ly"] - 1, np.nan) * 100
        df["ar_growth"] = np.where(df["accounts_receiv_ly"] > 0,
                                   df["accounts_receiv"] / df["accounts_receiv_ly"] - 1,
                                   np.nan) * 100
        df["inv_growth"] = np.where(df["inventories_ly"] > 0,
                                    df["inventories"] / df["inventories_ly"] - 1,
                                    np.nan) * 100
        df["ar_minus_rev"] = df["ar_growth"] - df["rev_growth"]
        df["inv_minus_rev"] = df["inv_growth"] - df["rev_growth"]
    if "goodwill" in df and "total_hldr_eqy_exc_min_int" in df:
        df["goodwill_ratio"] = np.where(
            df["total_hldr_eqy_exc_min_int"] > 0,
            df["goodwill"].fillna(0) / df["total_hldr_eqy_exc_min_int"] * 100, np.nan)
    debt_cols = [c for c in ("st_borr", "lt_borr", "bond_payable") if c in df]
    if debt_cols and "total_hldr_eqy_exc_min_int" in df:
        df["interest_debt_ratio"] = np.where(
            df["total_hldr_eqy_exc_min_int"] > 0,
            df[debt_cols].fillna(0).sum(axis=1) / df["total_hldr_eqy_exc_min_int"] * 100, np.nan)

    # 毛利率变化：VIP 自带去年同期
    if "grossprofit_margin_ly" in df:
        df["gm_change"] = df["grossprofit_margin"] - df["grossprofit_margin_ly"]
    else:
        f = pd.read_parquet(Path(fund_dir()) / "fina.parquet")
        f["end_date"] = f["end_date"].astype(str)
        f["ly_date"] = f["end_date"].map(lambda x: _prev_year(x, 1))
        df["ly_date"] = df["end_date"].map(lambda x: _prev_year(x, 1))
        gm = f[["ts_code", "end_date", "grossprofit_margin"]].rename(
            columns={"end_date": "ly_date", "grossprofit_margin": "gm_ly"})
        df = df.merge(gm, on=["ts_code", "ly_date"], how="left")
        df["gm_change"] = df["grossprofit_margin"] - df["gm_ly"]

    # 3 年营收 CAGR（同季度口径，用本地历史）
    inc = pd.read_parquet(Path(fund_dir()) / "income.parquet")
    inc["end_date"] = inc["end_date"].astype(str)
    inc["y3_date"] = inc["end_date"].map(lambda x: _prev_year(x, 3))
    df["y3_date"] = df["end_date"].map(lambda x: _prev_year(x, 3))
    rev3 = inc[["ts_code", "end_date", "revenue"]].rename(
        columns={"end_date": "y3_date", "revenue": "revenue_3y"})
    df = df.merge(rev3, on=["ts_code", "y3_date"], how="left")
    df["rev_cagr3"] = np.where(
        (df["revenue_3y"] > 0) & (df["is_revenue"] > 0),
        (df["is_revenue"] / df["revenue_3y"]) ** (1 / 3) - 1, np.nan) * 100

    # Beneish M-score（有去年同期资产负债表时）
    if "accounts_receiv_ly" in df:
        df["m_score"] = beneish_m(df)

    # 估值
    val = daily_basic(as_of)
    keep = [c for c in ("ts_code", "pe_ttm", "pb", "ps_ttm", "dv_ttm",
                        "total_mv", "turnover_rate") if c in val.columns]
    df = df.merge(val[keep], on="ts_code", how="left")
    df["peg"] = np.where((df["pe_ttm"] > 0),
                         df["pe_ttm"] / df[["netprofit_yoy", "rev_cagr3"]].max(axis=1)
                         .clip(5, 50), np.nan)
    df["is_fin"] = df["industry"].fillna("").str.contains("|".join(FIN_INDUSTRIES), regex=True)

    df["as_of"] = as_of
    df["end_date"] = df["end_date"].astype(str)
    df["data_lag_days"] = (pd.to_datetime(as_of) - pd.to_datetime(df["end_date"])).dt.days
    df.attrs["period"] = used_period
    return df.reset_index(drop=True)


# --------------------------------------------------------------------------
# 打分
# --------------------------------------------------------------------------
def _pct_rank(s: pd.Series, ascending: bool = True, groups: pd.Series | None = None) -> pd.Series:
    """横截面百分位 0~1；ascending=False 表示数值越小越好。"""
    s = pd.to_numeric(s, errors="coerce")
    if groups is None:
        return s.rank(pct=True, ascending=ascending)
    return s.groupby(groups).rank(pct=True, ascending=ascending)


def _scale(x: pd.Series, lo: float, hi: float, higher_better: bool = True) -> pd.Series:
    x = pd.to_numeric(x, errors="coerce")
    z = ((x - lo) / (hi - lo)).clip(0, 1)
    return z if higher_better else 1 - z


def score(df: pd.DataFrame, weights: dict) -> pd.DataFrame:
    """四维打分（0~100）+ 红旗扣分。

    每个子项先转成 0~1，再做「行业内相对 + 绝对值」混合，避免小行业里
    矮子里拔将军把分数打高；缺失值按中性 0.5 处理，绝不因为一个 NaN
    把整项清零。
    """
    ind = df["industry"].fillna("未分类")

    def fill(s, v=0.5):
        return pd.to_numeric(s, errors="coerce").fillna(v).clip(0, 1)

    def mix(rel, absolute, w_rel=0.6):
        return w_rel * fill(rel) + (1 - w_rel) * fill(absolute)

    # 质量
    roe_capped = df["roe_ann"].clip(upper=80)   # 极低净资产会把 ROE 顶到 100%+
    q_roe = mix(_pct_rank(roe_capped, groups=ind), _scale(roe_capped, 5, 25), 0.65)
    q_roic = mix(_pct_rank(df["roic_ann"], groups=ind), _scale(df["roic_ann"], 2, 18), 0.5)
    q_gm = fill(_pct_rank(df["grossprofit_margin"], groups=ind), 0.5)
    q_cash = fill(_scale(df["ocf_to_eps"].clip(0, 2), 0.2, 1.2), 0.5)
    q_ded = fill(_scale(df["deduction_ratio"].clip(0, 1.2), 0.6, 1.0), 0.5)
    df["s_quality"] = (0.30 * q_roe + 0.20 * q_roic + 0.15 * q_gm
                       + 0.20 * q_cash + 0.15 * q_ded).clip(0, 1)

    # 成长
    g_cagr = fill(_pct_rank(df["rev_cagr3"], groups=ind), 0.45)
    g_ni = fill(_pct_rank(df["netprofit_yoy"], groups=ind), 0.45)
    g_dt = fill(_pct_rank(df["dt_netprofit_yoy"], groups=ind), 0.45)
    g_consist = fill(_scale(df[["or_yoy", "netprofit_yoy"]].min(axis=1), -20, 30), 0.45)
    df["s_growth"] = (0.35 * g_cagr + 0.25 * g_ni + 0.20 * g_dt + 0.20 * g_consist).clip(0, 1)

    # 估值（同行业内比较，越低越便宜；亏损股 PE 给最低分）
    v_pe = _pct_rank(df["pe_ttm"].where(df["pe_ttm"] > 0), ascending=False, groups=ind)
    v_pe = fill(v_pe, 0.15)
    v_pb = fill(_pct_rank(df["pb"].where(df["pb"] > 0), ascending=False, groups=ind), 0.5)
    v_peg = fill(_pct_rank(df["peg"].where(df["peg"] > 0), ascending=False, groups=ind), 0.5)
    v_div = fill(_scale(df["dv_ttm"].clip(0, 8), 0.5, 5), 0.4)
    df["s_value"] = (0.34 * v_pe + 0.26 * v_pb + 0.24 * v_peg + 0.16 * v_div).clip(0, 1)

    # 安全垫
    safe_debt = fill(_scale(df["debt_to_assets"], 20, 70, higher_better=False), 0.4)
    safe_debt = safe_debt.where(~df["is_fin"], 0.5)          # 金融业负债率无意义
    safe_cr = fill(_scale(df["current_ratio"].clip(0, 4), 0.8, 2.5), 0.4)
    safe_cr = safe_cr.where(~df["is_fin"], 0.5)
    df["s_safety"] = (0.6 * safe_debt + 0.4 * safe_cr).clip(0, 1)

    df["score_raw"] = (100 * (weights["quality"] * df["s_quality"]
                              + weights["growth"] * df["s_growth"]
                              + weights["value"] * df["s_value"]
                              + weights["safety"] * df["s_safety"]))
    return df


def red_flags(df: pd.DataFrame) -> pd.DataFrame:
    """逐条红旗。返回 flags(list) 与 penalty。"""
    flags, penalty = [], []
    for _, r in df.iterrows():
        f = []
        if pd.notna(r["eps"]) and r["eps"] < 0:
            f.append("亏损")
        if pd.notna(r["ocfps"]) and r["ocfps"] < 0:
            f.append("经营现金流为负")
        if pd.notna(r["ocf_to_eps"]) and r["eps"] > 0 and r["ocf_to_eps"] < 0.5:
            f.append(f"现金流/利润仅{r['ocf_to_eps']:.2f}")
        if pd.notna(r["deduction_ratio"]) and r["deduction_ratio"] < 0.6:
            f.append(f"扣非占比{r['deduction_ratio']:.0%}")
        if pd.notna(r["gm_change"]) and r["gm_change"] < -5:
            f.append(f"毛利率降{r['gm_change']:.1f}pp")
        if not r["is_fin"] and pd.notna(r["debt_to_assets"]) and r["debt_to_assets"] > 70:
            f.append(f"资产负债率{r['debt_to_assets']:.0f}%")
        if (pd.notna(r["netprofit_yoy"]) and pd.notna(r["or_yoy"])
                and r["netprofit_yoy"] > 100 and r["or_yoy"] < 10):
            f.append("利润与营收背离")
        if pd.notna(r["or_yoy"]) and r["or_yoy"] < -20:
            f.append(f"营收降{r['or_yoy']:.0f}%")
        if pd.notna(r["data_lag_days"]) and r["data_lag_days"] > 240:
            f.append("财报陈旧")
        if pd.notna(r["roe_ann"]) and r["roe_ann"] > 80:
            f.append(f"ROE异常({r['roe_ann']:.0f}%)")
        if "m_score" in r and pd.notna(r["m_score"]) and r["m_score"] > -1.78:
            f.append(f"Beneish M={r['m_score']:.2f}")
        if ("ar_minus_rev" in r and pd.notna(r["ar_minus_rev"]) and r["ar_minus_rev"] > 30
                and pd.notna(r.get("accounts_receiv")) and pd.notna(r.get("total_assets"))
                and r["total_assets"] > 0 and r["accounts_receiv"] / r["total_assets"] > 0.05):
            f.append(f"应收增速超营收{r['ar_minus_rev']:.0f}pp")
        if ("goodwill_ratio" in r and pd.notna(r["goodwill_ratio"])
                and r["goodwill_ratio"] > 30):
            f.append(f"商誉/净资产{r['goodwill_ratio']:.0f}%")
        if ("accruals_pct" in r and pd.notna(r["accruals_pct"]) and r["accruals_pct"] > 10):
            f.append(f"应计利润{r['accruals_pct']:.0f}%")
        flags.append(f)
        penalty.append(min(len(f) * 6, 24))
    df = df.copy()
    df["flags"] = flags
    df["n_flags"] = [len(x) for x in flags]
    df["penalty"] = penalty
    df["score"] = (df["score_raw"] - df["penalty"]).clip(0, 100).round(1)
    return df


def tier(row) -> str:
    if row["n_flags"] == 0 and row["score"] >= 75:
        return "A"
    if row["n_flags"] <= 1 and row["score"] >= 65:
        return "B"
    if row["score"] >= 55:
        return "C"
    return "D"


def apply_filters(df: pd.DataFrame, filters: dict) -> pd.DataFrame:
    out = df.copy()
    for col, (lo, hi) in filters.items():
        if col not in out.columns:
            continue
        v = pd.to_numeric(out[col], errors="coerce")
        mask = v.notna()
        if lo is not None:
            mask &= v >= lo
        if hi is not None:
            mask &= v <= hi
        out = out[mask]
    return out


# --------------------------------------------------------------------------
# 报告
# --------------------------------------------------------------------------
def _fmt(v, nd=1, pct=False, money=False):
    if v is None or (isinstance(v, float) and np.isnan(v)):
        return "-"
    if money:
        return f"{v / 10000:.1f}亿" if abs(v) >= 1e8 else f"{v / 1e4:.0f}万"
    if pct:
        return f"{v:.{nd}f}%"
    return f"{v:.{nd}f}"


def to_markdown(df: pd.DataFrame, meta: dict, top: int = 40) -> str:
    lines = []
    lines.append(f"# A股基本面选股 · {meta['preset_label']}")
    lines.append("")
    lines.append(f"- 数据截止：**{meta['as_of']}**（财报期 {meta['period']}，"
                 f"估值日 {meta['val_date']}）")
    lines.append(f"- 股票池：{meta['n_universe']} → 财务匹配 {meta['n_panel']} → "
                 f"预设过滤 {meta['n_filtered']} → 输出 {min(top, len(df))}")
    lines.append(f"- 评分：质量 {meta['w']['quality']:.0%} / 成长 {meta['w']['growth']:.0%} / "
                 f"估值 {meta['w']['value']:.0%} / 安全垫 {meta['w']['safety']:.0%}；"
                 "红旗每条 -6 分（上限 -24）")
    lines.append("")
    lines.append("| # | 代码 | 名称 | 行业 | 分数 | 级 | ROE(年化) | 营收3年CAGR | 净利YoY | PE | PB | PEG | M分 | 股息 | 负债率 | 现金流/利润 | 红旗 |")
    lines.append("|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|")
    for i, (_, r) in enumerate(df.head(top).iterrows(), 1):
        lines.append(
            f"| {i} | {r['ts_code']} | {r['name']} | {r['industry']} | {r['score']:.1f} | {r['tier']} | "
            f"{_fmt(r['roe_ann'], pct=True)} | {_fmt(r['rev_cagr3'], pct=True)} | "
            f"{_fmt(r['netprofit_yoy'], pct=True)} | {_fmt(r['pe_ttm'])} | {_fmt(r['pb'], 2)} | "
            f"{_fmt(r['peg'], 2)} | {_fmt(r.get('m_score'), 2)} | {_fmt(r['dv_ttm'], pct=True)} | "
            f"{_fmt(r['debt_to_assets'], pct=True)} | "
            f"{_fmt(r['ocf_to_eps'], 2)} | {'; '.join(r['flags']) or '—'} |")
    lines.append("")
    lines.append("## 前 10 名简评")
    lines.append("")
    for _, r in df.head(10).iterrows():
        good = []
        if r["roe_ann"] >= 15:
            good.append(f"ROE {r['roe_ann']:.1f}%")
        if r["rev_cagr3"] >= 10:
            good.append(f"3年营收CAGR {r['rev_cagr3']:.1f}%")
        if r["ocf_to_eps"] >= 1:
            good.append(f"现金流覆盖利润 {r['ocf_to_eps']:.2f}×")
        if pd.notna(r["dv_ttm"]) and r["dv_ttm"] >= 2:
            good.append(f"股息 {r['dv_ttm']:.1f}%")
        if pd.notna(r["peg"]) and 0 < r["peg"] <= 1:
            good.append(f"PEG {r['peg']:.2f}")
        bad = "；".join(r["flags"]) if r["flags"] else "无"
        lines.append(f"- **{r['name']}（{r['ts_code']}）** {r['score']:.1f} 分："
                     f"{'、'.join(good) or '各项均衡'}。红旗：{bad}。")
    lines.append("")
    lines.append("> 过滤条件（预设）：" + (json.dumps(meta["filters"], ensure_ascii=False)
                                     if meta["filters"] else "无"))
    lines.append("")
    lines.append("下一步：对名单逐个跑 `ashare-fraud-minesweeper`（排雷）→ "
                 "`ashare-technical-timing`（择时）。")
    return "\n".join(lines)


def main(argv=None):
    ap = argparse.ArgumentParser(description="A股基本面选股")
    ap.add_argument("--date", default=None, help="交易日 YYYYMMDD，默认本地最新")
    ap.add_argument("--period", default=None, help="报告期 YYYYMMDD，默认最新可用（如 20260630）")
    ap.add_argument("--preset", default="all", choices=list(PRESETS))
    ap.add_argument("--top", type=int, default=40)
    ap.add_argument("--min-score", type=float, default=0)
    ap.add_argument("--out", default=OUT_DEFAULT)
    ap.add_argument("--include-st", action="store_true")
    ap.add_argument("--include-bj", action="store_true")
    ap.add_argument("--min-amount", type=float, default=1000, help="日成交额下限（万元）")
    ap.add_argument("--min-mv", type=float, default=0, help="总市值下限（亿元）")
    ap.add_argument("--industry", default=None,
                    help="只保留这些行业，逗号分隔，如 半导体,化学制药")
    ap.add_argument("--codes", default=None,
                    help="只保留文件里的代码（每行一个，txt/csv 均可）")
    ap.add_argument("--explain", default=None, help="输出单只股票的评分明细")
    ap.add_argument("--list-presets", action="store_true")
    ap.add_argument("--json", action="store_true")
    args = ap.parse_args(argv)

    if args.list_presets:
        for k, v in PRESETS.items():
            print(f"{k:16s} {v['label']}")
            print(f"{'':16s} 过滤: {v['filters'] or '无'}")
        return 0

    as_of = args.date or latest_trade_date()
    preset = PRESETS[args.preset]
    panel = build_panel(as_of, include_st=args.include_st, include_bj=args.include_bj,
                        min_amount_wan=args.min_amount, period=args.period)
    n_panel_raw = len(panel)
    if panel.empty:
        print("没有可用的股票池，检查数据库与 as_of 日期", file=sys.stderr)
        return 1

    if args.min_mv:
        panel = panel[pd.to_numeric(panel["total_mv"], errors="coerce") >= args.min_mv * 1e4]
    if args.industry:
        wanted = [x.strip() for x in args.industry.split(",") if x.strip()]
        panel = panel[panel["industry"].fillna("").apply(
            lambda s: any(w in s for w in wanted))]
    if args.codes:
        raw = Path(args.codes).read_text(encoding="utf-8-sig")
        codes = {normalize_code(x) for x in raw.replace(",", "\n").split()
                 if x.strip() and not x.strip().startswith("#")}
        panel = panel[panel["ts_code"].isin(codes)]
    if panel.empty:
        print("过滤后没有股票了，放宽 --industry/--codes/--min-mv", file=sys.stderr)
        return 1

    scored = red_flags(score(panel, preset["weights"]))
    filtered = apply_filters(scored, preset["filters"])
    filtered = filtered[filtered["score"] >= args.min_score]
    filtered["tier"] = filtered.apply(tier, axis=1)
    filtered = filtered.sort_values(["score", "roe_ann"], ascending=False)

    meta = {
        "as_of": as_of,
        "period": str(panel.attrs.get("period") or panel["end_date"].max()),
        "val_date": as_of,
        "preset": args.preset,
        "preset_label": preset["label"],
        "w": preset["weights"],
        "filters": {k: list(v) for k, v in preset["filters"].items()},
        "n_universe": len(universe(date=as_of, exclude_st=not args.include_st,
                                   exclude_bj=not args.include_bj,
                                   min_amount_wan=args.min_amount)),
        "n_panel": n_panel_raw,
        "n_filtered": len(filtered),
    }

    if args.explain:
        code = normalize_code(args.explain)
        row = scored[scored["ts_code"] == code]
        if row.empty:
            print(f"{code} 不在股票池（可能停牌/ST/北交所/财务缺失）", file=sys.stderr)
            return 1
        r = row.iloc[0]
        detail = {
            "ts_code": code, "name": r["name"], "industry": r["industry"],
            "score": float(r["score"]), "tier": tier(r),
            "sub_scores": {k: round(float(r[f"s_{k}"]) * 100, 1)
                           for k in ("quality", "growth", "value", "safety")},
            "metrics": {k: (None if pd.isna(r[k]) else float(r[k])) for k in (
                "roe_ann", "roic_ann", "grossprofit_margin", "netprofit_margin",
                "or_yoy", "netprofit_yoy", "rev_cagr3", "pe_ttm", "pb", "peg",
                "dv_ttm", "debt_to_assets", "ocf_to_eps", "deduction_ratio",
                "m_score", "accruals_pct", "ar_minus_rev", "goodwill_ratio",
                "data_lag_days") if k in r.index},
            "flags": r["flags"], "end_date": r["end_date"],
        }
        print(json.dumps(detail, ensure_ascii=False, indent=2))
        return 0

    outdir = Path(args.out)
    outdir.mkdir(parents=True, exist_ok=True)
    tag = f"{as_of}_{args.preset}"
    md = to_markdown(filtered, meta, args.top)
    (outdir / f"screen_{tag}.md").write_text(md, encoding="utf-8")

    cols = ["ts_code", "name", "industry", "score", "tier", "roe_ann", "roic_ann",
            "grossprofit_margin", "rev_cagr3", "or_yoy", "netprofit_yoy",
            "pe_ttm", "pb", "peg", "dv_ttm", "debt_to_assets", "ocf_to_eps",
            "deduction_ratio", "end_date", "flags"]
    filtered.head(max(args.top, 100))[cols].to_csv(
        outdir / f"screen_{tag}.csv", index=False, encoding="utf-8-sig")
    (outdir / f"screen_{tag}.json").write_text(
        json.dumps({"meta": meta,
                    "rows": json.loads(filtered.head(max(args.top, 100))[cols]
                                       .to_json(orient="records", force_ascii=False))},
                   ensure_ascii=False, indent=2), encoding="utf-8")

    print(f"股票池 {meta['n_universe']}，财务匹配 {meta['n_panel']}，"
          f"过滤后 {meta['n_filtered']}，输出 {min(args.top, len(filtered))}")
    print(md.split("## 前 10 名简评")[0])
    print(f"报告：{outdir / f'screen_{tag}.md'}")
    if args.json:
        print(json.dumps({"meta": meta, "top": json.loads(
            filtered.head(args.top)[["ts_code", "name", "score", "tier"]]
            .to_json(orient="records", force_ascii=False))}, ensure_ascii=False))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

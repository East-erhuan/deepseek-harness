"""全市场个股扫描：基本面四维打分 × 技术面择时，一遍输出全表。

用法::

    python market_scan.py                  # 全市场（约 5000 只）
    python market_scan.py --limit 200      # 只跑前 200 只，用于试跑
    python market_scan.py --date 20261020 --days 250
    python market_scan.py --top 60 --out D:/tmp/scan

输出：market_scan_<日期>.csv / .md / .json，含
  - 基本面：分数、级、ROE、营收3年CAGR、净利YoY、PE/PB/股息/负债、红旗
  - 技术面：评分、信号、象限、现价、入场、止损、仓位%
  - 综合分 combined = 0.6×基本面 + 0.4×技术面（技术面从 -100~100 映射到 0~100）
"""

from __future__ import annotations

import argparse
import json
import sys
import time
from pathlib import Path

import numpy as np
import pandas as pd

_SKILLS = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(_SKILLS / "_lib"))
sys.path.insert(0, str(_SKILLS / "ashare-fundamental-screening" / "scripts"))
sys.path.insert(0, str(_SKILLS / "ashare-technical-timing" / "scripts"))

import screen as S  # noqa: E402
import technical as T  # noqa: E402
from ashare_data import connect, latest_trade_date  # noqa: E402

OUT_DEFAULT = "E:/HERMES DOC/quant/skill_output/market_scan"
BUY_SIGNALS = ("强烈买入", "买入")


def fm(x, nd: int = 1, suffix: str = "") -> str:
    """NaN 安全的格式化。"""
    try:
        if x is None or (isinstance(x, float) and np.isnan(x)):
            return "-"
        return f"{float(x):.{nd}f}{suffix}"
    except (TypeError, ValueError):
        return "-"


def load_qfq_bulk(as_of: str, days: int = 260) -> dict[str, pd.DataFrame]:
    """一次性把全市场前复权日线读进内存，按代码分组。"""
    con = connect()
    try:
        dates = [r[0] for r in con.execute(
            "SELECT DISTINCT trade_date FROM daily WHERE trade_date <= ? "
            "ORDER BY trade_date DESC LIMIT ?", (as_of, days))]
        start = min(dates)
        px = pd.read_sql_query(
            "SELECT ts_code, trade_date, open, high, low, close, vol, amount "
            "FROM daily WHERE trade_date >= ? AND trade_date <= ?",
            con, params=[start, as_of])
        adj = pd.read_sql_query(
            "SELECT ts_code, trade_date, adj_factor FROM adj_factor "
            "WHERE trade_date >= ? AND trade_date <= ?", con, params=[start, as_of])
    finally:
        con.close()

    df = px.merge(adj, on=["ts_code", "trade_date"], how="left")
    df["adj_factor"] = df.groupby("ts_code")["adj_factor"].ffill().bfill()
    base = df.groupby("ts_code")["adj_factor"].transform("last")
    factor = (df["adj_factor"] / base).fillna(1.0)
    for c in ("open", "high", "low", "close"):
        df[c] = df[c] * factor
    df["date"] = pd.to_datetime(df["trade_date"], format="%Y%m%d")
    return {k: g.sort_values("date").reset_index(drop=True)[
        ["date", "open", "high", "low", "close", "vol", "amount"]]
        for k, g in df.groupby("ts_code")}


def build_fundamental(as_of: str) -> pd.DataFrame:
    panel = S.build_panel(as_of)
    scored = S.red_flags(S.score(panel, S.PRESETS["all"]["weights"]))
    scored["fund_tier"] = scored.apply(S.tier, axis=1)
    return scored


def main(argv=None) -> int:
    ap = argparse.ArgumentParser(description="全市场基本面×技术面扫描")
    ap.add_argument("--date", default=None, help="交易日 YYYYMMDD，默认本地最新")
    ap.add_argument("--days", type=int, default=250, help="技术面 K 线根数")
    ap.add_argument("--top", type=int, default=50)
    ap.add_argument("--limit", type=int, default=0, help="只跑前 N 只（试跑用）")
    ap.add_argument("--out", default=OUT_DEFAULT)
    ap.add_argument("--json", action="store_true")
    args = ap.parse_args(argv)

    t0 = time.time()
    as_of = args.date or latest_trade_date()
    print(f"全市场扫描 ｜ 交易日 {as_of} ｜ 预加载行情…", flush=True)
    bars = load_qfq_bulk(as_of, days=max(args.days, 260))
    print(f"  行情 {len(bars)} 只，{time.time() - t0:.1f}s", flush=True)

    print("基本面打分…", flush=True)
    fund = build_fundamental(as_of)
    fund_map = fund.set_index("ts_code")
    print(f"  基本面 {len(fund)} 只，{time.time() - t0:.1f}s", flush=True)

    mk = T.market_temperature(as_of)
    print(f"市场温度 {mk['label']}（系数 {mk['position_coeff']}）", flush=True)

    codes = [c for c in fund["ts_code"].tolist() if c in bars]
    if args.limit:
        codes = codes[:args.limit]
    rows, errors = [], []
    for i, code in enumerate(codes, 1):
        try:
            r = T.analyze(code, days=args.days, as_of=as_of, market=mk, df=bars[code])
        except Exception as exc:
            errors.append({"code": code, "error": f"{type(exc).__name__}: {exc}"})
            continue
        t, p = r["timing"], r["price"]
        tr = r["trend"]["daily"]
        f = fund_map.loc[code]
        tech = float(t["score"])
        rows.append({
            "ts_code": code, "name": f["name"], "industry": f["industry"],
            "fund_score": float(f["score"]), "fund_tier": f["fund_tier"],
            "fund_flags": "; ".join(f["flags"]),
            "roe_ann": f["roe_ann"], "rev_cagr3": f["rev_cagr3"],
            "netprofit_yoy": f["netprofit_yoy"], "pe_ttm": f["pe_ttm"],
            "pb": f["pb"], "dv_ttm": f["dv_ttm"], "debt_to_assets": f["debt_to_assets"],
            "m_score": f.get("m_score"), "ocf_to_eps": f["ocf_to_eps"],
            "tech_score": tech, "tech_signal": t["signal"], "quadrant": t["quadrant"],
            "close": p["close"], "chg_pct": p["chg_pct"],
            "entry": t["entry"].get("price"), "stop": t["stop"],
            "position_pct": t["position_pct"],
            "ma20": tr["ma20"], "ma60": tr["ma60"],
            "pct_vs_ma20": tr["pct_vs_ma20"], "pct_vs_ma60": tr["pct_vs_ma60"],
        })
        if i % 500 == 0:
            print(f"  技术面 {i}/{len(codes)}，{time.time() - t0:.0f}s", flush=True)

    df = pd.DataFrame(rows)
    if df.empty:
        print("没有结果", file=sys.stderr)
        return 1
    df["combined"] = (0.6 * df["fund_score"].clip(0, 100)
                      + 0.4 * ((df["tech_score"].clip(-100, 100) + 100) / 2)).round(1)
    df = df.sort_values(["combined", "fund_score"], ascending=False).reset_index(drop=True)
    df["rank"] = np.arange(1, len(df) + 1)

    outdir = Path(args.out)
    outdir.mkdir(parents=True, exist_ok=True)
    tag = as_of
    cols = ["rank", "ts_code", "name", "industry", "combined", "fund_score", "fund_tier",
            "tech_score", "tech_signal", "quadrant", "close", "entry", "stop",
            "position_pct", "roe_ann", "rev_cagr3", "netprofit_yoy", "pe_ttm", "pb",
            "dv_ttm", "debt_to_assets", "ocf_to_eps", "m_score", "pct_vs_ma20",
            "pct_vs_ma60", "fund_flags"]
    df[cols].to_csv(outdir / f"market_scan_{tag}.csv", index=False, encoding="utf-8-sig")
    (outdir / f"market_scan_{tag}.json").write_text(json.dumps({
        "as_of": as_of, "days": args.days, "n": len(df),
        "market": {k: mk.get(k) for k in ("label", "position_coeff", "pts")},
        "signals": df["tech_signal"].value_counts().to_dict(),
        "tiers": df["fund_tier"].value_counts().to_dict(),
        "errors": errors,
        "rows": json.loads(df[cols].head(max(args.top, 200)).to_json(
            orient="records", force_ascii=False)),
    }, ensure_ascii=False, indent=2), encoding="utf-8")

    dual = df[(df["fund_tier"].isin(["A", "B"])) & (df["tech_signal"].isin(BUY_SIGNALS))]
    strong_fund = df[(df["fund_tier"].isin(["A", "B"])) & (~df["tech_signal"].isin(BUY_SIGNALS))]
    strong_tech = df[(~df["fund_tier"].isin(["A", "B"])) & (df["tech_signal"].isin(BUY_SIGNALS))]

    L = []
    L.append(f"# 全市场个股扫描 · {as_of}")
    L.append("")
    L.append(f"- 覆盖 **{len(df)}** 只（行情/财务匹配），技术面失败 {len(errors)} 只，"
             f"耗时 {time.time() - t0:.0f}s")
    L.append(f"- 市场温度 **{mk['label']}**（站上MA20 {mk['breadth'].get('pct_above_ma20', 0):.1%}，"
             f"20日涨跌中位数 {mk['breadth'].get('median_ret20', 0):+.2%}），仓位系数 {mk['position_coeff']}")
    L.append(f"- 综合分 = 0.6×基本面 + 0.4×技术面（技术面 -100~+100 映射到 0~100）")
    L.append("")
    L.append("## 分布")
    L.append("")
    L.append("| 技术信号 | 数量 | 基本面级 | 数量 |")
    L.append("|---|---|---|---|")
    sig = df["tech_signal"].value_counts()
    tier = df["fund_tier"].value_counts()
    for i in range(max(len(sig), len(tier))):
        a = f"{sig.index[i]} | {sig.iloc[i]}" if i < len(sig) else " | "
        b = f"{tier.index[i]} | {tier.iloc[i]}" if i < len(tier) else " | "
        L.append(f"| {a} | {b} |")
    L.append("")
    L.append(f"## 双优：基本面 A/B + 技术面买入（{len(dual)} 只）")
    L.append("")
    if len(dual):
        L.append("| # | 代码 | 名称 | 行业 | 综合 | 基本面 | 级 | 技术 | 信号 | 现价 | 入场 | 止损 | 仓位% | ROE | PE | 红旗 |")
        L.append("|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|")
        for _, r in dual.head(args.top).iterrows():
            L.append(f"| {r['rank']} | {r['ts_code']} | {r['name']} | {r['industry']} | "
                     f"{r['combined']:.1f} | {r['fund_score']:.1f} | {r['fund_tier']} | "
                     f"{r['tech_score']:+.1f} | {r['tech_signal']} | {r['close']:.2f} | "
                     f"{r['entry'] if pd.notna(r['entry']) else '-'} | {r['stop']:.2f} | "
                     f"{r['position_pct']:.1f} | {fm(r['roe_ann'], 1, '%')} | {fm(r['pe_ttm'])} | "
                     f"{r['fund_flags'] or '—'} |")
    else:
        L.append("今天没有同时满足的标的——市场宽度差时这是常态。")
    L.append("")
    L.append(f"## 基本面强、等买点（A/B 且非买入，{len(strong_fund)} 只，取前 {min(20, len(strong_fund))}）")
    L.append("")
    if len(strong_fund):
        L.append("| 代码 | 名称 | 行业 | 基本面 | 级 | 技术 | 信号 | 现价 | 距MA20 | 距MA60 | 红旗 |")
        L.append("|---|---|---|---|---|---|---|---|---|---|---|")
        for _, r in strong_fund.head(20).iterrows():
            L.append(f"| {r['ts_code']} | {r['name']} | {r['industry']} | {r['fund_score']:.1f} | "
                     f"{r['fund_tier']} | {r['tech_score']:+.1f} | {r['tech_signal']} | "
                     f"{r['close']:.2f} | {fm(r['pct_vs_ma20'], 1, '%')} | {fm(r['pct_vs_ma60'], 1, '%')} | "
                     f"{r['fund_flags'] or '—'} |")
    L.append("")
    L.append(f"## 技术强、基本面弱（买入信号但 C/D 级，{len(strong_tech)} 只，取前 {min(15, len(strong_tech))}）")
    L.append("")
    if len(strong_tech):
        L.append("| 代码 | 名称 | 行业 | 技术 | 信号 | 基本面 | 级 | PE | 红旗 |")
        L.append("|---|---|---|---|---|---|---|---|---|")
        for _, r in strong_tech.head(15).iterrows():
            L.append(f"| {r['ts_code']} | {r['name']} | {r['industry']} | {r['tech_score']:+.1f} | "
                     f"{r['tech_signal']} | {r['fund_score']:.1f} | {r['fund_tier']} | "
                     f"{fm(r['pe_ttm'])} | {r['fund_flags'] or '—'} |")
    L.append("")
    L.append(f"## 综合分前 {min(args.top, len(df))}")
    L.append("")
    L.append("| # | 代码 | 名称 | 行业 | 综合 | 基本面 | 技术 | 信号 | 现价 | 止损 | PE | ROE |")
    L.append("|---|---|---|---|---|---|---|---|---|---|---|---|")
    for _, r in df.head(args.top).iterrows():
        L.append(f"| {r['rank']} | {r['ts_code']} | {r['name']} | {r['industry']} | "
                 f"{r['combined']:.1f} | {r['fund_score']:.1f}/{r['fund_tier']} | "
                 f"{r['tech_score']:+.1f} | {r['tech_signal']} | {r['close']:.2f} | "
                 f"{r['stop']:.2f} | {fm(r['pe_ttm'])} | {fm(r['roe_ann'], 1, '%')} |")
    L.append("")
    L.append(f"> 全表 {len(df)} 行见 `market_scan_{tag}.csv`；技术面为收盘口径，"
             f"财务为 {fund['end_date'].max()} 报告期；不构成投资建议。")
    (outdir / f"market_scan_{tag}.md").write_text("\n".join(L), encoding="utf-8")

    print("\n".join(L[:40]))
    print(f"\n输出目录：{outdir}")
    if args.json:
        print(json.dumps({"n": len(df), "dual": len(dual), "as_of": as_of,
                          "top": json.loads(df[["rank", "ts_code", "name", "combined"]]
                                            .head(args.top).to_json(orient="records",
                                                                    force_ascii=False))},
                         ensure_ascii=False))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

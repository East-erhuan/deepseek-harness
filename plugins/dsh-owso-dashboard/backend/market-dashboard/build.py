# -*- coding: utf-8 -*-
"""
build.py — A股市场看板主入口
计算 0AMV(指南针活跃市值) + 五层指标 → 生成单页 HTML

用法:
    python build.py                 # 增量更新到今天
    python build.py --rebuild       # 全量重算 2019 起
    python build.py --date 20261113 # 生成指定日的历史快照
"""
import os, sys, json, math, re, sqlite3, argparse, time
import numpy as np
import pandas as pd

from short_term import short_block

BASE = os.path.dirname(os.path.abspath(__file__))
DB = os.path.join(BASE, "dashboard.db")
KLINE_DB = r"E:\Quant\db\local_kline.db"
BASIC_DB = r"E:\Quant\data\daily_basic.db"
LIMIT_DB = r"E:\Quant\data\stk_limit.db"
OUT = os.path.join(BASE, "out")
TPL = os.path.join(BASE, "template.html")

LAMBDA = 0.9235       # 活筹衰减系数（半衰期 ≈ 8.7 交易日）
START = "20190101"    # 落库历史起点
WARMUP_DAYS = 150     # 增量重算回看交易日数（λ^150 ≈ 7e-6，可忽略）

# 国家队重仓的核心宽基 ETF（15 只，2026-12-07 补科创板 4 只）
# 沪深300：华泰柏瑞/易方达/华夏/嘉实 · 上证50：华夏 · 中证500：南方
# 中证1000：南方/华夏/广发/富国 · 创业板：易方达
# 科创板：588000/588080/588060（科创50 成交额前三）+ 588220（科创100 龙头）
NT_ETF = ["510300.SH", "510310.SH", "510330.SH", "159919.SZ",
          "510050.SH", "510500.SH",
          "512100.SH", "159845.SZ", "560010.SH", "159629.SZ",
          "159915.SZ",
          "588000.SH", "588080.SH", "588060.SH", "588220.SH"]
ETF_NAME = {"510300.SH": "300华泰", "510310.SH": "300易方达",
            "510330.SH": "300华夏", "159919.SZ": "300嘉实",
            "510050.SH": "50华夏", "510500.SH": "500南方",
            "512100.SH": "1000南方", "159845.SZ": "1000华夏",
            "560010.SH": "1000广发", "159629.SZ": "1000富国",
            "159915.SZ": "创业板易方达",
            "588000.SH": "科创50华夏", "588080.SH": "科创50易方达",
            "588060.SH": "科创50广发", "588220.SH": "科创100鹏华"}

T0 = time.time()
def log(*a):
    print(f"[{time.time()-T0:6.1f}s]", *a, flush=True)


# ---------------------------------------------------------------- 数据装载
def ro(path):
    return sqlite3.connect(f"file:{path.replace(os.sep, '/')}?mode=ro", uri=True)


def load_panel(start, end):
    """合并 行情 + 流通股本 + 涨跌停价（含北交所；0AMV 计算时再剔）"""
    k = pd.read_sql(
        f"""SELECT ts_code, trade_date, close, high, amount, vol
            FROM daily WHERE trade_date BETWEEN '{start}' AND '{end}'""", ro(KLINE_DB))
    log(f"kline {len(k):,} 行")

    # 本地 K 线落后时，auto_update.py 会从 Tushare 补到 kline_fill（已按本地因子做前复权）
    try:
        ck = sqlite3.connect(DB)
        kf = pd.read_sql(
            f"""SELECT ts_code, trade_date, close, high, amount, vol
                FROM kline_fill WHERE trade_date BETWEEN '{start}' AND '{end}'""", ck)
        ck.close()
        if len(kf):
            k = pd.concat([k, kf], ignore_index=True)
            k = k.drop_duplicates(["ts_code", "trade_date"], keep="last")
            log(f"kline 补 {len(kf):,} 行 → 合并 {len(k):,} 行")
    except Exception as e:
        log(f"kline_fill 跳过: {e}")

    bmax = pd.read_sql("SELECT MAX(trade_date) m FROM daily_basic", ro(BASIC_DB)).m[0]
    b = pd.read_sql(
        f"""SELECT ts_code, trade_date, turnover_rate_f, pe_ttm, float_share, circ_mv
            FROM daily_basic WHERE trade_date BETWEEN '{start}' AND '{end}'""", ro(BASIC_DB))
    c = sqlite3.connect(DB)
    bf = pd.read_sql(
        f"""SELECT ts_code, trade_date, turnover_rate_f, pe_ttm, float_share, circ_mv
            FROM basic_fill WHERE trade_date BETWEEN '{start}' AND '{end}'""", c)
    c.close()
    if len(bf):
        b = pd.concat([b, bf], ignore_index=True)
    b = b.drop_duplicates(["ts_code", "trade_date"], keep="last")
    log(f"basic {len(b):,} 行 (含补 {len(bf):,})")

    lmax = pd.read_sql("SELECT MAX(trade_date) m FROM stk_limit", ro(LIMIT_DB)).m[0]
    lim = pd.read_sql(
        f"""SELECT ts_code, trade_date, up_limit, down_limit
            FROM stk_limit WHERE trade_date BETWEEN '{start}' AND '{end}'""", ro(LIMIT_DB))
    c = sqlite3.connect(DB)
    lf = pd.read_sql(
        f"""SELECT ts_code, trade_date, up_limit, down_limit
            FROM limit_fill WHERE trade_date BETWEEN '{start}' AND '{end}'""", c)
    c.close()
    if len(lf):
        lim = pd.concat([lim, lf], ignore_index=True)
    lim = lim.drop_duplicates(["ts_code", "trade_date"], keep="last")

    df = k.merge(b, on=["ts_code", "trade_date"], how="inner")
    df = df.merge(lim, on=["ts_code", "trade_date"], how="left")
    df = df.sort_values(["ts_code", "trade_date"]).reset_index(drop=True)
    df["is_bj"] = df["ts_code"].str.endswith(".BJ")
    log(f"面板 {len(df):,} 行, {df.ts_code.nunique():,} 只（含北交所 {int(df[df.is_bj].ts_code.nunique())} 只）")
    return df


# ---------------------------------------------------------------- 0AMV
def compute_amv(df):
    """f_i,t = q + λ(1-q) f_{i,t-1};  0AMV = Σ close × float_share × f"""
    df["float_sh"] = df["float_share"] * 1e4          # 万股 → 股
    df["q"] = np.where(df["float_sh"] > 0,
                       df["vol"] * 100.0 / df["float_sh"], 0.0)   # 手 → 股
    df.loc[(df["q"] < 0) | (df["q"] > 1.5), "q"] = 0.0

    q = df["q"].to_numpy(dtype=np.float64)
    codes = df["ts_code"].to_numpy()
    n = len(q)
    f = np.empty(n, dtype=np.float64)
    prev = None
    cur = 0.0
    lam = LAMBDA
    for i in range(n):
        ci = codes[i]
        qi = q[i]
        if ci != prev:
            cur = qi
            prev = ci
        else:
            cur = qi + lam * (1.0 - qi) * cur
        f[i] = cur
    df["f"] = f
    df["mv"] = df["close"] * df["float_sh"]
    df["live"] = df["mv"] * df["f"]
    return df


def amv_by_day(df):
    """0AMV 与流通市值按指南针口径：剔北交所、剔停牌。
    广度/涨跌家数则用全 A（含北交所），与同花顺对齐。"""
    allg = df.groupby("trade_date")
    ex = df[~df["is_bj"]]
    g = ex.groupby("trade_date")
    out = pd.DataFrame({
        "amv": g["live"].sum() / 1e8,          # 亿元
        "circ_mv": g["mv"].sum() / 1e8,
        "amount": g["amount"].sum() / 1e5,     # 千元 → 亿元（两市，不含北交所）
        "n_stock": allg["close"].size(),
    })
    out["hot_ratio"] = out["amv"] / out["circ_mv"]
    out = out.reset_index()
    return out


# ---------------------------------------------------------------- 广度
def breadth_by_day(df):
    df["ma20"] = df.groupby("ts_code")["close"].rolling(20).mean().reset_index(0, drop=True)
    df["hi60"] = df.groupby("ts_code")["close"].rolling(60).max().reset_index(0, drop=True)
    df["lo60"] = df.groupby("ts_code")["close"].rolling(60).min().reset_index(0, drop=True)
    df["pct"] = df.groupby("ts_code")["close"].pct_change()

    cal = {d: i for i, d in enumerate(sorted(df.trade_date.unique()))}
    prev = df.groupby("ts_code")["trade_date"].shift(1)
    df["gap"] = df["trade_date"].map(cal) - prev.map(cal)

    ok = df["pct"].notna() & (df["gap"] == 1)
    df["ret_ok"] = ok

    # 市值加权整体法 PE：Σ流通市值 / Σ(流通市值/PE)，只用 PE>0 且市值>0 的股票。
    # 与等权中位相比，不受「股票池扩容」与「微盘股高估值」干扰（见 diagnose_valuation_percentile.py）
    _mv = df["circ_mv"].where((df["pe_ttm"] > 0) & (df["circ_mv"] > 0))
    _earn = (_mv / df["pe_ttm"].where(_mv.notna()))
    _mv_t = _mv.groupby(df["trade_date"]).sum()
    _earn_t = _earn.groupby(df["trade_date"]).sum().replace(0, np.nan)
    PE_W = (_mv_t / _earn_t).to_dict()

    rows = []
    for d, g in df.groupby("trade_date", sort=True):
        v = g[g.ret_ok]
        p = v["pct"]
        above = g[(g.ma20.notna()) & (g.gap == 1)]
        allc = g[(g.gap == 1)]
        rows.append(dict(
            trade_date=d,
            n_stock=int(len(g)),
            up=int((p > 1e-6).sum()),
            down=int((p < -1e-6).sum()),
            flat=int(((p >= -1e-6) & (p <= 1e-6)).sum()),
            median_pct=float(p.median()) if len(p) else np.nan,
            eq_ret=float(p.mean()) if len(p) else np.nan,
            above20=float((above.close > above.ma20).mean()) if len(above) else np.nan,
            hi60=int((allc.close >= allc.hi60 - 1e-9).sum()),
            lo60=int((allc.close <= allc.lo60 + 1e-9).sum()),
            amount=float(g["amount"].sum() / 1e5),
            turnover_med=float(g["turnover_rate_f"].median()),
            pe_med=float(g.loc[(g.pe_ttm > 0) & (g.pe_ttm < 500), "pe_ttm"].median()),
            pe_w=float(PE_W.get(d, np.nan)),
        ))
    return pd.DataFrame(rows)


# ---------------------------------------------------------------- 涨停
def limit_by_day(df):
    df["lu"] = (df["close"] >= df["up_limit"] - 0.005) & df["up_limit"].notna()
    df["ld"] = (df["close"] <= df["down_limit"] + 0.005) & df["down_limit"].notna()
    df["touched"] = (df["high"] >= df["up_limit"] - 0.005) & df["up_limit"].notna()
    df["broken"] = df["touched"] & ~df["lu"]

    lu = df["lu"].astype(np.int8)
    # 连板要求「连续交易日」：停牌/缺行后再涨停必须重新从 1 板起算。
    # breadth_by_day 已在同一张面板上算好 gap（与上一行日期的交易日序号差）。
    cont = (df["gap"] == 1) & (lu == 1)
    blk = (~cont).astype(np.int32).groupby(df["ts_code"]).cumsum()
    df["streak"] = lu.groupby([df["ts_code"], blk]).cumsum()

    g = df.groupby("trade_date")
    out = pd.DataFrame({
        "limit_up": g["lu"].sum().astype(int),
        "limit_down": g["ld"].sum().astype(int),
        "broken": g["broken"].sum().astype(int),
        "touched_up": g["touched"].sum().astype(int),
        "max_streak": g["streak"].max().astype(int),
    }).reset_index()
    return out, df


# ---------------------------------------------------------------- 主计算
def compute(start_load, start_write, eq_anchor=None):
    df = load_panel(start_load, "20991231")
    df = compute_amv(df)
    amv = amv_by_day(df)
    br = breadth_by_day(df)
    lim, df = limit_by_day(df)

    amv["ma5"] = amv["amv"].rolling(5).mean()
    amv["ma13"] = amv["amv"].rolling(13).mean()
    amv = amv.merge(lim, on="trade_date", how="left")

    m = br.merge(amv[["trade_date", "amv", "circ_mv", "hot_ratio", "ma13",
                      "limit_up", "limit_down", "broken", "touched_up", "max_streak"]],
                 on="trade_date", how="left")
    m = m.sort_values("trade_date").reset_index(drop=True)
    m["eq_index"] = (1 + m["eq_ret"].fillna(0)).cumprod() * 1000
    # 增量模式只载入最近 WARMUP_DAYS 天，cumprod 会从窗口起点重新以 1000 起算，
    # 写回时与库里的历史序列接不上。用库中上一交易日的 eq_index 做锚点缩放，
    # 保证右轴「全 A 等权指数」跨增量批次连续。
    if eq_anchor:
        ad, av = eq_anchor
        hit = m.loc[m.trade_date == ad, "eq_index"]
        if len(hit) and float(hit.iloc[0]) > 0 and av and float(av) > 0:
            m["eq_index"] = m["eq_index"] * (float(av) / float(hit.iloc[0]))
    m["vol20"] = m["eq_ret"].rolling(20).std() * math.sqrt(250)

    # 指数与失真度
    c = sqlite3.connect(DB)
    idx = pd.read_sql("SELECT trade_date, ts_code, close, pct FROM idx "
                      f"WHERE trade_date>='{start_load}'", c)
    hs300 = idx[idx.ts_code == "000300.SH"][["trade_date", "close", "pct"]]
    hs300.columns = ["trade_date", "idx_close", "idx_pct"]
    m = m.merge(hs300, on="trade_date", how="left")
    # 失真度 = 指数涨幅 − 个股中位涨幅（pp）。>0 = 指数强于个股，即「指数美化」
    m["dist"] = m["idx_pct"] - m["median_pct"] * 100.0

    mg = pd.read_sql(f"SELECT trade_date, rzrqye FROM mg WHERE trade_date>='{start_load}'", c)
    mg["margin_yi"] = mg["rzrqye"] / 1e8
    m = m.merge(mg[["trade_date", "margin_yi"]], on="trade_date", how="left")
    c.close()

    m = m[m.trade_date >= start_write].reset_index(drop=True)
    cols = ["trade_date", "n_stock", "up", "down", "flat", "median_pct", "eq_ret",
            "eq_index", "above20", "hi60", "lo60", "amount", "turnover_med", "pe_med", "pe_w",
            "idx_close", "idx_pct", "dist", "vol20", "margin_yi", "limit_up",
            "limit_down", "broken", "touched_up", "max_streak"]
    m = m[cols].copy()
    for k in ("up", "down", "flat", "hi60", "lo60", "limit_up", "limit_down",
              "broken", "touched_up", "max_streak", "n_stock"):
        m[k] = m[k].fillna(0).astype(int)

    a = amv[amv.trade_date >= start_write].copy()
    return df, m, a


def persist(m, a):
    c = sqlite3.connect(DB)
    # mkt 是长期表：加列用幂等 ALTER，避免全量重建时 schema 与代码不一致
    try:
        c.execute("ALTER TABLE mkt ADD COLUMN pe_w REAL")
    except sqlite3.OperationalError:
        pass
    cols_m = ["trade_date", "n_stock", "up", "down", "flat", "median_pct", "eq_ret",
              "eq_index", "above20", "hi60", "lo60", "amount", "turnover_med", "pe_med", "pe_w",
              "idx_close", "idx_pct", "dist", "vol20", "margin_yi", "limit_up",
              "limit_down", "broken", "touched_up", "max_streak"]
    rows = [tuple(None if (isinstance(v, float) and math.isnan(v)) else v
                  for v in r) for r in m[cols_m].itertuples(index=False)]
    c.executemany(
        f"INSERT OR REPLACE INTO mkt({','.join(cols_m)}) VALUES({','.join(['?']*len(cols_m))})",
        rows)
    acols = ["trade_date", "amv", "circ_mv", "hot_ratio", "amount", "n_stock"]
    arows = [tuple(None if (isinstance(v, float) and math.isnan(v)) else v
                   for v in r) for r in a[acols].itertuples(index=False)]
    c.executemany(
        f"INSERT OR REPLACE INTO amv({','.join(acols)}) VALUES({','.join(['?']*len(acols))})",
        arows)
    c.commit()
    c.close()
    log(f"落库 mkt {len(rows)} 行, amv {len(arows)} 行")


WD = ["周一", "周二", "周三", "周四", "周五", "周六", "周日"]
POS = {"进攻": 0.70, "均衡": 0.50, "防守": 0.25, "撤退": 0.10}
COL = {"进攻": "#f0483e", "均衡": "#e6a23c", "防守": "#4a9eff", "撤退": "#1fae7a"}
POS_TXT = {"进攻": "6–8 成", "均衡": "4–6 成", "防守": "2–3 成", "撤退": "0–2 成"}


def pctl(series, v):
    s = np.sort(pd.Series(series).dropna().to_numpy())
    if not len(s) or v is None or np.isnan(v):
        return 0.5
    return float(np.searchsorted(s, v) / len(s))


def classify(fund, b):
    if fund and b >= 0.55:
        return "进攻"
    if fund and b >= 0.35:
        return "均衡"
    if fund:
        return "防守"
    if b >= 0.55:
        return "均衡"
    if b >= 0.35:
        return "防守"
    return "撤退"


def valuation_block(d):
    """股债性价比（ERP）+ 沪深300 PE 历史分位 + 国家队宽基 ETF 成交额"""
    c = sqlite3.connect(DB)
    pe = pd.read_sql("SELECT trade_date, pe, pe_ttm, pb FROM hs_pe ORDER BY trade_date", c)
    bd = pd.read_sql("SELECT trade_date, y10 FROM bond ORDER BY trade_date", c)
    et = pd.read_sql("SELECT ts_code, trade_date, close, amount FROM etf", c)
    # 只统计当前 NT_ETF 名单内的品种（名单删掉某只后，库里的历史行不应再计入合计）
    et = et[et.ts_code.isin(NT_ETF)]
    sh = pd.read_sql("SELECT ts_code, trade_date, fd_share FROM etf_share", c)
    c.close()
    out = {}

    # ---- 沪深300 PE 分位（全历史 2005 起）----
    pe = pe.dropna(subset=["pe_ttm"])
    pe = pe[pe.trade_date <= d]
    v = pe.pe_ttm.astype(float)
    cur = float(v.iloc[-1]) if len(v) else np.nan
    q = v.quantile([0.1, 0.5, 0.9]).tolist() if len(v) else [np.nan] * 3
    pp = pctl(v, cur)
    out["pe"] = {
        "d": pe.trade_date.tolist(),
        "v": [round(float(x), 2) for x in v.tolist()],
        "p10": round(float(q[0]), 2), "p50": round(float(q[1]), 2), "p90": round(float(q[2]), 2),
        "cur": round(cur, 2), "pct": round(pp, 4), "n": int(len(v)),
        "tag": f"当前 {cur:.2f} 倍 · {pp*100:.0f}% 分位 · 样本 {len(v)} 个交易日",
    }

    # ---- 股债性价比：沪深300 盈利收益率 − 10 年国债 ----
    g = pe[["trade_date", "pe_ttm"]].copy()
    g["eqy"] = 100.0 / g.pe_ttm.astype(float)
    bd["y10"] = bd.y10.astype(float)
    g = g.merge(bd, on="trade_date", how="left").sort_values("trade_date")
    g["y10"] = g["y10"].ffill()
    g = g.dropna(subset=["y10"])
    g = g[g.trade_date >= "20200101"]
    g["spread"] = g.eqy - g.y10
    cur_s = float(g.spread.iloc[-1]) if len(g) else np.nan
    sp = pctl(g.spread, cur_s)
    out["erp"] = {
        "d": g.trade_date.tolist(),
        "eqy": [round(float(x), 3) for x in g.eqy.tolist()],
        "y10": [round(float(x), 3) for x in g.y10.tolist()],
        "spread": [round(float(x), 3) for x in g.spread.tolist()],
        "cur": round(cur_s, 2), "pct": round(sp, 4),
        "avg": round(float(g.spread.rolling(60).mean().iloc[-1]), 2) if len(g) > 60 else np.nan,
        "tag": f"当前 {cur_s:.2f}pp · 近 {len(g)} 个交易日 {sp*100:.0f}% 分位",
    }

    # ---- 国家队宽基 ETF 成交额 ----
    if len(et):
        et["amount"] = et.amount.astype(float) / 1e5          # 千元 → 亿元
        piv = et.pivot_table(index="trade_date", columns="ts_code", values="amount", aggfunc="sum")
        piv = piv[piv.index <= d].sort_index()
        tot = piv.sum(axis=1)
        ma20 = tot.rolling(20).mean()
        ratio = tot / ma20
        win = piv.tail(400)
        keep = win.index
        series = []
        for code in NT_ETF:
            if code not in piv.columns:
                continue
            s = win[code].fillna(0)
            series.append({"code": code, "name": ETF_NAME.get(code, code),
                           "v": [round(float(x), 2) for x in s.tolist()]})
        r5 = float(tot.tail(5).mean())
        base60 = float(tot.tail(65).head(60).mean())
        hot = int((ratio.tail(60) > 1.8).sum())
        c300 = [c for c in ("510300.SH", "510310.SH", "510330.SH", "159919.SZ")
                if c in piv.columns]
        s300 = piv[c300].fillna(0).sum(axis=1) if c300 else tot * 0
        p300 = float(s300.iloc[-1] / tot.iloc[-1] * 100) if float(tot.iloc[-1]) else 0.0
        rel = r5 / base60 if base60 else None
        judge = ("明显放量，疑似托底" if (rel or 0) >= 1.5
                 else "温和放量" if (rel or 0) >= 1.15
                 else "缩量，无托底迹象" if (rel or 1) < 0.9
                 else "量能平稳")
        out["ntetf"] = {
            "d": list(keep),
            "series": series,
            "total": [round(float(x), 2) for x in tot.loc[keep].tolist()],
            "ma20": [None if pd.isna(x) else round(float(x), 2) for x in ma20.loc[keep].tolist()],
            "ratio": [None if pd.isna(x) else round(float(x), 2) for x in ratio.loc[keep].tolist()],
            "cur": round(float(tot.iloc[-1]), 1),
            "cur_r": round(float(ratio.iloc[-1]), 2) if pd.notna(ratio.iloc[-1]) else None,
            "r5": round(r5 / base60, 2) if base60 else None,
            "hot": hot, "p300": round(p300, 1), "judge": judge,
            "tag": f"今日合计 {tot.iloc[-1]:.0f} 亿 · 20 日均 {ma20.iloc[-1]:.0f} 亿 · "
                   f"近 60 日放量(>1.8x) {hot} 天",
            "note": (f"近 5 日合计成交额是前 60 日均值的 {r5/base60:.2f} 倍"
                     if base60 else "样本不足"),
        }
    else:
        out["ntetf"] = {"d": [], "series": [], "total": [], "ma20": [], "ratio": [],
                        "cur": 0, "cur_r": None, "r5": None, "hot": 0, "tag": "无数据"}

    # ---- 国家队宽基 ETF 规模与净申赎（份额变动 = 真实申购赎回）----
    if len(et) and len(sh):
        et = et.copy()
        sh = sh.copy()
        et["close"] = et.close.astype(float)
        sh["fd_share"] = sh.fd_share.astype(float)
        # 份额披露普遍晚一天（T+1），逐日 merge 会让全组合规模在某天只统计到几只基金，
        # 造成台阶式假跳空 → 先按交易日对齐、逐只前向填充，再合计（净值同样 ffill 补停牌日）
        days = sorted(x for x in et[et.ts_code.isin(NT_ETF)].trade_date.unique() if x <= d)
        codes = [x for x in NT_ETF if x in set(sh.ts_code) and x in set(et.ts_code)]
        if days and codes:
            pc = et[et.ts_code.isin(codes)].pivot_table(
                index="trade_date", columns="ts_code", values="close", aggfunc="last")
            ps = sh[sh.ts_code.isin(codes)].pivot_table(
                index="trade_date", columns="ts_code", values="fd_share", aggfunc="last")
            pc = pc.reindex(days).ffill()
            ps_raw = ps.reindex(days)
            ps = ps_raw.ffill()
            # 份额是 T+1 披露：当天还没公布的日子用前值填充算规模，
            # 但「净申赎」不能把填充出来的 0 当成真的没人申购 → 这些天置空
            known = ps_raw[codes].notna().any(axis=1)
            aum = (ps[codes] * pc[codes] / 1e4).sum(axis=1, min_count=1)      # 万份×元/1e4 = 亿元
            fl = (ps[codes].diff() * pc[codes] / 1e4).sum(axis=1, min_count=1).where(known)
        else:
            aum, fl = pd.Series(dtype=float), pd.Series(dtype=float)
        aum = aum.dropna()
        keep2 = aum.tail(300).index
        cur_aum = float(aum.iloc[-1]) if len(aum) else 0.0
        # 份额 T+1：最新一天 fl 常为 NaN。原来的 tail(20).sum() 会把缺失日当 0，少算最近一天。
        # 改为「最近 N 个已披露净申赎的交易日」，f5/f20 口径不受披露时点影响。
        valid = fl.dropna()
        f20 = float(valid.tail(20).sum()) if len(valid) else 0.0
        f5 = float(valid.tail(5).sum()) if len(valid) else 0.0
        ld = str(valid.index[-1]) if len(valid) else None
        lf = float(valid.iloc[-1]) if len(valid) else None
        # 申购放量：近 5 日净申赎合计 ÷（前 20 个有效交易日日均 |净申赎| × 5）。
        # 分母取绝对值，避免净申赎正负相抵时接近 0；阈值 1.8× / 1.2× 与成交额放量卡一致。
        # 同时看 5 日净申赎绝对额在全部有效历史中的分位（作为「历史高位/偏强」的辅助标签）。
        base20 = float(valid.iloc[-25:-5].abs().mean()) if len(valid) > 25 else np.nan
        vol5 = float(f5 / (5.0 * base20)) if pd.notna(base20) and base20 > 0 else None
        try:
            rr5 = valid.rolling(5).sum().dropna()
            pct5 = float((rr5 <= f5).mean()) * 100 if len(rr5) else None
        except Exception:
            pct5 = None
        if vol5 is None and pct5 is None:
            sig = "数据不足"
        elif f5 <= 0:
            sig = "净赎回，无申购放量"
        elif vol5 is not None and vol5 >= 1.8:
            sig = "明显放量申购（疑似护盘）"
        elif vol5 is not None and vol5 >= 1.2:
            sig = "申购偏强"
        elif pct5 is not None and pct5 >= 90:
            sig = "净申购历史高位（疑似护盘）"
        elif pct5 is not None and pct5 >= 75:
            sig = "净申购偏强"
        else:
            sig = "常规净申购（未放量）"
        chg20 = (cur_aum / float(aum.iloc[-21]) - 1) * 100 if len(aum) > 21 else np.nan
        judge2 = ("持续净申购（疑似托底）" if f20 > cur_aum * 0.05
                  else "净赎回（资金撤离）" if f20 < -cur_aum * 0.05 else "申赎基本平衡")
        out["ntaum"] = {
            "d": list(keep2),
            "aum": [round(float(x), 0) for x in aum.loc[keep2].tolist()],
            "flow": [None if pd.isna(x) else round(float(x), 1) for x in fl.reindex(keep2).tolist()],
            "cur": round(cur_aum, 0),
            "f20": round(f20, 0), "f5": round(f5, 0),
            "chg20": round(chg20, 1) if pd.notna(chg20) else None,
            "judge": judge2,
            "tag": f"今日规模 {cur_aum:,.0f} 亿 · 20 日 {f20:+,.0f} 亿 · 5 日 {f5:+,.0f} 亿",
            "ld": ld, "lf": round(lf, 1) if lf is not None else None,
            "base20": round(base20, 1) if pd.notna(base20) else None,
            "vol5": round(vol5, 2) if vol5 is not None else None,
            "pct5": round(pct5, 1) if pct5 is not None else None,
            "sig": sig,
        }
    else:
        out["ntaum"] = {"d": [], "aum": [], "flow": [], "cur": 0, "f20": 0, "f5": 0,
                        "chg20": None, "judge": "无数据", "tag": "无份额数据",
                        "ld": None, "lf": None, "base20": None, "vol5": None, "pct5": None,
                        "sig": "无数据"}
    return out


def review_block(upto=None, days=7):
    """近 N 个交易日短线复盘：板块轮动 / 资金流 / 涨停分布"""
    try:
        c = sqlite3.connect(DB)
        # 先在 SQL 里按 upto 截断再取最近 N 天；否则历史日期的窗口会被最新 N 天占满而变空。
        if upto:
            dts = [r[0] for r in c.execute(
                "SELECT DISTINCT trade_date FROM sw WHERE trade_date<=? "
                "ORDER BY trade_date DESC LIMIT ?", (upto, days))]
        else:
            dts = [r[0] for r in c.execute(
                "SELECT DISTINCT trade_date FROM sw ORDER BY trade_date DESC LIMIT ?", (days,))]
        dts = sorted(dts)
        if not dts:
            c.close()
            return None
        d0 = dts[0]
        code2name = dict(c.execute("SELECT DISTINCT l1_code, l1_name FROM sw").fetchall())
        member = dict(c.execute("SELECT ts_code, l1_name FROM sw_member").fetchall())
        pct, flow, zt, ztrows = {}, {}, {}, {}
        for td, name, p in c.execute(
                "SELECT trade_date, l1_name, pct FROM sw WHERE trade_date>=?", (d0,)):
            if td in dts:
                pct.setdefault(name, {})[td] = p
        for td, code, net in c.execute(
                "SELECT trade_date, l1_code, net_yi FROM ind_flow WHERE trade_date>=?", (d0,)):
            if td not in dts:
                continue
            nm = code2name.get(code)
            if nm:
                flow.setdefault(nm, {})[td] = net
        for td, ts, ind, nm, times, ft, upstat in c.execute(
                "SELECT trade_date, ts_code, industry, name, times, first_time, up_stat "
                "FROM limit_d WHERE trade_date>=? ORDER BY trade_date", (d0,)):
            if td not in dts:
                continue
            l1 = member.get(ts) or ind or "其他"
            zt.setdefault(l1, {})[td] = zt.get(l1, {}).get(td, 0) + 1
            ztrows.setdefault(td, []).append(
                {"n": nm, "i": l1, "t": int(times or 1), "f": ft or "", "u": upstat or ""})
        mrow = {}
        for td, lu, ld, brk, ms, amt in c.execute(
                "SELECT trade_date, limit_up, limit_down, broken, max_streak, amount "
                "FROM mkt WHERE trade_date>=?", (d0,)):
            if td in dts:
                mrow[td] = (lu, ld, brk, ms, amt)
        # 「昨日涨停今日表现」的昨日必须是上一个真实交易日，不能是 limit_d 里上一个有记录的日子。
        all_d = [r[0] for r in c.execute(
            "SELECT trade_date FROM mkt WHERE trade_date<=? ORDER BY trade_date", (dts[-1],))]
        # ---- 情绪周期：昨日涨停今日表现 / 晋级率 / 一字板 / 早板 / 涨停成交额占比 ----
        ztcodes, ztamt = {}, {}
        for td, ts, times, amt in c.execute(
                "SELECT trade_date, ts_code, times, amount FROM limit_d WHERE trade_date<=? ORDER BY trade_date", (dts[-1],)):
            ztcodes.setdefault(td, {})[ts] = int(times or 1)
            ztamt[td] = ztamt.get(td, 0.0) + float(amt or 0)
        pct_by = {}
        for td, ts, p in c.execute(
                "SELECT trade_date, ts_code, pct_change FROM mfdc WHERE trade_date<=?", (dts[-1],)):
            if p is not None:
                pct_by.setdefault(td, {})[ts] = float(p)
        kst = {}
        themes = {}
        for td, th, lt, tag in c.execute(
                "SELECT trade_date, theme, lu_time, tag FROM kpl "
                "WHERE trade_date>=? AND trade_date<=?", (d0, dts[-1])):
            if tag != "涨停":
                continue
            s = kst.setdefault(td, {"n": 0, "yi": 0, "early": 0, "late": 0})
            s["n"] += 1
            if lt and lt[:8] <= "09:30:30":
                s["yi"] += 1
            if lt and lt[:5] <= "10:00":
                s["early"] += 1
            if lt and lt[:5] >= "14:30":
                s["late"] += 1
            for x in re.split(r"[、，,+\s]+", th or ""):
                x = x.strip()
                if x:
                    themes.setdefault(x, {})[td] = themes.get(x, {}).get(td, 0) + 1
        c.close()

        inds = []
        for name in (set(pct) | set(flow) | set(zt)):
            p = [None if pct.get(name, {}).get(td) is None
                 else round(float(pct[name][td]), 2) for td in dts]
            f = [None if flow.get(name, {}).get(td) is None
                 else round(float(flow[name][td]), 1) for td in dts]
            z = [int(zt.get(name, {}).get(td, 0)) for td in dts]
            prod, has = 1.0, False
            for x in p:
                if x is not None:
                    prod *= (1 + x / 100)
                    has = True
            cum = round((prod - 1) * 100, 2) if has else None
            inds.append({"n": name, "p": p, "f": f, "z": z, "cum": cum,
                         "fs": round(sum(x for x in f if x is not None), 1),
                         "zs": int(sum(z))})
        inds.sort(key=lambda x: (x["cum"] is None, -(x["cum"] or 0)))

        days_out = []
        emo_out = []
        for td in dts:
            tops = sorted([(n, pct[n][td]) for n in pct
                           if pct[n].get(td) is not None], key=lambda x: -x[1])[:3]
            fl = sorted([(n, flow[n][td]) for n in flow if flow[n].get(td) is not None],
                        key=lambda x: -x[1])[:3]
            leads = sorted(ztrows.get(td, []),
                           key=lambda x: (-x["t"], x["f"]))[:5]
            lu, ld, brk, ms, mamt = mrow.get(td, (None, None, None, None, None))
            zc = len(ztrows.get(td, []))
            days_out.append({
                "d": td, "zt": None if lu is None else int(lu), "ztn": zc,
                "dt": None if ld is None else int(ld),
                "brk": None if brk is None else int(brk),
                "ms": None if ms is None else int(ms),
                "lb2": sum(1 for x in ztrows.get(td, []) if x["t"] >= 2),
                "top": [{"n": n, "p": round(float(v), 2)} for n, v in tops],
                "flow": [{"n": n, "v": round(float(v), 1)} for n, v in fl],
                "lead": leads,
            })

            # ---- 情绪周期（与前一个交易日比较） ----
            i = all_d.index(td) if td in all_d else -1
            prev = all_d[i - 1] if i > 0 else None
            yp, y1, y2 = [], [], []
            p1 = pl = yz = yl = None
            if prev:
                prev_map = ztcodes.get(prev, {})
                cur_set = set(ztcodes.get(td, {}))
                cur_pct = pct_by.get(td, {})
                for ts, t in prev_map.items():
                    pv = cur_pct.get(ts)
                    if pv is not None:
                        yp.append(pv)
                        (y2 if t >= 2 else y1).append(pv)
                base1 = [ts for ts, t in prev_map.items() if t == 1]
                base2 = [ts for ts, t in prev_map.items() if t >= 2]
                if base1:
                    p1 = round(100.0 * sum(1 for ts in base1 if ts in cur_set) / len(base1), 1)
                if base2:
                    pl = round(100.0 * sum(1 for ts in base2 if ts in cur_set) / len(base2), 1)
                if yp:
                    yz = round(sum(yp) / len(yp), 2)
                if y2:
                    yl = round(sum(y2) / len(y2), 2)
            ks = kst.get(td, {"n": 0, "yi": 0, "early": 0, "late": 0})
            seal = (round(100.0 * lu / (lu + brk), 1)
                    if lu is not None and brk is not None and (lu + brk) > 0 else None)
            zta = None
            if mamt and ztamt.get(td):
                zta = round(100.0 * ztamt[td] / 1e8 / float(mamt), 1)
            emo_out.append({
                "d": td, "zt": None if lu is None else int(lu),
                "dt": None if ld is None else int(ld),
                "brk": None if brk is None else int(brk), "seal": seal,
                "p1": p1, "pl": pl, "yz": yz, "yl": yl,
                "yi": ks["yi"] if ks["n"] else None,
                "early": (round(100.0 * ks["early"] / ks["n"], 0) if ks["n"] else None),
                "late": (round(100.0 * ks["late"] / ks["n"], 0) if ks["n"] else None),
                "zta": zta,
            })

        th_out = []
        for name, dd in themes.items():
            z = [int(dd.get(td, 0)) for td in dts]
            tot = sum(z)
            if tot <= 0:
                continue
            th_out.append({"n": name, "z": z, "tot": tot, "td": z[-1]})
        th_out.sort(key=lambda x: (-x["tot"]))

        # ---- 个股资金榜（今日主力净流入） ----
        mfin, mfout = [], []
        try:
            cm = sqlite3.connect(DB)
            last = dts[-1]
            rows = cm.execute(
                "SELECT name, net_amount, net_amount_rate, pct_change FROM mfdc "
                "WHERE trade_date=? AND net_amount IS NOT NULL ORDER BY net_amount DESC",
                (last,)).fetchall()
            cm.close()
            if rows:
                def mrow_(r):
                    return {"n": r[0], "v": round(float(r[1]) / 1e4, 2),
                            "r": None if r[2] is None else round(float(r[2]), 1),
                            "p": None if r[3] is None else round(float(r[3]), 2)}
                mfin = [mrow_(r) for r in rows[:8]]
                mfout = [mrow_(r) for r in reversed(rows[-8:])]
        except Exception:
            pass

        return {"d": dts, "ind": inds, "days": days_out, "emo": emo_out,
                "theme": th_out[:14], "mf": {"d": dts[-1], "in": mfin, "out": mfout}}
    except Exception as e:
        log(f"短线复盘跳过：{e}")
        return None


def build_payload(df, upto=None):
    c = sqlite3.connect(DB)
    m = pd.read_sql("SELECT * FROM mkt ORDER BY trade_date", c)
    a = pd.read_sql("SELECT * FROM amv ORDER BY trade_date", c)
    mem = pd.read_sql("SELECT ts_code, l1_name, name FROM sw_member", c)
    idx = pd.read_sql("SELECT * FROM idx ORDER BY trade_date", c)
    c.close()

    if upto:
        m = m[m.trade_date <= upto]
        a = a[a.trade_date <= upto]
        idx = idx[idx.trade_date <= upto]
    m = m.reset_index(drop=True)
    a = a.reset_index(drop=True)
    m["amv"] = a["amv"].values
    m["ma13"] = a["amv"].rolling(13).mean().values
    m["hot_ratio"] = a["hot_ratio"].values

    # 官方读数校准：k 只缩放绝对水平，不改变涨跌幅与信号
    k = 1.0
    try:
        ck = sqlite3.connect(DB)
        row = ck.execute("SELECT v FROM meta WHERE k='amv_k'").fetchone()
        ck.close()
        if row:
            k = float(row[0])
    except Exception:
        pass
    if abs(k - 1.0) > 1e-9:
        m["amv"] = m.amv * k
        m["ma13"] = m.ma13 * k
        m["hot_ratio"] = m.hot_ratio * k

    d = m.trade_date.iloc[-1]
    today = m.iloc[-1]
    prev = m.iloc[-2] if len(m) > 1 else today
    fund = bool(today.amv > today.ma13) if pd.notna(today.ma13) else False
    # 广度轴：站上 MA20 的比例（0–1）。不要再用短名 b，后面梯队循环会用 b 当连板数。
    br = float(today.above20) if pd.notna(today.above20) else 0.5
    st = classify(fund, br)

    amv_pct = (today.amv / prev.amv - 1) * 100 if prev.amv else np.nan
    gap_ma = (today.amv / today.ma13 - 1) * 100 if today.ma13 else np.nan
    # 连续在 MA13 上方/下方天数
    above = (m.amv > m.ma13)
    run = 0
    for v in above.iloc[::-1]:
        if v == fund:
            run += 1
        else:
            break
    # ---------------- 宽基指数读数（上证/深证/创业板/科创50/上证50）----------------
    idx_cards = []
    for nm, code in (("上证指数", "000001.SH"), ("深证成指", "399001.SZ"),
                     ("创业板指", "399006.SZ"), ("科创综指", "000680.SH"),
                     ("科创50", "000688.SH"), ("上证50", "000016.SH")):
        s = idx[(idx.ts_code == code) & (idx.trade_date <= d)].sort_values("trade_date")
        if not len(s):
            continue
        cl = float(s.close.iloc[-1])
        pc = float(s.pct.iloc[-1]) if pd.notna(s.pct.iloc[-1]) else 0.0
        r20 = (cl / float(s.close.iloc[-21]) - 1) * 100 if len(s) > 21 else np.nan
        r60 = (cl / float(s.close.iloc[-61]) - 1) * 100 if len(s) > 61 else np.nan
        idx_cards.append({
            "name": nm, "code": code, "close": cl, "pct": pc,
            "r20": None if pd.isna(r20) else float(r20),
            "r60": None if pd.isna(r60) else float(r60),
            "lv": {"创业板指": "创业板", "科创50": "科创板", "科创综指": "科创板",
                   "深证成指": "深市"}.get(nm, "沪市"),
        })

    # ---------------- 上证指数日 K（首屏）----------------
    kl = {"d": [], "o": [], "h": [], "l": [], "c": [], "amt": [], "ma20": []}
    try:
        ck = sqlite3.connect(DB)
        kdf = pd.read_sql("SELECT * FROM idx_ohlc WHERE trade_date<=? ORDER BY trade_date",
                          ck, params=(d,))
        ck.close()
        # 与 0AMV 主图完全同区间：主图取最后 760 个交易日，K 线取同一段
        d0 = str(m.trade_date.iloc[-min(760, len(m))])
        kdf = kdf[kdf.trade_date >= d0].reset_index(drop=True)
        if len(kdf):
            ma20 = kdf.close.rolling(20).mean()
            kl = {
                "d": kdf.trade_date.tolist(),
                "o": [round(float(x), 2) for x in kdf.open],
                "h": [round(float(x), 2) for x in kdf.high],
                "l": [round(float(x), 2) for x in kdf.low],
                "c": [round(float(x), 2) for x in kdf.close],
                "amt": [round(float(x) / 1e5, 0) for x in kdf.amount],
                "ma20": [None if pd.isna(x) else round(float(x), 2) for x in ma20],
                "hi": round(float(kdf.high.max()), 2),
                "lo": round(float(kdf.low.min()), 2),
            }
    except Exception as e:
        print("  kline:", e)

    # 大小盘对比：上证50 / 中证1000
    big = idx[(idx.ts_code == "000016.SH") & (idx.trade_date <= d)].sort_values("trade_date")
    small = idx[(idx.ts_code == "000852.SH") & (idx.trade_date <= d)].sort_values("trade_date")
    size = {"ok": False}
    jj = big[["trade_date", "close"]].merge(small[["trade_date", "close"]],
                                            on="trade_date", suffixes=("_b", "_s"))
    if len(jj) > 61:
        jj = jj.reset_index(drop=True)
        jj["ratio"] = jj.close_b / jj.close_s
        rb20 = (jj.close_b.iloc[-1] / jj.close_b.iloc[-21] - 1) * 100
        rs20 = (jj.close_s.iloc[-1] / jj.close_s.iloc[-21] - 1) * 100
        rb60 = (jj.close_b.iloc[-1] / jj.close_b.iloc[-61] - 1) * 100
        rs60 = (jj.close_s.iloc[-1] / jj.close_s.iloc[-61] - 1) * 100
        size = {"ok": True, "ratio": float(jj.ratio.iloc[-1]),
                "big20": float(rb20), "small20": float(rs20),
                "big60": float(rb60), "small60": float(rs60),
                "d20": float(rb20 - rs20), "d60": float(rb60 - rs60),
                "d": jj.trade_date.tolist()[-250:],
                "v": [round(float(x), 4) for x in jj.ratio.tolist()[-250:]]}

    # ---------------- 结论 ----------------
    read = []
    c1 = "#f0483e" if fund else "#4a9eff"
    read.append(f'<span style="color:{c1}">活筹市值 <b>{today.amv/10000:.2f} 万亿</b>，'
                f'在 MA13 {"上方" if fund else "下方"} <b>{abs(gap_ma):.1f}%</b>，'
                f'已连续 <b>{run}</b> 日{"站在均线上" if fund else "压在均线下"}</span>')
    bcls = "#f0483e" if br >= 0.55 else ("#e6a23c" if br >= 0.35 else "#1fae7a")
    read.append(f'<span>站上 MA20 <b style="color:{bcls}">{today.above20*100:.1f}%</b>'
                f'（前值 {prev.above20*100:.1f}%），'
                f'60 日新高/新低 <b>{today.hi60}</b>/<b>{today.lo60}</b></span>')
    dist_txt = "指数明显美化" if today.dist > 0.5 else ("指数明显失真走弱" if today.dist < -0.5 else "基本吻合")
    read.append(f'<span>指数失真度 <b>{today.dist:+.2f}pp</b> — '
                f'中位股 <b class="{cls_name(today.median_pct)}">{today.median_pct*100:+.2f}%</b> '
                f'vs 沪深300 <b>{today.idx_pct:+.2f}%</b>，{dist_txt}</span>')
    read.append(f'<span>成交额 <b>{today.amount/10000:.2f} 万亿</b>，'
                f'涨停 <b>{today.limit_up}</b> / 跌停 <b>{today.limit_down}</b>，'
                f'炸板率 <b>{(today.broken/today.touched_up*100 if today.touched_up else 0):.0f}%</b></span>')

    # ---------------- 行业 ----------------
    l1names = None
    industry = []
    if len(df):
        dd = df[df.trade_date == d].copy()
        hist = df[df.trade_date <= d]
        hist = hist[hist.trade_date.isin(sorted(hist.trade_date.unique())[-25:])]
        p20 = hist.groupby("ts_code")["close"].apply(
            lambda s: s.iloc[-1] / s.iloc[0] - 1 if len(s) >= 21 else np.nan).rename("r20")
        dd = dd.merge(mem, on="ts_code", how="left").merge(p20, on="ts_code", how="left")
        dd = dd[dd.l1_name.notna()]
        dd["lu"] = (dd["close"] >= dd["up_limit"] - 0.005) & dd["up_limit"].notna()
        tot_amt = dd["amount"].sum()
        g = dd.groupby("l1_name")
        industry = pd.DataFrame({
            "name": g.size().index,
            "r1": g["pct"].median().values * 100,
            "r20": g["r20"].median().values * 100,
            "share": (g["amount"].sum() / tot_amt).values,
            "lu": g["lu"].sum().values.astype(int),
            "n": g.size().values,
        }).sort_values("r20", ascending=False)
        industry = industry.round(3).to_dict("records")
        industry = [{"name": x["name"], "r1": float(x["r1"]), "r20": float(x["r20"]),
                     "share": float(x["share"]), "lu": int(x["lu"]), "n": int(x["n"])}
                    for x in industry]

    # ---------------- 涨停梯队 ----------------
    ladder = []
    if len(df):
        dd = df[df.trade_date == d].copy()
        dd = dd.merge(mem[["ts_code", "name"]].rename(columns={"name": "nm"}),
                      on="ts_code", how="left")
        ok = dd["up_limit"].notna() & (dd["close"] >= dd["up_limit"] - 0.005)
        lu = dd[ok].copy()
        lu["nm"] = lu["nm"].fillna(lu["ts_code"])
        for s, g in lu.groupby("streak"):
            s = int(s)
            if s < 1:
                continue
            ladder.append({"s": s, "n": int(len(g)),
                           "names": g.nm.head(6).tolist()})
        ladder = sorted(ladder, key=lambda x: x["s"])

    # ---------------- 涨停梯队 v2：全部涨停按 连板 × 细分行业 归类 ----------------
    lim = {"d": d, "up": 0, "down": int(today.limit_down), "broken": 0,
           "maxb": 0, "seal": None, "ladder": [], "sectors": []}
    try:
        cx = sqlite3.connect(DB)
        du = pd.read_sql("SELECT ts_code,name,industry,close,pct,amount,times,up_stat,"
                         "first_time,open_times FROM limit_d WHERE trade_date=?",
                         cx, params=[d])
        kp = pd.read_sql("SELECT ts_code,tag,theme,status,lu_time,limit_order "
                         "FROM kpl WHERE trade_date=?", cx, params=[d])
        cx.close()
    except Exception as e:
        du, kp = pd.DataFrame(), pd.DataFrame()
        log(f"涨停梯队 v2 读取失败：{e}")

    def _hhmm(x):
        s = str(x if x is not None else "").strip()
        if not s.isdigit():
            return None
        s = s.zfill(6)[:6]
        return int(s[:2]) * 60 + int(s[2:4])

    if len(du):
        du = du.copy()
        du["times"] = du.times.fillna(0).astype(int)
        du["open_times"] = du.open_times.fillna(0).astype(int)
        du["ind"] = du.industry.fillna("其他").astype(str).str.strip()
        try:
            du = du.merge(mem[["ts_code", "l1_name"]], on="ts_code", how="left")
            du["sec"] = du.l1_name.fillna(du.ind).astype(str).str.strip()
        except Exception:
            du["sec"] = du.ind
        du["fm"] = du.first_time.map(_hhmm)
        du["amt_yi"] = du.amount.fillna(0).astype(float) / 1e8
        lim["up"] = int(len(du))
        lim["maxb"] = int(du.times.max())

        lad = []
        for tb, g in du.groupby("times"):
            gg = g.sort_values(["open_times", "fm"])
            lad.append({"b": int(tb), "n": int(len(g)),
                        "names": gg["name"].head(10).tolist()})
        lim["ladder"] = sorted(lad, key=lambda x: -x["b"])

        sec = []
        for nm, g in du.groupby("sec"):
            n = int(len(g))
            maxb = int(g.times.max())
            nb2 = int((g.times >= 2).sum())
            fmv = g.fm.dropna()
            first = int(fmv.min()) if len(fmv) else None
            ot = float(g.open_times.mean())
            score = maxb * 10 + nb2 * 4 + n * 3 - ot * 2
            gs = g.sort_values(["times", "open_times", "fm"], ascending=[False, True, True])
            stocks = []
            for _, r in gs.head(12).iterrows():
                fm = r["fm"]
                stocks.append({
                    "n": r["name"], "b": int(r["times"]),
                    "i": str(r["ind"]),
                    "s": "" if pd.isna(r["up_stat"]) else str(r["up_stat"]),
                    "t": None if pd.isna(fm) else int(fm),
                    "o": int(r["open_times"]),
                    "a": round(float(r["amt_yi"]), 1),
                    "c": None if pd.isna(r["pct"]) else round(float(r["pct"]), 2),
                })
            sec.append({"name": nm, "n": n, "maxb": maxb, "nb2": nb2,
                        "score": round(float(score), 1), "first": first,
                        "ot": round(ot, 1), "stocks": stocks})
        sec.sort(key=lambda x: (-x["score"], x["first"] if x["first"] is not None else 9999))
        lim["sectors"] = sec

    if len(kp):
        lim["broken"] = int((kp.tag == "炸板").sum())
        u = int((kp.tag == "涨停").sum())
        tot_lz = u + lim["broken"]
        lim["seal"] = round(u / tot_lz, 3) if tot_lz else None

    # ---------------- 风格 ----------------
    quad = []
    if len(idx):
        codes = {"399372.SZ": "大盘成长", "399373.SZ": "大盘价值",
                 "399376.SZ": "小盘成长", "399377.SZ": "小盘价值"}
        for code, nm in codes.items():
            s = idx[idx.ts_code == code].sort_values("trade_date").close
            if len(s) < 61:
                continue
            r20 = (s.iloc[-1] / s.iloc[-21] - 1) * 100
            r60 = (s.iloc[-1] / s.iloc[-61] - 1) * 100
            quad.append({"name": nm, "x": round(r20, 2), "y": round(r60, 2), "r20": round(r20, 2)})

    # ---------------- 涨跌分布 ----------------
    labels = ["≤-9", "-9~-7", "-7~-5", "-5~-3", "-3~-1", "-1~0",
              "0~1", "1~3", "3~5", "5~7", "7~9", "≥9"]
    vals = [0] * 12
    if len(df):
        # 与涨跌家数/广度同口径：只要当日有连续交易（ret_ok），停牌/无数据的旧 pct 不计入分布。
        dd = df[(df.trade_date == d) & df.ret_ok]
        # 两端要覆盖 20cm 创业板/科创板、30cm 北交所和新股首日，不能停在 ±11%。
        edges = [-np.inf, -9, -7, -5, -3, -1, 0, 1, 3, 5, 7, 9, np.inf]
        cnt, _ = np.histogram(dd.pct.to_numpy() * 100, bins=edges)
        vals = cnt.tolist()
    greens = ["#0e6e50", "#128a63", "#16a374", "#1fae7a", "#2bbd88", "#37c98f"]
    colors = greens + ["#ff6b60", "#f0483e", "#e03a30", "#c92f26", "#b02520", "#96201c"]

    # ---------------- 风险 ----------------
    risk = []
    # 主口径：市值加权整体法 PE。等权中位 PE 有三个结构性毛病——
    # ①股票池从 2019 年的 3374 只扩到 5570 只，永久抬高中位（固定样本低 4 个点）；
    # ②微盘高 PE 被等权放大（中位/整体法当前 2.05 倍）；
    # ③点值分位在下跌趋势里天然偏低（点值 21.7% vs 60 日均值 71.8%，差 50 个百分点）。
    pw_today = float(getattr(today, "pe_w", np.nan))
    if pd.notna(pw_today) and getattr(m, "pe_w", None) is not None and m.pe_w.notna().any():
        pw_p = pctl(m.pe_w, pw_today)
        risk.append({"t": "全 A 估值分位（市值加权 PE-TTM）",
                     "v": f"{pw_today:.1f} 倍", "p": pw_p,
                     "s": f"处于近 {len(m)} 个交易日 {pw_p*100:.0f}% 分位",
                     "q": "高估" if pw_p > 0.8 else ("低估" if pw_p < 0.2 else "中性"),
                     "color": "#f0483e" if pw_p > 0.8 else ("#1fae7a" if pw_p < 0.2 else "#e6a23c")})
    else:
        pw_p = pctl(m.pe_med, today.pe_med)
        risk.append({"t": "全 A 估值分位（中位 PE-TTM，无加权数据时回退）",
                     "v": f"{today.pe_med:.1f} 倍", "p": pw_p,
                     "s": f"处于近 {len(m)} 个交易日 {pw_p*100:.0f}% 分位",
                     "q": "高估" if pw_p > 0.8 else ("低估" if pw_p < 0.2 else "中性"),
                     "color": "#f0483e" if pw_p > 0.8 else ("#1fae7a" if pw_p < 0.2 else "#e6a23c")})

    # 并列口径：沪深300 PE-TTM（2005 年至今，含 2007 与 2015 两轮极端）
    try:
        c_pe = sqlite3.connect(DB)
        hpe = pd.read_sql("SELECT trade_date, pe_ttm FROM hs_pe ORDER BY trade_date", c_pe)
        c_pe.close()
        hpe = hpe.dropna(subset=["pe_ttm"])
        if upto:
            hpe = hpe[hpe.trade_date <= upto]
        hv = hpe.pe_ttm.astype(float)
        hcur = float(hv.iloc[-1])
        hp = pctl(hv, hcur)
        risk.append({"t": "沪深300 估值分位（PE-TTM）",
                     "v": f"{hcur:.2f} 倍", "p": hp,
                     "s": f"2005 年起 {hp*100:.0f}% 分位 · {len(hv)} 个交易日",
                     "q": "高估" if hp > 0.8 else ("低估" if hp < 0.2 else "中性"),
                     "color": "#f0483e" if hp > 0.8 else ("#1fae7a" if hp < 0.2 else "#e6a23c")})
    except Exception as exc:  # 缺 hs_pe 也不要把整页搞垮
        log(f"沪深300 估值分位跳过: {exc}")

    # 参考口径：全 A 中位 PE（等权），只展示分位、不参与高估/低估判定
    pe_p = pctl(m.pe_med, today.pe_med)
    risk.append({"t": "全 A 中位 PE-TTM（参考，不参与判定）",
                 "v": f"{today.pe_med:.1f} 倍", "p": pe_p,
                 "s": f"等权中位 · {pe_p*100:.0f}% 分位 · 覆盖 {int(today.n_stock)} 只",
                 "q": "仅参考", "color": "#6b7280"})

    # 两融 T+1 披露：直接读 mg 表最新值。mkt.margin_yi 只在当日重建时回写，
    # 历史行可能留空（如某日份额补齐了但当天没再重建），不能作为唯一口径。
    try:
        cmg = sqlite3.connect(DB)
        mg_all = pd.read_sql("SELECT trade_date, rzrqye FROM mg ORDER BY trade_date", cmg)
        cmg.close()
        if upto:
            mg_all = mg_all[mg_all.trade_date <= upto]
        mg_all = mg_all.dropna(subset=["rzrqye"])
        mgf = (mg_all.rzrqye / 1e8).reset_index(drop=True)
        mg_ok = len(mgf) > 0
        mg_last_date = str(mg_all.trade_date.iloc[-1]) if mg_ok else None
    except Exception as exc:
        log(f"两融读数跳过: {exc}")
        mgf, mg_ok, mg_last_date = pd.Series(dtype=float), False, None
    if mg_ok and len(mgf) > 21:
        mgv = float(mgf.iloc[-1])
        mp = pctl(mgf, mgv)
        base_m = mgf.iloc[-21]
        mchg = (mgv / base_m - 1) * 100 if pd.notna(base_m) and base_m else np.nan
        risk.append({"t": "两融余额", "v": f"{mgv/10000:.2f} 万亿", "p": mp,
                     "s": f"{mp*100:.0f}% 分位 · 20 日 {mchg:+.1f}%" +
                          ("" if mg_last_date == str(today.trade_date) else f" · 截至 {mg_last_date[4:6]}/{mg_last_date[6:]}"),
                     "q": "杠杆高" if mp > 0.8 else ("杠杆低" if mp < 0.2 else "中性"),
                     "color": "#f0483e" if mp > 0.85 else "#4a9eff"})
    vp = pctl(m.vol20, today.vol20)
    risk.append({"t": "市场波动率（等权 20 日年化）", "v": f"{(today.vol20*100 if pd.notna(today.vol20) else 0):.1f}%",
                 "p": vp, "s": f"{vp*100:.0f}% 分位",
                 "q": "高波动" if vp > 0.8 else ("低波动" if vp < 0.2 else "中性"),
                 "color": "#f0483e" if vp > 0.85 else "#4a9eff"})
    amt_r = today.amount / m.amount.iloc[-21:].mean()
    risk.append({"t": "成交额 / 20 日均值", "v": f"{amt_r:.2f}x", "p": min(amt_r / 2, 1),
                 "s": f"20 日均 {m.amount.iloc[-21:].mean()/10000:.2f} 万亿",
                 "q": "放量" if amt_r > 1.2 else ("缩量" if amt_r < 0.8 else "平量"),
                 "color": "#e6a23c" if amt_r > 1.3 else "#4a9eff"})

    # ---------------- 板块强弱与资金（近 20 个交易日）----------------
    sector = {"chg": [], "flow": [], "n20": 0}
    try:
        cf = sqlite3.connect(DB)
        indf = pd.read_sql("SELECT trade_date, l1_code, net_yi FROM ind_flow ORDER BY trade_date", cf)
        l1n = pd.read_sql("SELECT l1_code, l1_name FROM sw_member WHERE l1_code IS NOT NULL "
                          "GROUP BY l1_code", cf)
        cf.close()
        l1n = l1n.set_index("l1_code").l1_name.to_dict()
        if upto:
            indf = indf[indf.trade_date <= upto]
        last20 = sorted(indf.trade_date.unique())[-20:]
        chg = [{"n": x["name"], "v": x["r20"]} for x in industry]
        if len(last20) < 10:
            # 东财 moneyflow_dc 断供时，别拿 2~3 天糊弄成「近 20 日」
            sector = {"chg": chg, "flow": [], "n20": 0, "dates": None,
                      "note": f"资金流数据暂缺（仅 {len(last20)} 天，接口恢复后自动补）"}
        else:
            f20 = indf[indf.trade_date.isin(last20)].groupby("l1_code").net_yi.sum()
            fmap = {l1n.get(k, k): float(v) for k, v in f20.items()}
            sector = {"chg": chg,
                      "flow": [{"n": k, "v": round(v, 1)} for k, v in fmap.items()],
                      "n20": len(last20), "dates": last20[-1]}
    except Exception as e:
        log(f"板块资金流跳过：{e}")

    # ---------------- 股债性价比 / 沪深300 估值分位 / 国家队 ETF ----------------
    val = valuation_block(d)

    # ---------------- 序列 ----------------
    win = m.tail(760).reset_index(drop=True)
    amv_series = {
        "d": win.trade_date.tolist(),
        "v": [round(x, 1) for x in win.amv.tolist()],
        "ma13": [None if pd.isna(x) else round(x, 1) for x in win.ma13.tolist()],
        "eq": [round(x, 1) for x in win.eq_index.tolist()],
        "above": [bool(x) for x in (win.amv > win.ma13).tolist()],
        "lastAbove": fund,
        "tag": f"MA13 {'上方' if fund else '下方'} {abs(gap_ma):.1f}%",
    }
    bw = m.tail(500).reset_index(drop=True)
    breadth = {"d": bw.trade_date.tolist(),
               "v": [None if pd.isna(x) else round(float(x), 4) for x in bw.above20.tolist()]}

    # ---------------- KPI ----------------
    kpi = [
        {"t": "0AMV 活跃市值", "sub": "活筹",
         "v": f"{today.amv/10000:.2f} 万亿", "cls": "red" if fund else "",
         "d": f"日 {amv_pct:+.2f}% · MA13 {gap_ma:+.1f}%",
         "dcls": cls_name(amv_pct),
         "s": f"占流通市值 {today.hot_ratio*100:.1f}%"},
        {"t": "沪深300", "sub": "指数",
         "v": f"{today.idx_close:.2f}" if pd.notna(today.idx_close) else "—",
         "cls": cls_name(today.idx_pct), "d": f"{today.idx_pct:+.2f}%", "dcls": cls_name(today.idx_pct),
         "s": f"指数失真 {today.dist:+.2f}pp"},
        {"t": "全 A 中位涨幅", "sub": "等权中位",
         "v": f"{today.median_pct*100:+.2f}%", "cls": cls_name(today.median_pct),
         "d": f"等权均值 {today.eq_ret*100:+.2f}%", "dcls": cls_name(today.eq_ret),
         "s": "真实赚钱效应"},
        {"t": "上涨 / 下跌", "sub": "家数",
         "v": f"{today.up} / {today.down}", "cls": "",
         "d": f"平 {today.flat} · 停牌/无数据 {today.n_stock-today.up-today.down-today.flat}",
         "dcls": "gry", "s": f"上涨占比 {today.up/max(today.up+today.down,1)*100:.0f}%"},
        {"t": "站上 MA20", "sub": "广度",
         "v": f"{today.above20*100:.1f}%", "cls": "red" if br >= 0.55 else ("grn" if br < 0.35 else ""),
         "d": f"前值 {prev.above20*100:.1f}%", "dcls": cls_name(today.above20 - prev.above20),
         "s": f"60日新高 {today.hi60} / 新低 {today.lo60}"},
        {"t": "成交额", "sub": "两市",
         "v": f"{today.amount/10000:.2f} 万亿", "cls": "",
         "d": f"{amt_r:.2f}x 20日均", "dcls": "red" if amt_r > 1.2 else "gry",
         "s": f"换手中位 {today.turnover_med:.2f}%"},
        {"t": "涨停 / 跌停", "sub": "情绪",
         "v": f"{today.limit_up} / {today.limit_down}", "cls": "red" if today.limit_up > today.limit_down else "grn",
         "d": f"炸板率 {(today.broken/today.touched_up*100 if today.touched_up else 0):.0f}%",
         "dcls": "gry", "s": f"最高 {today.max_streak} 连板"},
        {"t": "两融余额", "sub": "杠杆",
         "v": f"{float(mgf.iloc[-1])/10000:.2f} 万亿" if mg_ok else "—",
         "cls": "", "d": f"20日 {((float(mgf.iloc[-1])/mgf.iloc[-21]-1)*100 if mg_ok and len(mgf)>21 else 0):+.1f}%",
         "dcls": "gry",
         "s": "沪深两市融资融券" + ("" if (not mg_ok or mg_last_date == str(today.trade_date)) else f" · 截至 {mg_last_date[4:6]}/{mg_last_date[6:]}")},
    ]

    # 宽基指数卡：按名字拼进 KPI 首屏（顺序：上证/深证/沪深300/创业板/科创综指/科创50/上证50）
    idx_kpi = []
    for x in idx_cards:
        idx_kpi.append({
            "t": x["name"], "sub": f"{x['lv']} {x['code'][:6]}",
            "v": f"{x['close']:.2f}", "cls": cls_name(x["pct"] / 100),
            "d": f"{x['pct']:+.2f}%", "dcls": cls_name(x["pct"] / 100),
            "s": (f"20日 {x['r20']:+.2f}% · 60日 {x['r60']:+.1f}%"
                  if x["r20"] is not None and x["r60"] is not None
                  else (f"20日 {x['r20']:+.2f}%" if x["r20"] is not None else "样本不足")),
        })
    kv = {x["t"]: x for x in idx_kpi}
    kv["沪深300"] = kpi[1]                      # 沪深300 走主表（含指数失真读数）
    want = ["上证指数", "深证成指", "沪深300", "创业板指", "科创综指", "科创50", "上证50"]
    kpi = [kpi[0]] + [kv[n] for n in want if n in kv] + kpi[2:]
    if size.get("ok"):
        kpi.append({
            "t": "大小盘对比", "sub": "上证50 / 中证1000",
            "v": f"{size['d20']:+.2f}pp", "cls": cls_name(size["d20"] / 100),
            "d": f"60日 {size['d60']:+.2f}pp", "dcls": cls_name(size["d60"] / 100),
            "s": f"20日 50 {size['big20']:+.1f}% / 1000 {size['small20']:+.1f}%",
        })

    foot = (
        "<b>口径说明</b>　0AMV = Σ 收盘价 × 流通股本 × 活筹比例，活筹比例 <i>f<sub>t</sub></i> = "
        "<i>q<sub>t</sub></i> + λ(1−<i>q<sub>t</sub></i>)<i>f</i><sub>t−1</sub>，λ=0.9235（半衰期≈8.7 交易日），"
        "全 A 不含北交所、不含停牌。指南针官方 0号指数 = 0AMV + 0DMV。<br>"
        "<b>广度</b>　站上 MA20 比例 = 收盘价高于 20 日均线的个股占比（剔除当日停牌与次新股不足 20 日者）。"
        "<b>指数失真度</b> = 沪深300 涨幅 − 全 A 中位涨幅（pp），正值表示指数强于个股（权重护盘、指数被美化）。<br>"
        "<b>涨停</b>　以 Tushare 涨跌停价判定；炸板 = 盘中触及涨停但收盘未封住。"
        "<b>涨跌家数</b>　全 A 含北交所（与同花顺口径对齐）；0AMV 与成交额仍按指南针/两市口径不含北交所。"
        "<b>大小盘</b>　上证50 相对中证1000 的超额收益（pp），正值 = 大盘强。"
        "<b>板块资金</b>　东财主力净流入（超大单+大单）按申万一级聚合，近 20 个交易日累计。"
        "<b>股债性价比</b>　盈利收益率 = 100 / 沪深300 PE-TTM，ERP = 盈利收益率 − 10 年期国债收益率（pp），"
        "越高说明股票相对债券越便宜。<b>宽基 ETF</b>　成交额为 15 只国家队重仓宽基 ETF（含科创板 4 只）的当日成交额合计（亿元），"
        "放量倍数 = 当日 ÷ 20 日均值。"
        "<b>状态机</b>　资金轴 = 0AMV 相对 MA13，广度轴 = 站上 MA20 比例（35% / 55% 分界），"
        "给出的是仓位上限，不是买卖信号。<br>"
        "<b>短线增强</b>　同花顺涨停池（涨停原因 / 封单 / 首封时间 / 连板）、人气榜、概念与行业指数，"
        "叠加本地涨停清单 / 东财主力资金 / 龙虎榜（Tushare top_list、top_inst）。"
        "同花顺补充库与本地日线的数据日期可能不同，短线区块会分别标注 THS 与龙虎榜的 as-of 日期。<br>"
        f"<b>生成</b>　{time.strftime('%Y-%m-%d %H:%M')} · 数据源 local_kline / daily_basic / stk_limit / Tushare / 同花顺补充库（ths_extra）")

    # ---------------- 两融余额走势 + 融资买入额占成交额比（全历史，供趋势图）----------------
    margin_series = {"d": [], "v": [], "ma20": [], "r": [], "rma20": [],
                     "rlast": None, "rdate": None, "rpct": None, "rmin": None, "rmax": None}
    try:
        cm = sqlite3.connect(DB)
        mgs = pd.read_sql("SELECT trade_date, rzrqye, rzmre FROM mg ORDER BY trade_date", cm)
        amt = pd.read_sql("SELECT trade_date, amount FROM amv ORDER BY trade_date", cm)
        cm.close()
        if upto:
            mgs = mgs[mgs.trade_date <= upto]
            amt = amt[amt.trade_date <= upto]
        if len(mgs):
            mgs = mgs.copy()
            mgs["v"] = mgs.rzrqye / 1e8            # 亿元
            mgs["ma20"] = mgs.v.rolling(20).mean()
            # 融资买入额占全市场成交额比（%）——杠杆资金的参与度
            mgs = mgs.merge(amt, on="trade_date", how="left")
            mgs["ratio"] = (mgs.rzmre / 1e8) / mgs.amount * 100
            mgs["ratio"] = mgs["ratio"].where(mgs.amount > 0)
            rfull = mgs.dropna(subset=["ratio"])
            mgs["rma20"] = mgs["ratio"].rolling(20).mean()
            tail = mgs.tail(500)
            last = rfull.iloc[-1] if len(rfull) else None
            margin_series = {
                "d": tail.trade_date.tolist(),
                "v": [round(float(x), 1) for x in tail.v],
                "ma20": [None if pd.isna(x) else round(float(x), 1) for x in tail.ma20],
                "r": [None if pd.isna(x) else round(float(x), 2) for x in tail["ratio"]],
                "rma20": [None if pd.isna(x) else round(float(x), 2) for x in tail.rma20],
                "rlast": None if last is None else round(float(last["ratio"]), 2),
                "rdate": None if last is None else str(last.trade_date),
                "rpct": None if last is None else round(
                    float((rfull["ratio"] < last["ratio"]).mean() * 100), 1),
                "rmin": None if not len(rfull) else round(float(rfull["ratio"].min()), 2),
                "rmax": None if not len(rfull) else round(float(rfull["ratio"].max()), 2),
            }
    except Exception as e:
        log(f"两融走势跳过：{e}")

    return {
        "date": d, "weekday": WD[pd.Timestamp(d).weekday()],
        "gen": time.strftime("%Y-%m-%d %H:%M"),
        "state": {"name": st, "pos": POS_TXT[st], "color": COL[st],
                  "score": f"{POS[st]*100:.0f}%",
                  "fund": int(fund), "breadth": round(br, 3)},
        "read": read, "kpi": kpi,
        "amv": amv_series, "breadth": breadth,
        "dist": {"labels": labels, "vals": vals, "colors": colors},
        "lim": lim,
        "limit": {"ladder": ladder, "up": int(today.limit_up), "down": int(today.limit_down),
                  "broken": int(today.broken), "touched": int(today.touched_up)},
        "industry": industry,
        "style": {"quad": quad},
        "risk": {"items": risk},
        "erp": val["erp"], "hspe": val["pe"], "ntetf": val["ntetf"], "ntaum": val["ntaum"],
        "margin": margin_series,
        "review7": review_block(upto),
        "short": short_block(upto, log),
        "sector": sector, "size": size, "idx": idx_cards, "kline": kl,
        "foot": foot,
    }


def cls_name(v):
    try:
        v = float(v)
    except Exception:
        return "gry"
    return "red" if v > 0 else ("grn" if v < 0 else "gry")


def _write_atomic(path, text):
    """先写同目录临时文件再原子替换，避免插件轮询时读到写了一半的快照/HTML。"""
    tmp = f"{path}.tmp{os.getpid()}"
    with open(tmp, "w", encoding="utf-8") as f:
        f.write(text)
    os.replace(tmp, path)


def render(payload):
    os.makedirs(OUT, exist_ok=True)
    tpl = open(TPL, encoding="utf-8").read()
    ech = open(os.path.join(BASE, "vendor", "echarts.min.js"), encoding="utf-8").read()
    ech = ech.replace("</script", "<\\/script")
    js = json.dumps(payload, ensure_ascii=False, separators=(",", ":"))
    js = js.replace("</script", "<\\/script")
    html = tpl.replace("__ECHARTS__", ech).replace("__PAYLOAD__", js)
    html = html.replace("__DATE__", payload["date"])
    p1 = os.path.join(OUT, "index.html")
    _write_atomic(p1, html)
    _write_atomic(os.path.join(OUT, f"snapshot_{payload['date']}.json"),
                  json.dumps(payload, ensure_ascii=False, indent=1))
    log(f"写出 {p1} ({len(html)/1024:.0f} KB)")


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--rebuild", action="store_true")
    ap.add_argument("--date", default=None)
    args = ap.parse_args()

    c = sqlite3.connect(DB)
    try:
        last = c.execute("SELECT MAX(trade_date) FROM mkt").fetchone()[0]
    except Exception:
        last = None
    c.close()

    if args.rebuild or not last:
        start_write = START
        start_load = "20180601"
        mode = "全量"
    else:
        cal = pd.read_sql(
            f"SELECT DISTINCT trade_date FROM daily WHERE trade_date<='{last}' "
            "ORDER BY trade_date DESC LIMIT 1", ro(KLINE_DB)).trade_date.tolist()
        # 回看 WARMUP 个交易日
        back = pd.read_sql(
            "SELECT DISTINCT trade_date FROM daily ORDER BY trade_date DESC LIMIT ?",
            ro(KLINE_DB), params=(WARMUP_DAYS,)).trade_date.tolist()
        back = sorted(back)
        start_load = back[0]
        start_write = last
        mode = f"增量 (从 {start_load})"
    log(f"{mode}")

    eq_anchor = None
    if not args.rebuild and last:
        c = sqlite3.connect(DB)
        try:
            row = c.execute("SELECT eq_index FROM mkt WHERE trade_date=?", (last,)).fetchone()
        finally:
            c.close()
        if row and row[0] is not None:
            eq_anchor = (last, float(row[0]))

    df, m, a = compute(start_load, start_write, eq_anchor)
    if args.rebuild or not last:
        persist(m, a)
    else:
        persist(m[m.trade_date > last], a[a.trade_date > last])

    upto = args.date
    if upto and last and upto <= last and not args.rebuild:
        # 历史复盘需要完整面板：退回全量窗口
        log(f"历史快照 {upto}，重算全量窗口")
        df, m, a = compute("20180601", START)
        upto = args.date
    payload = build_payload(df, upto)
    render(payload)
    s = payload["state"]
    log(f"完成 · {payload['date']} · {s['name']} {s['pos']}")


if __name__ == "__main__":
    main()

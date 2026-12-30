# -*- coding: utf-8 -*-
"""
short_term.py — owso 看板「短线增强」数据层

把两类本地数据合到一块，给 build.py 的 payload 多挂一个 `short` 字段：

  本地库   dashboard.db 的涨停清单 / 个股资金流 / 龙虎榜（fetch.py 落库）
           local_kline.db / daily_basic.db 的收盘价、成交额、换手率
  同花顺   E:\\Quant\\data\\ths_extra.db
             ths_limit_up_pool    涨停池（涨停原因 / 封单 / 首封时间 / 连板数）
             ths_hot_rank_history 人气榜 Top30（逐日）
             ths_index_daily      概念 / 行业指数（多周期涨幅）
             ths_index_catalog    指数名称与分类
           E:\\Quant\\data\\ref.db 的 ths_member 用于「概念 → 涨停家数 / 龙头」

所有读取都只读，不改任何库。任何一块缺数据时返回 None 或空数组，不抛错、不挡 build。
"""
from __future__ import annotations

import os
import sqlite3
import time
import math

import numpy as np
import pandas as pd

BASE = os.path.dirname(os.path.abspath(__file__))
DB = os.path.join(BASE, "dashboard.db")
THS_DB = os.environ.get("OWSO_THS_DB", r"E:\Quant\data\ths_extra.db")
REF_DB = os.environ.get("OWSO_REF_DB", r"E:\Quant\data\ref.db")
KLINE_DB = os.environ.get("OWSO_KLINE_DB", r"E:\Quant\db\local_kline.db")
BASIC_DB = os.environ.get("OWSO_BASIC_DB", r"E:\Quant\data\daily_basic.db")

# 同花顺「特色指数」里跟短线情绪最相关的几条
THS_SPECIAL = [
    ("883900.TI", "昨日涨停表现"),
    ("883986.TI", "昨日非ST涨停表现"),
    ("883958.TI", "昨日连板"),
    ("883910.TI", "同花顺热股"),
    ("883913.TI", "龙虎榜指数"),
]

# 概念里不是「题材」的泛口径（按涨停家数排序时排除）
GENERIC_CONCEPTS = {
    "深股通", "沪股通", "融资融券", "转融券标的", "标普道琼斯A股", "富时罗素概念",
    "富时罗素概念股", "MSCI概念", "MSCI中国", "机构重仓", "基金重仓", "QFII重仓",
    "社保重仓", "养老金", "预盈预增", "预亏预减", "业绩预升", "高送转", "送转概念",
}

# 龙虎榜营业部席位的「非席位」口径（东财把个人/机构整体也列为一条）
SEAT_EXCLUDE = {"中小投资者", "自然人", "机构投资者"}

REASON_MAP = {
    "日涨幅偏离值达到7%的前5只证券": "日涨幅偏离7%",
    "日涨幅偏离值达到7%的前5只证券（深股通）": "日涨幅偏离7%",
    "日跌幅偏离值达到7%的前5只证券": "日跌幅偏离7%",
    "日涨幅达到15%的前5只证券": "日涨幅15%",
    "日跌幅达到15%的前5只证券": "日跌幅15%",
    "日振幅值达到15%的前5只证券": "日振幅15%",
    "日换手率达到20%的前5只证券": "日换手20%",
    "日换手率达到30%的前5只证券": "日换手30%",
    "日换手率达到20%的前5只证券（深股通）": "日换手20%",
    "连续三个交易日内，涨幅偏离值累计达到20%的证券": "3日涨幅偏离20%",
    "连续三个交易日内，跌幅偏离值累计达到20%的证券": "3日跌幅偏离20%",
    "有价格涨跌幅限制的日收盘价格涨幅偏离值达到7%的前五只证券": "日涨幅偏离7%",
    "有价格涨跌幅限制的日收盘价格跌幅偏离值达到7%的前五只证券": "日跌幅偏离7%",
    "有价格涨跌幅限制的日价格振幅达到15%的前五只证券": "日振幅15%",
    "有价格涨跌幅限制的日换手率达到20%的前五只证券": "日换手20%",
    "无价格涨跌幅限制的证券": "无涨跌幅限制",
    "严重异常波动": "严重异常波动",
    "连续三个交易日内收盘价格涨幅偏离值累计达到20%的证券": "3日涨幅偏离20%",
    "连续三个交易日内收盘价格涨幅偏离值累计达到30%的证券": "3日涨幅偏离30%",
    "连续三个交易日内收盘价格跌幅偏离值累计达到20%的证券": "3日跌幅偏离20%",
}


def _ro(path):
    """只读连接；路径含反斜杠时用 file: URI。"""
    p = str(path).replace("\\", "/")
    return sqlite3.connect(f"file:{p}?mode=ro", uri=True)


def _has_db(path):
    return os.path.exists(path)


def _has_table(con, name):
    try:
        return bool(con.execute(
            "SELECT 1 FROM sqlite_master WHERE type='table' AND name=?", (name,)).fetchone())
    except Exception:
        return False


def _has_col(con, table, col):
    try:
        return any(r[1] == col for r in con.execute(f'PRAGMA table_info("{table}")'))
    except Exception:
        return False


def _f(x, nd=2):
    """数值 → float 或 None（NaN/NaT → None）。"""
    try:
        if x is None:
            return None
        v = float(x)
        if math.isnan(v) or math.isinf(v):
            return None
        return round(v, nd)
    except Exception:
        return None


def _i(x):
    try:
        if x is None or pd.isna(x):
            return None
        return int(float(x))
    except Exception:
        return None


def _s(x):
    """任意值 → 字符串；None/NaN/NaT → ""（避免把 float NaN 显示成 "nan"）。"""
    if x is None:
        return ""
    try:
        if pd.isna(x):
            return ""
    except Exception:
        pass
    return str(x)


def _hhmm(s):
    """'09:25' / '092500' / '9:25:00' → 分钟数（当日 0 点起）；空 → None。"""
    if s is None:
        return None
    t = str(s).strip()
    if not t or t.lower() == "nan":
        return None
    t = t.replace(":", "")
    if not t.isdigit():
        return None
    if len(t) <= 2:
        return int(t) * 60
    if len(t) == 3:
        return int(t[0]) * 60 + int(t[1:])
    return int(t[:2]) * 60 + int(t[2:4])


def _short_reason(r):
    s = _s(r).strip()
    if not s:
        return ""
    if s in REASON_MAP:
        return REASON_MAP[s]
    for k, v in REASON_MAP.items():
        if k == s:
            return v
    # 兜底：压掉「的证券」「前5只」这类尾巴
    return s.replace("的证券", "").replace("的前5只", "").replace("的前五只", "")[:24]


# ---------------------------------------------------------------------------
# 公共小零件
# ---------------------------------------------------------------------------

def _trade_dates(c, upto):
    """本地交易日（以 mkt 表为准），升序。"""
    q = "SELECT DISTINCT trade_date FROM mkt"
    if upto:
        q += f" WHERE trade_date <= '{upto}'"
    q += " ORDER BY trade_date"
    try:
        return [r[0] for r in c.execute(q)]
    except Exception:
        return []


def _prev_date(dates, d):
    """dates 里 < d 的最后一个；没有 → None。"""
    prev = None
    for x in dates:
        if x < d:
            prev = x
        else:
            break
    return prev


def _daily_pct_and_amount(dates, d):
    """本地日线的当日涨跌幅 / 成交额（千元），全市场。

    只取 d 与上一交易日两根，避免读全表。返回 DataFrame: ts_code, pct, amount, close。
    """
    prev = _prev_date(dates, d)
    if not prev:
        return pd.DataFrame(columns=["ts_code", "pct", "amount", "close"])
    k = _ro(KLINE_DB)
    try:
        df = pd.read_sql(
            "SELECT ts_code, trade_date, close, amount FROM daily WHERE trade_date IN (?, ?)",
            k, params=[prev, d])
    finally:
        k.close()
    if not len(df):
        return pd.DataFrame(columns=["ts_code", "pct", "amount", "close"])
    p = df.pivot_table(index="ts_code", columns="trade_date", values="close", aggfunc="last")
    if d not in p.columns or prev not in p.columns:
        return pd.DataFrame(columns=["ts_code", "pct", "amount", "close"])
    out = pd.DataFrame(index=p.index)
    out["close"] = p[d]
    out["pct"] = (p[d] / p[prev] - 1) * 100
    a = df[df.trade_date == d].set_index("ts_code")["amount"]
    out["amount"] = a.reindex(out.index) / 1e5          # 千元 → 亿元
    return out.reset_index()


def _basic_turnover(d):
    """当日换手率（%）与流通市值（亿）—— daily_basic。"""
    try:
        b = _ro(BASIC_DB)
        df = pd.read_sql(
            "SELECT ts_code, turnover_rate, turnover_rate_f, circ_mv FROM daily_basic WHERE trade_date=?",
            b, params=[d])
        b.close()
    except Exception:
        return pd.DataFrame(columns=["ts_code", "turnover_rate", "turnover_rate_f", "circ_mv"])
    if len(df):
        df["turnover_rate"] = pd.to_numeric(df["turnover_rate"], errors="coerce")
        df["circ_mv"] = pd.to_numeric(df["circ_mv"], errors="coerce") / 1e4   # 万元 → 亿元
    return df


def _mfdc_map(c, d):
    """个股主力净额（万元 → 亿）与涨跌幅。"""
    try:
        df = pd.read_sql(
            "SELECT ts_code, pct_change, net_amount, net_amount_rate FROM mfdc WHERE trade_date=?",
            c, params=[d])
    except Exception:
        return pd.DataFrame(columns=["ts_code", "pct_change", "net_amount", "net_amount_rate"])
    if len(df):
        df["net_yi"] = pd.to_numeric(df["net_amount"], errors="coerce") / 1e4
    return df


def _n_trade_days_between(dates, a, b):
    """a 之后到 b（含）的交易日数；用于算 THS 数据落后几天。"""
    if not a or not b or b <= a:
        return 0
    return sum(1 for x in dates if a < x <= b)


# ---------------------------------------------------------------------------
# 1) 涨停池 + 连板梯队 + 晋级
# ---------------------------------------------------------------------------

def _pool_items(con_ths, c, dates, ths_d):
    """THS 涨停池（当日），附本地日线/换手/资金/行业。"""
    try:
        pool = pd.read_sql("SELECT * FROM ths_limit_up_pool WHERE trade_date=?", con_ths, params=[ths_d])
    except Exception:
        return pd.DataFrame()
    if not len(pool):
        return pool
    for col in ("continue_day_cnt", "seal_money", "max_seal_money", "open_times"):
        pool[col] = pd.to_numeric(pool[col], errors="coerce")
    pool["continue_day_cnt"] = pool["continue_day_cnt"].fillna(1).astype(int)
    pool["is_st"] = pd.to_numeric(pool.get("is_st"), errors="coerce").fillna(0).astype(int)

    # 本地当日涨跌 + 成交额
    lp = _daily_pct_and_amount(dates, ths_d)
    if len(lp):
        pool = pool.merge(lp[["ts_code", "pct", "amount", "close"]], on="ts_code", how="left")
    # 统一成 pct / amt_yi（amount 已是亿元）
    if "pct" not in pool.columns:
        pool["pct"] = np.nan
    if "amount" not in pool.columns:
        pool["amount"] = np.nan
    pool["amt_yi"] = pd.to_numeric(pool["amount"], errors="coerce")  # 已是亿元

    bt = _basic_turnover(ths_d)
    if len(bt):
        pool = pool.merge(bt[["ts_code", "turnover_rate", "circ_mv"]], on="ts_code", how="left")
    mf = _mfdc_map(c, ths_d)
    if len(mf):
        pool = pool.merge(mf[["ts_code", "net_yi", "net_amount_rate"]], on="ts_code", how="left")
    # 本地 limit_d 补充：行业 / up_stat / 炸板次数 / 首封时间
    ld = pd.DataFrame()
    try:
        ld = pd.read_sql(
            "SELECT ts_code, industry, up_stat, first_time, open_times AS ld_open FROM limit_d WHERE trade_date=?",
            c, params=[ths_d])
    except Exception:
        pass
    if len(ld):
        pool = pool.merge(ld, on="ts_code", how="left")
    if "ld_open" not in pool.columns:
        pool["ld_open"] = np.nan
    pool["open_times"] = pd.to_numeric(pool["open_times"], errors="coerce").fillna(
        pd.to_numeric(pool["ld_open"], errors="coerce"))
    # 细分行业 → 申万一级
    if "industry" not in pool.columns:
        pool["industry"] = ""
    try:
        mem = pd.read_sql("SELECT ts_code, l1_name FROM sw_member", c)
        pool = pool.merge(mem, on="ts_code", how="left")
    except Exception:
        pool["l1_name"] = np.nan
    pool["sec"] = pool["l1_name"].fillna(pool["industry"].fillna("其他")).replace("", "其他")
    return pool


def _pool_block(pool):
    if not len(pool):
        return None
    df = pool.copy()
    df["t_min"] = df["limit_up_time"].map(_hhmm)
    # 展示排序：连板高 → 首封早 → 封单大
    df = df.sort_values(["continue_day_cnt", "t_min", "seal_money"],
                        ascending=[False, True, False], na_position="last")
    items = []
    for _, r in df.iterrows():
        items.append({
            "c": str(r["ts_code"]),
            "n": str(r["name"]),
            "b": int(r["continue_day_cnt"]),
            "t": _i(r["t_min"]),
            "r": ("" if pd.isna(r.get("limit_up_reason")) else str(r.get("limit_up_reason") or "")),
            "seal": _f(pd.to_numeric(r.get("seal_money"), errors="coerce") / 1e8, 2),
            "ms": _f(pd.to_numeric(r.get("max_seal_money"), errors="coerce") / 1e8, 2),
            "o": _i(r.get("open_times")) or 0,
            "st": bool(r.get("is_st")),
            "i": _s(r.get("industry")),
            "sec": _s(r.get("sec")),
            "s": _s(r.get("up_stat")),
            "p": _f(r.get("pct"), 2),
            "a": _f(r.get("amt_yi"), 2),
            "to": _f(r.get("turnover_rate"), 1),
            "net": _f(r.get("net_yi"), 2),
            "mv": _f(r.get("circ_mv"), 0),
        })
    seal_sum = float(pd.to_numeric(df["seal_money"], errors="coerce").sum() / 1e8)
    seal_max = float(pd.to_numeric(df["max_seal_money"], errors="coerce").sum() / 1e8)
    yizi = int(((df["t_min"] <= 9 * 60 + 25)).sum())
    early = int(((df["t_min"] <= 10 * 60)).sum())
    return {
        "d": str(pool["trade_date"].iloc[0]), "n": int(len(df)),
        "st": int(df["is_st"].sum()), "seal": round(seal_sum, 2),
        "maxseal": round(seal_max, 2),
        "yizi": yizi, "early": early, "items": items,
    }


def _ladder_block(pool, all_pool, dates, ths_d, c):
    """连板梯队 + 晋级率 + 近 5 日情绪。all_pool: ths_limit_up_pool 全部（≥近两日）。"""
    if not len(pool):
        return None
    p = all_pool.copy()
    p["continue_day_cnt"] = pd.to_numeric(p["continue_day_cnt"], errors="coerce").fillna(1).astype(int)
    dts = sorted(p["trade_date"].unique().tolist())
    by_date = {d: g for d, g in p.groupby("trade_date")}
    cur = by_date.get(ths_d)
    if cur is None:
        return None

    def _metrics(g, pg):
        """g=当日池，pg=前一日池。返回 (p1, pl, yz, red, cont, base1, base2)。"""
        if pg is None or not len(pg):
            return None
        gmap = dict(zip(g["ts_code"], g["continue_day_cnt"]))
        pmap = dict(zip(pg["ts_code"], pg["continue_day_cnt"]))
        base1 = [c for c, b in pmap.items() if b == 1]
        base2 = [c for c, b in pmap.items() if b >= 2]
        c1 = sum(1 for c in base1 if gmap.get(c) == 2)
        cl = sum(1 for c in base2 if gmap.get(c, 0) >= 3)
        p1 = round(100.0 * c1 / len(base1), 1) if base1 else None
        pl = round(100.0 * cl / len(base2), 1) if base2 else None
        return {"p1": p1, "pl": pl, "c1": c1, "cl": cl, "b1": len(base1), "b2": len(base2)}

    # 昨停溢价要用前一日涨停股在今天（=ths_d）的涨跌幅；
    # 逐日 hist 用 mfdc.pct_change（有逐日全市场），缺时退回本地日线口径
    lp = _daily_pct_and_amount(dates, ths_d)
    pct_by_date = {str(ths_d): dict(zip(lp["ts_code"], lp["pct"]))} if len(lp) else {}
    try:
        first_needed = dts[max(0, len(dts) - 6)]
        mf = pd.read_sql(
            "SELECT trade_date, ts_code, pct_change FROM mfdc WHERE trade_date>=? AND trade_date<=?",
            c, params=[str(first_needed), str(ths_d)])
        if len(mf):
            for dt, gg in mf.groupby("trade_date"):
                pct_by_date[str(dt)] = dict(zip(gg["ts_code"], gg["pct_change"]))
    except Exception:
        pass

    hist = []
    for i, d in enumerate(dts):
        if d > ths_d:
            break
        g = by_date.get(d)
        # 必须对「上一个真实交易日」；池子为空或缺一天时，不能用更早的涨停日冒充昨天。
        prev_td = _prev_date(dates, d)
        pg = by_date.get(prev_td) if prev_td else None
        m = _metrics(g, pg) or {}
        if pg is not None and len(pg):
            pm = pct_by_date.get(str(d), {})
            pv = [pm.get(c) for c in pg["ts_code"] if c in pm and not pd.isna(pm.get(c))]
            yz = round(float(np.mean(pv)), 2) if pv else None
            red = round(100.0 * sum(1 for x in pv if x > 0) / len(pv), 1) if pv else None
        else:
            yz, red = None, None
        hist.append({
            "d": str(d), "zt": int(len(g)), "lb2": int((g["continue_day_cnt"] >= 2).sum()),
            "maxb": int(g["continue_day_cnt"].max()),
            "p1": m.get("p1"), "pl": m.get("pl"), "c1": m.get("c1"), "cl": m.get("cl"),
            "b1": m.get("b1"), "b2": m.get("b2"), "yz": yz, "red": red,
        })

    # 连板核心（>=2 板）按 板数 → 封单
    lb = cur[cur["continue_day_cnt"] >= 2].sort_values(
        ["continue_day_cnt", "seal_money"], ascending=[False, False])
    lianban = []
    for _, r in lb.iterrows():
        lianban.append({
            "c": str(r["ts_code"]), "n": str(r["name"]), "b": int(r["continue_day_cnt"]),
            "t": _hhmm(r.get("limit_up_time")),
            "r": _s(r.get("limit_up_reason")),
            "seal": _f(pd.to_numeric(r.get("seal_money"), errors="coerce") / 1e8, 2),
            "st": bool(pd.to_numeric(r.get("is_st"), errors="coerce") == 1),
        })

    levels = []
    for b, g in cur.groupby("continue_day_cnt"):
        gs = g.sort_values("seal_money", ascending=False)
        levels.append({"b": int(b), "n": int(len(g)),
                       "names": [str(x) for x in gs["name"].head(10).tolist()],
                       "seal": _f(pd.to_numeric(g["seal_money"], errors="coerce").sum() / 1e8, 2)})
    levels.sort(key=lambda x: -x["b"])

    today_hist = hist[-1] if hist else {}
    return {
        "d": str(ths_d), "maxb": int(cur["continue_day_cnt"].max()),
        "levels": levels, "lianban": lianban,
        "p1": today_hist.get("p1"), "pl": today_hist.get("pl"),
        "c1": today_hist.get("c1"), "cl": today_hist.get("cl"),
        "b1": today_hist.get("b1"), "b2": today_hist.get("b2"),
        "yz": today_hist.get("yz"), "red": today_hist.get("red"),
        "hist": hist[-5:],
        "n": int(len(cur)),
    }


# ---------------------------------------------------------------------------
# 2) 强势板块：同花顺概念 / 行业指数 + 涨停家数 + 龙头
# ---------------------------------------------------------------------------

def _load_members(catalog_codes):
    """ref.db 的 ths_member：概念 → 成分股（同花顺口径）。"""
    try:
        r = _ro(REF_DB)
        mem = pd.read_sql("SELECT ts_code, con_code FROM ths_member", r)
        r.close()
    except Exception:
        return pd.DataFrame(columns=["ts_code", "con_code"])
    if len(mem):
        mem = mem[mem["ts_code"].isin(catalog_codes)]
    return mem


def _sector_block(con_ths, c, dates, ths_d, pool):
    try:
        cat = pd.read_sql("SELECT ts_code, name, tag, tag_name FROM ths_index_catalog", con_ths)
    except Exception:
        return {}
    if not len(cat):
        return {}
    dts = [r[0] for r in con_ths.execute(
        "SELECT DISTINCT trade_date FROM ths_index_daily WHERE trade_date<=? ORDER BY trade_date DESC LIMIT 25",
        (ths_d,))]
    dts = sorted(dts)
    if len(dts) < 2:
        return {}
    start = dts[0]
    try:
        df = pd.read_sql(
            "SELECT ts_code, trade_date, close, pct_chg, amount FROM ths_index_daily "
            "WHERE trade_date>=? AND trade_date<=?", con_ths, params=[start, ths_d])
    except Exception:
        return {}
    if not len(df):
        return {}
    m = df.set_index(["ts_code", "trade_date"])
    out = cat.set_index("ts_code").copy()
    try:
        cur = m.xs(ths_d, level=1)
        out["pct"] = pd.to_numeric(cur["pct_chg"], errors="coerce")
        out["r1"] = out["pct"]
        c0 = pd.to_numeric(cur["close"], errors="coerce")
        # 历史样本不足时只留能算的周期；原先是 dts[-21] 直接越界，整块强势板块变空。
        for col, off in (("r3", 4), ("r5", 6), ("r10", 11), ("r20", 21)):
            if len(dts) >= off:
                base = pd.to_numeric(m.xs(dts[-off], level=1)["close"], errors="coerce")
                out[col] = (c0 / base - 1) * 100
            else:
                out[col] = np.nan
        out["amt"] = pd.to_numeric(cur["amount"], errors="coerce") / 1e5  # 千元 → 亿
        # 前 5 日均额（不含当日）→ 量能倍数
        five = dts[-6:-1]
        try:
            a5 = df[df.trade_date.isin(five)].groupby("ts_code")["amount"].mean() / 1e5
            out["amtr"] = out["amt"] / a5.replace(0, np.nan)
        except Exception:
            out["amtr"] = np.nan
    except Exception:
        return {}

    # 涨停家数（同花顺池，剔 ST）与龙头
    lu = {}
    lead = {}
    try:
        pool_ok = pool[pool["is_st"] == 0] if "is_st" in pool.columns else pool
        pcodes = set(pool_ok["ts_code"].astype(str))
        mem = _load_members(set(cat["ts_code"]))
        if len(mem) and pcodes:
            mm = mem[mem["con_code"].isin(pcodes)].merge(
                pool_ok[["ts_code", "name", "continue_day_cnt", "seal_money"]],
                left_on="con_code", right_on="ts_code", suffixes=("_idx", "_stk"))
            for code, g in mm.groupby("ts_code_idx"):
                lu[code] = int(g["con_code"].nunique())
                gg = g.sort_values(["continue_day_cnt", "seal_money"], ascending=False).iloc[0]
                lead[code] = {"n": str(gg["name"]), "b": int(gg["continue_day_cnt"])}
    except Exception:
        pass
    out["lu"] = pd.Series(lu).reindex(out.index).fillna(0).astype(int) if lu else 0
    out["lead"] = pd.Series({k: v["n"] for k, v in lead.items()}).reindex(out.index).fillna("") if lead else ""
    out["leadb"] = pd.Series({k: v["b"] for k, v in lead.items()}).reindex(out.index).fillna(0).astype(int) if lead else 0

    def pack(tag, min_amt, topn, exclude_generic=False):
        s = out[(out["tag"] == tag)].dropna(subset=["r5"]).copy()
        s = s[pd.to_numeric(s["amt"], errors="coerce") >= min_amt]
        if exclude_generic:
            s = s[~s["name"].isin(GENERIC_CONCEPTS)]
        s = s.sort_values("r5", ascending=False).head(topn)
        rows = []
        for code, r in s.iterrows():
            rows.append({
                "c": str(code), "n": str(r["name"]),
                "p": _f(r.get("pct"), 2), "r3": _f(r.get("r3"), 2),
                "r5": _f(r.get("r5"), 2), "r10": _f(r.get("r10"), 2),
                "r20": _f(r.get("r20"), 2), "a": _f(r.get("amt"), 1),
                "ar": _f(r.get("amtr"), 2), "lu": int(r.get("lu") or 0),
                "ld": _s(r.get("lead")), "ldb": int(r.get("leadb") or 0),
            })
        return rows

    concepts = pack("cn_concept", 50.0, 14)
    inds = pack("industry", 20.0, 10)
    # 按涨停家数（概念）—— 剔掉通道类/宽泛类
    try:
        s = out[(out["tag"] == "cn_concept")].dropna(subset=["r5"]).copy()
        s = s[~s["name"].isin(GENERIC_CONCEPTS)]
        s = s.sort_values(["lu", "r5"], ascending=[False, False]).head(8)
        lutop = []
        for code, r in s.iterrows():
            if int(r.get("lu") or 0) <= 0:
                continue
            lutop.append({"c": str(code), "n": str(r["name"]), "lu": int(r["lu"]),
                          "p": _f(r.get("pct"), 2), "r5": _f(r.get("r5"), 2),
                          "ld": _s(r.get("lead")), "ldb": int(r.get("leadb") or 0)})
    except Exception:
        lutop = []

    return {"d": str(ths_d), "concepts": concepts, "inds": inds, "lutop": lutop}


# ---------------------------------------------------------------------------
# 3) 强势个股：同花顺人气榜 + 本地行情/资金/涨停池
# ---------------------------------------------------------------------------

def _hot_block(con_ths, c, dates, ths_d, pool):
    try:
        hot = pd.read_sql(
            "SELECT rank, ts_code, name FROM ths_hot_rank_history WHERE trade_date=? ORDER BY rank",
            con_ths, params=[ths_d])
    except Exception:
        return None
    if not len(hot):
        return None
    prevd = None
    try:
        r = con_ths.execute(
            "SELECT MAX(trade_date) FROM ths_hot_rank_history WHERE trade_date<?", (ths_d,)).fetchone()
        prevd = r[0] if r else None
    except Exception:
        pass
    prev = pd.DataFrame(columns=["rank", "ts_code"])
    if prevd:
        try:
            prev = pd.read_sql(
                "SELECT rank, ts_code FROM ths_hot_rank_history WHERE trade_date=?",
                con_ths, params=[prevd])
        except Exception:
            prev = pd.DataFrame(columns=["rank", "ts_code"])
    hot["pr"] = hot["ts_code"].map(dict(zip(prev["ts_code"], prev["rank"]))) if len(prev) else np.nan

    lp = _daily_pct_and_amount(dates, ths_d)
    if len(lp):
        hot = hot.merge(lp[["ts_code", "pct", "amount", "close"]], on="ts_code", how="left")
    bt = _basic_turnover(ths_d)
    if len(bt):
        hot = hot.merge(bt[["ts_code", "turnover_rate", "circ_mv"]], on="ts_code", how="left")
    mf = _mfdc_map(c, ths_d)
    if len(mf):
        hot = hot.merge(mf[["ts_code", "net_yi"]], on="ts_code", how="left")

    # 5 日涨幅（本地日线，6 根收盘）
    try:
        dd = dates[-6:]
        k = _ro(KLINE_DB)
        q = ("SELECT ts_code, trade_date, close FROM daily WHERE trade_date IN (%s)"
             % ",".join("?" * len(dd)))
        kd = pd.read_sql(q, k, params=dd)
        k.close()
        pv = kd.pivot_table(index="ts_code", columns="trade_date", values="close", aggfunc="last")
        if len(dd) >= 6 and dd[0] in pv.columns and dd[-1] in pv.columns:
            r5 = ((pv[dd[-1]] / pv[dd[0]] - 1) * 100).rename("r5")
            hot = hot.merge(r5, left_on="ts_code", right_index=True, how="left")
    except Exception:
        hot["r5"] = np.nan

    # 涨停池：板数 / 原因
    if len(pool):
        pinfo = pool[["ts_code", "continue_day_cnt", "limit_up_reason", "is_st", "seal_money"]].copy()
        pinfo["seal"] = pd.to_numeric(pinfo["seal_money"], errors="coerce") / 1e8
        hot = hot.merge(pinfo[["ts_code", "continue_day_cnt", "limit_up_reason", "is_st", "seal"]],
                        on="ts_code", how="left")
    else:
        hot["continue_day_cnt"] = np.nan
        hot["limit_up_reason"] = ""
        hot["is_st"] = np.nan
        hot["seal"] = np.nan

    rows = []
    for _, r in hot.iterrows():
        pr = r.get("pr")
        pr = None if pr is None or pd.isna(pr) else int(pr)
        rows.append({
            "r": int(r["rank"]), "pr": pr,
            "dl": (pr - int(r["rank"])) if pr is not None else None,
            "new": pr is None,
            "c": str(r["ts_code"]), "n": str(r["name"]),
            "p": _f(r.get("pct"), 2), "r5": _f(r.get("r5"), 2),
            "to": _f(r.get("turnover_rate"), 1), "a": _f(r.get("amount"), 2),
            "net": _f(r.get("net_yi"), 2),
            "b": int(r["continue_day_cnt"]) if pd.notna(r.get("continue_day_cnt")) else 0,
            "rs": ("" if pd.isna(r.get("limit_up_reason")) else str(r.get("limit_up_reason") or "")),
            "st": bool(pd.notna(r.get("is_st")) and float(r.get("is_st")) == 1),
        })
    n_lu = sum(1 for x in rows if x["b"] >= 1)
    n_new = sum(1 for x in rows if x["new"])
    return {"d": str(ths_d), "rows": rows, "n": len(rows), "lu": n_lu,
            "new": n_new, "prevD": prevd}


# ---------------------------------------------------------------------------
# 4) 同花顺短线特色指数
# ---------------------------------------------------------------------------

def _special_block(con_ths, ths_d):
    rows = []
    for code, label in THS_SPECIAL:
        try:
            s = pd.read_sql(
                "SELECT trade_date, close, pct_chg FROM ths_index_daily WHERE ts_code=? AND trade_date<=? "
                "ORDER BY trade_date DESC LIMIT 6", con_ths, params=[code, ths_d])
        except Exception:
            continue
        if not len(s):
            continue
        pct = _f(s["pct_chg"].iloc[0], 2)
        r5 = None
        if len(s) >= 6 and pd.notna(s["close"].iloc[0]) and pd.notna(s["close"].iloc[-1]):
            a, b = float(s["close"].iloc[0]), float(s["close"].iloc[-1])
            if b:
                r5 = round((a / b - 1) * 100, 2)
        rows.append({"c": code, "n": label, "p": pct, "r5": r5,
                     "hist": [None if pd.isna(x) else round(float(x), 2) for x in s["pct_chg"].tolist()[::-1]]})
    return {"d": str(ths_d), "rows": rows} if rows else None


# ---------------------------------------------------------------------------
# 5) 龙虎榜（dashboard.db.lhb / lhb_inst，fetch.py 落库）
# ---------------------------------------------------------------------------

def _lhb_block(c, upto):
    if not _has_table(c, "lhb"):
        return None
    q = "SELECT MAX(trade_date) FROM lhb"
    if upto:
        q += f" WHERE trade_date <= '{upto}'"
    try:
        d = c.execute(q).fetchone()[0]
    except Exception:
        d = None
    if not d:
        return None
    try:
        tl = pd.read_sql("SELECT * FROM lhb WHERE trade_date=?", c, params=[d])
    except Exception:
        return None
    if not len(tl):
        return None
    n_rows = int(len(tl))
    # 同一只票有多个上榜理由（如「日涨幅」+「3日涨幅」）时，取成交额最大的一条作主榜口径，避免重复计数
    tl = tl.copy()
    tl["l_amount"] = pd.to_numeric(tl["l_amount"], errors="coerce")
    tl = tl.sort_values("l_amount", ascending=False, na_position="last")
    primary = tl.drop_duplicates("ts_code", keep="first").copy()
    reasons = tl.groupby("ts_code")["reason"].apply(
        lambda s: "；".join(dict.fromkeys(str(x) for x in s if pd.notna(x)))).to_dict()
    primary["all_reasons"] = primary["ts_code"].map(reasons).fillna(primary["reason"])

    inst_net = {}
    seats = []
    if _has_table(c, "lhb_inst"):
        try:
            ti = pd.read_sql("SELECT * FROM lhb_inst WHERE trade_date=?", c, params=[d])
        except Exception:
            ti = pd.DataFrame()
        if len(ti):
            # 同一席位同一理由可能重复（统计区间不同），先去重
            ti = ti.drop_duplicates(subset=["ts_code", "exalter", "side", "reason", "buy", "sell", "net_buy"])
            zi = ti[ti["exalter"] == "机构专用"].copy()
            if len(zi):
                g = zi.groupby(["ts_code", "reason"]).agg(
                    inst=("net_buy", "sum"), ibuy=("buy", "sum"), isell=("sell", "sum")).reset_index()
                # 只保留主榜（ts_code + reason）对应的机构口径
                key = set(zip(primary["ts_code"], primary["reason"]))
                g["keep"] = [ (a, b) in key for a, b in zip(g["ts_code"], g["reason"]) ]
                g = g[g["keep"]]
                for _, r in g.iterrows():
                    inst_net[(r["ts_code"], r["reason"])] = float(r["inst"])
            # 活跃席位：主榜理由下、剔掉「自然人 / 中小投资者」等统计口径
            keepkey = set(zip(primary["ts_code"], primary["reason"]))
            ti = ti[[(a, b) in keepkey for a, b in zip(ti["ts_code"], ti["reason"])]]
            ti = ti[~ti["exalter"].isin(SEAT_EXCLUDE)]
            if len(ti):
                sg = ti.groupby("exalter")["net_buy"].sum().sort_values(ascending=False)
                for nm, v in sg.head(6).items():
                    if float(v) > 0:
                        seats.append({"n": str(nm), "v": round(float(v) / 1e8, 2)})
    primary["inst"] = [inst_net.get((a, b)) for a, b in zip(primary["ts_code"], primary["reason"])]
    primary["inst_yi"] = pd.to_numeric(primary["inst"], errors="coerce") / 1e8
    primary["net_yi"] = pd.to_numeric(primary["net_amount"], errors="coerce") / 1e8

    def pack(g):
        out = []
        for _, r in g.iterrows():
            out.append({
                "c": str(r["ts_code"]), "n": str(r["name"]),
                "p": _f(r.get("pct_change"), 2),
                "net": _f(r.get("net_yi"), 2),
                "rate": _f(r.get("net_rate"), 1),
                "inst": _f(r.get("inst_yi"), 2),
                "rs": _short_reason(r.get("reason")),
                "rsFull": _s(r.get("all_reasons")) or _s(r.get("reason")),
                "to": _f(r.get("turnover_rate"), 1),
                "amt": _f(pd.to_numeric(r.get("amount"), errors="coerce") / 1e8, 1),
            })
        return out

    up = primary.sort_values("net_yi", ascending=False)
    buy = pack(up.head(10))
    sell = pack(up.tail(6).iloc[::-1])
    instp = primary[pd.to_numeric(primary["inst_yi"], errors="coerce").notna()].sort_values("inst_yi", ascending=False)
    inst_buy = pack(instp.head(6))
    inst_sell = pack(instp.tail(4).iloc[::-1])
    inst_total = float(pd.to_numeric(primary["inst_yi"], errors="coerce").sum())
    return {
        "d": str(d), "n": int(primary["ts_code"].nunique()), "rows": n_rows,
        "net": round(float(primary["net_yi"].sum()), 2),
        "inst": round(inst_total, 2),
        "pos": int((primary["net_yi"] > 0).sum()),
        "buy": buy, "sell": sell, "instBuy": inst_buy, "instSell": inst_sell,
        "seats": seats,
        "instStocks": int((pd.to_numeric(primary["inst_yi"], errors="coerce") > 0).sum()),
    }


# ---------------------------------------------------------------------------
# 入口
# ---------------------------------------------------------------------------

def short_block(upto=None, log=print):
    """返回给 build.py 的 `short` 字典；全空 → None。"""
    t0 = time.time()
    out = {"d": None, "thsD": None, "lag": None, "lhbD": None,
           "sources": {}, "pool": None, "ladder": None,
           "sectors": None, "hot": None, "special": None, "lhb": None}

    c = sqlite3.connect(DB)
    try:
        dates = _trade_dates(c, upto)
        out["d"] = dates[-1] if dates else None

        # ---------- THS ----------
        con_ths = None
        ths_d = None
        if _has_db(THS_DB) and os.path.exists(THS_DB):
            try:
                con_ths = _ro(THS_DB)
                if _has_table(con_ths, "ths_limit_up_pool"):
                    q = "SELECT MAX(trade_date) FROM ths_limit_up_pool"
                    if upto:
                        q += f" WHERE trade_date <= '{upto}'"
                    ths_d = con_ths.execute(q).fetchone()[0]
            except Exception as e:
                log(f"  短线增强: THS 读取失败 {e}")
        if con_ths is not None and ths_d:
            out["thsD"] = ths_d
            out["lag"] = _n_trade_days_between(dates, ths_d, out["d"]) if out["d"] else None
            out["sources"]["pool"] = "ths_extra.ths_limit_up_pool"
            out["sources"]["hot"] = "ths_extra.ths_hot_rank_history"
            out["sources"]["index"] = "ths_extra.ths_index_daily"
            try:
                pool = _pool_items(con_ths, c, dates, ths_d)
            except Exception as e:
                log(f"  短线增强: 涨停池跳过 {e}")
                pool = pd.DataFrame()
            if len(pool):
                out["pool"] = _pool_block(pool)
            try:
                pdts = [r[0] for r in con_ths.execute(
                    "SELECT DISTINCT trade_date FROM ths_limit_up_pool WHERE trade_date<=? "
                    "ORDER BY trade_date DESC LIMIT 30", (ths_d,))]
                allp = pd.read_sql(
                    "SELECT trade_date, ts_code, name, continue_day_cnt, limit_up_reason, "
                    "seal_money, limit_up_time, is_st FROM ths_limit_up_pool WHERE trade_date IN (%s)"
                    % ",".join("?" * len(pdts)), con_ths, params=pdts)
                out["ladder"] = _ladder_block(pool, allp, dates, ths_d, c)
            except Exception as e:
                log(f"  短线增强: 连板梯队跳过 {e}")
            try:
                out["sectors"] = _sector_block(con_ths, c, dates, ths_d, pool)
            except Exception as e:
                log(f"  短线增强: 强势板块跳过 {e}")
            try:
                out["hot"] = _hot_block(con_ths, c, dates, ths_d, pool)
            except Exception as e:
                log(f"  短线增强: 人气榜跳过 {e}")
            try:
                out["special"] = _special_block(con_ths, ths_d)
            except Exception as e:
                log(f"  短线增强: 特色指数跳过 {e}")
        if con_ths is not None:
            con_ths.close()

        # ---------- 龙虎榜（本地库） ----------
        try:
            out["lhb"] = _lhb_block(c, upto)
            if out["lhb"]:
                out["lhbD"] = out["lhb"]["d"]
                out["sources"]["lhb"] = "dashboard.lhb/lhb_inst (Tushare top_list/top_inst)"
        except Exception as e:
            log(f"  短线增强: 龙虎榜跳过 {e}")
    finally:
        c.close()

    anydata = any(out.get(k) for k in ("pool", "sectors", "hot", "lhb"))
    log(f"  短线增强: {'OK' if anydata else '空'} ({time.time() - t0:.1f}s) "
        f"THS {out.get('thsD')} · LHB {out.get('lhbD')} · lag {out.get('lag')}")
    return out if anydata else None

# -*- coding: utf-8 -*-
"""
fetch.py — 外部数据增量拉取（Tushare → dashboard.db）
只补缺口，不覆盖别人的 cache 库。

用法:
    python fetch.py            # 增量
    python fetch.py --full     # 重建全部外部表
"""
import os, sys, time, sqlite3
import pandas as pd
import tushare as ts

BASE = os.path.dirname(os.path.abspath(__file__))
DB = os.path.join(BASE, "dashboard.db")
KLINE_DB = r"E:\Quant\db\local_kline.db"
BASIC_DB = r"E:\Quant\data\daily_basic.db"
LIMIT_DB = r"E:\Quant\data\stk_limit.db"
TOKEN_FILE = r"C:\Users\24128\.dsh\secrets\tushare.token"

SCHEMA = """
CREATE TABLE IF NOT EXISTS basic_fill(
  ts_code TEXT, trade_date TEXT, close REAL, turnover_rate_f REAL,
  pe_ttm REAL, pb REAL, float_share REAL, circ_mv REAL,
  PRIMARY KEY(ts_code, trade_date));
CREATE TABLE IF NOT EXISTS limit_fill(
  ts_code TEXT, trade_date TEXT, pre_close REAL, up_limit REAL, down_limit REAL,
  PRIMARY KEY(ts_code, trade_date));
CREATE TABLE IF NOT EXISTS idx(
  trade_date TEXT, ts_code TEXT, close REAL, pct REAL,
  PRIMARY KEY(trade_date, ts_code));
CREATE TABLE IF NOT EXISTS sw(
  trade_date TEXT, l1_code TEXT, l1_name TEXT, pct REAL, pe REAL, pb REAL,
  float_mv REAL, amount REAL,
  PRIMARY KEY(trade_date, l1_code));
CREATE TABLE IF NOT EXISTS mg(
  trade_date TEXT PRIMARY KEY, rzrqye REAL, rzmre REAL);
CREATE TABLE IF NOT EXISTS amv(
  trade_date TEXT PRIMARY KEY, amv REAL, circ_mv REAL, hot_ratio REAL,
  amount REAL, n_stock INTEGER);
CREATE TABLE IF NOT EXISTS amv_state(
  ts_code TEXT PRIMARY KEY, f REAL, trade_date TEXT);
CREATE TABLE IF NOT EXISTS mkt(
  trade_date TEXT PRIMARY KEY, n_stock INTEGER, up INTEGER, down INTEGER, flat INTEGER,
  median_pct REAL, eq_ret REAL, eq_index REAL, above20 REAL, hi60 INTEGER, lo60 INTEGER,
  amount REAL, turnover_med REAL, pe_med REAL, idx_close REAL, idx_pct REAL, dist REAL,
  vol20 REAL, margin_yi REAL, limit_up INTEGER, limit_down INTEGER, broken INTEGER,
  touched_up INTEGER, max_streak INTEGER);
CREATE TABLE IF NOT EXISTS sw_member(
  ts_code TEXT PRIMARY KEY, l1_code TEXT, l1_name TEXT, name TEXT);
CREATE TABLE IF NOT EXISTS hs_pe(
  trade_date TEXT PRIMARY KEY, pe REAL, pe_ttm REAL, pb REAL);
CREATE TABLE IF NOT EXISTS bond(
  trade_date TEXT PRIMARY KEY, y10 REAL);
CREATE TABLE IF NOT EXISTS etf(
  ts_code TEXT, trade_date TEXT, close REAL, amount REAL,
  PRIMARY KEY(ts_code, trade_date));
CREATE TABLE IF NOT EXISTS etf_share(
  ts_code TEXT, trade_date TEXT, fd_share REAL,
  PRIMARY KEY(ts_code, trade_date));
CREATE TABLE IF NOT EXISTS idx_ohlc(
  trade_date TEXT PRIMARY KEY, open REAL, high REAL, low REAL, close REAL,
  vol REAL, amount REAL);
CREATE TABLE IF NOT EXISTS ind_flow(
  trade_date TEXT, l1_code TEXT, net_yi REAL,
  PRIMARY KEY(trade_date, l1_code));
CREATE TABLE IF NOT EXISTS limit_d(
  trade_date TEXT, ts_code TEXT, name TEXT, industry TEXT, close REAL, pct REAL,
  amount REAL, times INTEGER, up_stat TEXT, first_time TEXT, open_times INTEGER,
  PRIMARY KEY(trade_date, ts_code));
CREATE TABLE IF NOT EXISTS kpl(
  trade_date TEXT, ts_code TEXT, name TEXT, lu_desc TEXT, tag TEXT, theme TEXT,
  status TEXT, lu_time TEXT, last_time TEXT, limit_order REAL, bid_amount REAL,
  turnover_rate REAL, amount REAL, pct_chg REAL,
  PRIMARY KEY(trade_date, ts_code, tag));
CREATE TABLE IF NOT EXISTS mfdc(
  trade_date TEXT, ts_code TEXT, name TEXT, pct_change REAL, close REAL,
  net_amount REAL, net_amount_rate REAL, buy_elg_amount REAL, buy_lg_amount REAL,
  PRIMARY KEY(trade_date, ts_code));
CREATE TABLE IF NOT EXISTS lhb(
  trade_date TEXT, ts_code TEXT, name TEXT, close REAL, pct_change REAL,
  turnover_rate REAL, amount REAL, l_sell REAL, l_buy REAL, l_amount REAL,
  net_amount REAL, net_rate REAL, amount_rate REAL, float_values REAL, reason TEXT,
  PRIMARY KEY(trade_date, ts_code, reason));
CREATE TABLE IF NOT EXISTS lhb_inst(
  trade_date TEXT, ts_code TEXT, exalter TEXT, buy REAL, buy_rate REAL,
  sell REAL, sell_rate REAL, net_buy REAL, side TEXT, reason TEXT,
  PRIMARY KEY(trade_date, ts_code, exalter, side, reason));
CREATE TABLE IF NOT EXISTS meta(k TEXT PRIMARY KEY, v TEXT);
"""


def get_pro():
    return ts.pro_api(open(TOKEN_FILE).read().strip())


def conn():
    c = sqlite3.connect(DB)
    c.executescript(SCHEMA)
    # 迁移：老库的 mg 只有 rzrqye，补 rzmre（融资买入额）
    cols = {r[1] for r in c.execute("PRAGMA table_info(mg)")}
    if "rzmre" not in cols:
        c.execute("ALTER TABLE mg ADD COLUMN rzmre REAL")
        c.commit()
    return c


def trade_days(c, start, end):
    """本地 K 线里已有的交易日，作为权威日历"""
    q = f"SELECT DISTINCT trade_date FROM daily WHERE trade_date BETWEEN '{start}' AND '{end}' ORDER BY trade_date"
    k = sqlite3.connect(f"file:{KLINE_DB}?mode=ro", uri=True)
    d = pd.read_sql(q, k).trade_date.tolist()
    k.close()
    return d


def max_in(c, table, col="trade_date"):
    try:
        v = c.execute(f"SELECT MAX({col}) FROM {table}").fetchone()[0]
        return v
    except Exception:
        return None


def upsert(c, df, table):
    """临时表 + INSERT OR REPLACE，容忍重复拉取"""
    if df is None or not len(df):
        return
    cols = list(df.columns)
    tmp = f"_tmp_{table}"
    df.to_sql(tmp, c, if_exists="replace", index=False)
    c.execute(f"INSERT OR REPLACE INTO {table}({','.join(cols)}) "
              f"SELECT {','.join(cols)} FROM {tmp}")
    c.execute(f"DROP TABLE {tmp}")


# ---------------- 单日全市场接口 ----------------
def pull_daily_basic(pro, c, days):
    if not days:
        return
    for d in days:
        df = pro.daily_basic(trade_date=d)
        if df is None or not len(df):
            print(f"  daily_basic {d}: 空")
            continue
        df = df[["ts_code", "trade_date", "close", "turnover_rate_f", "pe_ttm",
                 "pb", "float_share", "circ_mv"]]
        upsert(c, df, "basic_fill")
        print(f"  daily_basic {d}: +{len(df)}")
        time.sleep(0.25)


def pull_stk_limit(pro, c, days):
    if not days:
        return
    for d in days:
        df = pro.stk_limit(trade_date=d)
        if df is None or not len(df):
            print(f"  stk_limit {d}: 空")
            continue
        keep = [k for k in ("ts_code", "trade_date", "up_limit", "down_limit") if k in df.columns]
        df = df[keep].copy()
        if "pre_close" not in df.columns:
            df["pre_close"] = (df["up_limit"] + df["down_limit"]) / 2.0
        df = df[["ts_code", "trade_date", "pre_close", "up_limit", "down_limit"]]
        upsert(c, df, "limit_fill")
        print(f"  stk_limit {d}: +{len(df)}")
        time.sleep(0.25)


# ---------------- 区间接口 ----------------
IDX_LIST = ["000300.SH", "000905.SH", "000852.SH", "399006.SZ",
            "000016.SH", "399372.SZ", "399373.SZ", "399376.SZ", "399377.SZ",
            "000001.SH", "399001.SZ", "000688.SH", "000680.SH"]


def pull_idx(pro, c, start, end):
    for code in IDX_LIST:
        try:
            df = pro.index_daily(ts_code=code, start_date=start, end_date=end)
        except Exception as e:                      # 接口临时不可用不应拖垮整次更新
            print(f"  idx {code}: 跳过（{e}）")
            continue
        if df is None or not len(df):
            print(f"  idx {code}: 空")
            continue
        df = df[["trade_date", "ts_code", "close", "pct_chg"]].rename(columns={"pct_chg": "pct"})
        upsert(c, df, "idx")
        print(f"  idx {code}: +{len(df)}")
        time.sleep(0.2)


def pull_sw(pro, c, start, end, l1_codes):
    df = pro.sw_daily(start_date=start, end_date=end)
    if df is None or not len(df):
        print("  sw: 空")
        return
    df = df[df.ts_code.isin(l1_codes)]
    df = df[["trade_date", "ts_code", "name", "pct_change", "pe", "pb", "float_mv", "amount"]]
    df.columns = ["trade_date", "l1_code", "l1_name", "pct", "pe", "pb", "float_mv", "amount"]
    upsert(c, df, "sw")
    print(f"  sw: +{len(df)}")


# ---------------- 短线复盘：申万一级按日 + 涨跌停清单 ----------------
def pull_sw_day(pro, c, days, l1_codes):
    """sw_daily 按区间拉会被截断，逐日拉更稳（复盘只用近 N 天）"""
    got = 0
    for d in days:
        try:
            df = pro.sw_daily(trade_date=d)
        except Exception as exc:
            print(f"  sw {d}: {exc}")
            continue
        if df is None or not len(df):
            print(f"  sw {d}: 空")
            continue
        df = df[df.ts_code.isin(l1_codes)]
        if not len(df):
            continue
        df = df[["trade_date", "ts_code", "name", "pct_change", "pe", "pb",
                 "float_mv", "amount"]].copy()
        df.columns = ["trade_date", "l1_code", "l1_name", "pct", "pe", "pb",
                      "float_mv", "amount"]
        upsert(c, df, "sw")
        got += len(df)
        time.sleep(0.15)
    print(f"  sw_day: +{got} 行（{len(days)} 天）")


def pull_limit_d(pro, c, days):
    """涨跌停清单：涨停(U) 带连板数、所属行业、封板时间，用于涨停分布"""
    got = 0
    for d in days:
        try:
            df = pro.limit_list_d(trade_date=d, limit_type="U")
        except Exception as exc:
            print(f"  limit {d}: {exc}")
            continue
        if df is None or not len(df):
            continue
        df = df.copy()
        df["pct"] = df.get("pct_chg")
        df["times"] = df.get("limit_times")
        df["first_time"] = df.get("first_time")
        df["open_times"] = df.get("open_times")
        keep = ["trade_date", "ts_code", "name", "industry", "close", "pct",
                "amount", "times", "up_stat", "first_time", "open_times"]
        df = df[[k for k in keep if k in df.columns]]
        for k in keep:
            if k not in df.columns:
                df[k] = None
        df = df[keep]
        upsert(c, df, "limit_d")
        got += len(df)
        time.sleep(0.25)
    print(f"  limit_d: +{got} 只（{len(days)} 天）")


def pull_kpl(pro, c, days):
    """开盘啦涨停榜：涨停原因（lu_desc）、题材（theme）、状态（一字/换手）、封单额、首封时间"""
    got = 0
    for d in days:
        for tag in ("涨停", "炸板"):
            try:
                df = pro.kpl_list(trade_date=d, tag=tag)
            except Exception as exc:
                print(f"  kpl {d} {tag}: {exc}")
                continue
            if df is None or not len(df):
                continue
            df = df.copy()
            keep = ["trade_date", "ts_code", "name", "lu_desc", "tag", "theme",
                    "status", "lu_time", "last_time", "limit_order", "bid_amount",
                    "turnover_rate", "amount", "pct_chg"]
            df = df[[k for k in keep if k in df.columns]]
            for k in keep:
                if k not in df.columns:
                    df[k] = None
            df["tag"] = df["tag"].fillna(tag)
            upsert(c, df[keep], "kpl")
            got += len(df)
            time.sleep(0.2)
    print(f"  kpl: +{got} 行（{len(days)} 天 × 涨停/炸板）")


def pull_mfdc(pro, c, days):
    """东方财富个股资金流（主力净流入），存全市场便于算个股榜与题材合计"""
    got = 0
    for d in days:
        try:
            df = pro.moneyflow_dc(trade_date=d)
        except Exception as exc:
            print(f"  mfdc {d}: {exc}")
            continue
        if df is None or not len(df):
            continue
        df = df.copy()
        keep = ["trade_date", "ts_code", "name", "pct_change", "close",
                "net_amount", "net_amount_rate", "buy_elg_amount", "buy_lg_amount"]
        df = df[[k for k in keep if k in df.columns]]
        for k in keep:
            if k not in df.columns:
                df[k] = None
        upsert(c, df[keep], "mfdc")
        got += len(df)
        time.sleep(0.3)
    print(f"  mfdc: +{got} 行（{len(days)} 天）")


def pull_lhb(pro, c, days):
    """龙虎榜：每日统计单 + 机构/营业部席位明细。

    只补库里没有的交易日；接口偶尔收盘后还没放出，空结果不写标记，下次自动重试。
    """
    have = set(r[0] for r in c.execute("SELECT DISTINCT trade_date FROM lhb"))
    have_i = set(r[0] for r in c.execute("SELECT DISTINCT trade_date FROM lhb_inst"))
    need_l = [d for d in days if d not in have]
    need_i = [d for d in days if d not in have_i]
    need = sorted(set(need_l) | set(need_i))
    if not need:
        print("  lhb: 无缺口")
        return
    got, goti, empty = 0, 0, []
    for d in need:
        # 两张表各自判断缺口：不能因为统计单已入库，就永久跳过失败的席位明细重试。
        if d in need_l:
            try:
                tl = pro.top_list(trade_date=d)
            except Exception as exc:
                print(f"  lhb {d}: {exc}")
                tl = None
            if tl is not None and len(tl):
                keep = ["trade_date", "ts_code", "name", "close", "pct_change",
                        "turnover_rate", "amount", "l_sell", "l_buy", "l_amount",
                        "net_amount", "net_rate", "amount_rate", "float_values", "reason"]
                for k in keep:
                    if k not in tl.columns:
                        tl[k] = None
                upsert(c, tl[keep].copy(), "lhb")
                got += len(tl)
            else:
                empty.append(d)
            time.sleep(0.2)
        if d in need_i:
            try:
                ti = pro.top_inst(trade_date=d)
            except Exception as exc:
                print(f"  lhb_inst {d}: {exc}")
                ti = None
            if ti is not None and len(ti):
                keep = ["trade_date", "ts_code", "exalter", "buy", "buy_rate",
                        "sell", "sell_rate", "net_buy", "side", "reason"]
                for k in keep:
                    if k not in ti.columns:
                        ti[k] = None
                upsert(c, ti[keep].copy(), "lhb_inst")
                goti += len(ti)
            time.sleep(0.2)
        c.commit()
    print(f"  lhb: +{got} 行 / 席位 +{goti} 行（{len(need)} 天，空 {empty}）")


def pull_margin(pro, c, start, end):
    df = pro.margin(start_date=start, end_date=end)
    if df is None or not len(df):
        print("  margin: 空")
        return
    df = df[df.exchange_id.isin(["SSE", "SZSE"])]
    g = df.groupby("trade_date").agg(rzrqye=("rzrqye", "sum"),
                                     rzmre=("rzmre", "sum"),
                                     n=("rzrqye", "size"))
    drop = g.index[g.n < 2].tolist()          # 单交易所 → 数据未出全，丢弃
    g = g[g.n >= 2].reset_index()[["trade_date", "rzrqye", "rzmre"]]
    # 只 upsert 本次拿到「两个交易所都出全」的日期；不要把 start 之后已有数据整段删掉，
    # 否则某天只披露了单边（被丢弃）时，会把原来已完整的那一天一起删没。
    upsert(c, g, "mg")
    print(f"  margin: +{len(g)} 天" + (f"，丢弃未出全 {drop}" if drop else ""))


# ---------------- 估值 / 国债 / 宽基 ETF ----------------
# 科创板：588000/588080/588060（科创50 成交额前三）+ 588220（科创100 龙头）
NT_ETF = ["510300.SH", "510310.SH", "510330.SH", "159919.SZ",
          "510050.SH", "510500.SH",
          "512100.SH", "159845.SZ", "560010.SH", "159629.SZ",
          "159915.SZ",
          "588000.SH", "588080.SH", "588060.SH", "588220.SH"]


def pull_hs_pe(pro, c, start, end):
    """沪深300 估值：index_dailybasic 单次约 1400 行，按 8 年切段拉"""
    y0 = int(start[:4])
    y1 = int(end[:4])
    n = 0
    for a in range(y0, y1 + 1, 8):
        s = f"{a}0101" if a > y0 else start
        e = f"{min(a + 7, y1)}1231" if a + 7 < y1 else end
        df = pro.index_dailybasic(ts_code="000300.SH", start_date=s, end_date=e,
                                  fields="trade_date,pe,pe_ttm,pb")
        if df is None or not len(df):
            continue
        upsert(c, df, "hs_pe")
        n += len(df)
        time.sleep(0.2)
    print(f"  hs_pe: +{n} 行")


def pull_bond(c, start, end):
    """10 年期国债收益率（akshare / 东方财富中债曲线）"""
    try:
        import akshare as ak
    except Exception as e:
        print(f"  bond: akshare 不可用（{e}），跳过")
        return
    df = ak.bond_zh_us_rate(start_date=start)
    df = df[["日期", "中国国债收益率10年"]].dropna()
    df.columns = ["trade_date", "y10"]
    df["trade_date"] = pd.to_datetime(df["trade_date"]).dt.strftime("%Y%m%d")
    df = df[(df.trade_date >= start) & (df.trade_date <= end)]
    upsert(c, df, "bond")
    print(f"  bond: +{len(df)} 行, 最新 {df.trade_date.max() if len(df) else '—'}")


def pull_etf(c, start, end):
    """国家队常驻宽基 ETF 的成交额：直接读本地 K 线库，不联网"""
    k = sqlite3.connect(f"file:{KLINE_DB}?mode=ro", uri=True)
    q = (f"SELECT ts_code, trade_date, close, amount FROM etf_daily "
         f"WHERE ts_code IN ({','.join('?' * len(NT_ETF))}) AND trade_date>=? AND trade_date<=?")
    df = pd.read_sql(q, k, params=[*NT_ETF, start, end])
    k.close()
    if not len(df):
        print("  etf: 空")
        return
    upsert(c, df, "etf")
    print(f"  etf: +{len(df)} 行, 最新 {df.trade_date.max()}")


def pull_idx_ohlc(pro, c, start, end):
    """上证指数日 K（开高低收 + 成交量额），给首屏 K 线图用"""
    try:
        df = pro.index_daily(ts_code="000001.SH", start_date=start, end_date=end)
    except Exception as e:
        print(f"  idx_ohlc: 跳过（{e}）")
        return
    if df is None or not len(df):
        print("  idx_ohlc: 空")
        return
    df = df[["trade_date", "open", "high", "low", "close", "vol", "amount"]].copy()
    df = df.sort_values("trade_date")
    upsert(c, df, "idx_ohlc")
    print(f"  idx_ohlc: +{len(df)} 行")


def pull_share(pro, c, start, end):
    """ETF 份额（万份）——份额变动 × 净值 = 净申赎，是托底/撤退最硬的证据"""
    n = 0
    y0, y1 = int(start[:4]), int(end[:4])
    for code in NT_ETF:
        for a in range(y0, y1 + 1):
            s = start if a == y0 else f"{a}0101"
            e = end if a == y1 else f"{a}1231"
            df = pro.fund_share(ts_code=code, start_date=s, end_date=e)
            if df is None or not len(df):
                continue
            df = df[["ts_code", "trade_date", "fd_share"]].copy()
            df["fd_share"] = df.fd_share.astype(float)
            upsert(c, df, "etf_share")
            n += len(df)
            time.sleep(0.15)
    print(f"  etf_share: +{n} 行")


def pull_flow(pro, c, days):
    """个股主力净流入（东财）按申万一级聚合 → ind_flow（亿元）"""
    if not days:
        return
    mem = pd.read_sql("SELECT ts_code, l1_code FROM sw_member", c)
    mem = mem.dropna(subset=["l1_code"])
    n = 0
    for d in days:
        try:
            df = pro.moneyflow_dc(trade_date=d)
        except Exception as e:                 # 接口挂掉时保住已有的历史，别先删后抓
            print(f"  ind_flow {d}: 跳过（{e}）")
            continue
        if df is None or not len(df):
            continue
        df = df[["ts_code", "net_amount"]].merge(mem, on="ts_code", how="inner")
        g = df.groupby("l1_code")["net_amount"].sum().reset_index()
        g["trade_date"] = d
        g["net_yi"] = g.net_amount / 1e4          # 万元 → 亿元
        c.execute("DELETE FROM ind_flow WHERE trade_date=?", (d,))   # 数据到手才删这一天
        upsert(c, g[["trade_date", "l1_code", "net_yi"]], "ind_flow")
        n += len(g)
        time.sleep(0.2)
    print(f"  ind_flow: +{n} 行 ({len(days)} 天)")


def l1_codes(pro, c):
    """申万一级 31 个行业代码 + 成分映射，写入本地表"""
    v = c.execute("SELECT v FROM meta WHERE k='l1_codes'").fetchone()
    n_mem = c.execute("SELECT COUNT(*) FROM sw_member").fetchone()[0]
    if v and n_mem > 4000:
        return v[0].split(",")
    df = pro.index_member_all(is_new="Y")
    codes = sorted(df.l1_code.dropna().unique().tolist())
    c.execute("INSERT OR REPLACE INTO meta VALUES('l1_codes',?)", (",".join(codes),))
    c.execute("INSERT OR REPLACE INTO meta VALUES('l1_names',?)",
              (",".join(f"{r.l1_code}:{r.l1_name}" for r in
                        df[["l1_code", "l1_name"]].drop_duplicates().itertuples()),))
    mm = df[["ts_code", "l1_code", "l1_name", "name"]].dropna(subset=["l1_code"])
    mm.to_sql("sw_member", c, if_exists="replace", index=False)
    c.commit()
    print(f"  申万一级: {len(codes)} 个, 成分 {len(mm)} 只")
    return codes


def missing_days(c, table, have_dates, need_dates):
    return [d for d in need_dates if d not in have_dates]


def run(full=False):
    pro = get_pro()
    c = conn()
    today = pd.Timestamp.now().strftime("%Y%m%d")

    # 1) 目标交易日 = 本地K线的交易日
    all_days = trade_days(c, "20180101", today)
    print(f"交易日历 {all_days[0]} → {all_days[-1]} 共 {len(all_days)} 天")

    # 2) 申万一级代码
    l1 = l1_codes(pro, c)

    # 3) basic_fill / limit_fill 缺口
    have_b = set(r[0] for r in c.execute("SELECT DISTINCT trade_date FROM basic_fill"))
    if full:
        have_b = set()
        c.execute("DELETE FROM basic_fill")
    need_b = [d for d in all_days if d not in have_b]
    # 只补 daily_basic.db 里没有的日子
    bmax = pd.read_sql("SELECT MAX(trade_date) m FROM daily_basic",
                       sqlite3.connect(f"file:{BASIC_DB}?mode=ro", uri=True)).m[0]
    need_b = [d for d in need_b if d > bmax]
    print(f"basic 缺口 {len(need_b)} 天: {need_b[:8]}")
    pull_daily_basic(pro, c, need_b)
    c.commit()

    have_l = set(r[0] for r in c.execute("SELECT DISTINCT trade_date FROM limit_fill"))
    if full:
        have_l = set()
        c.execute("DELETE FROM limit_fill")
    lmax = pd.read_sql("SELECT MAX(trade_date) m FROM stk_limit",
                       sqlite3.connect(f"file:{LIMIT_DB}?mode=ro", uri=True)).m[0]
    need_l = [d for d in all_days if d not in have_l and d > lmax]
    print(f"limit 缺口 {len(need_l)} 天: {need_l[:8]}")
    pull_stk_limit(pro, c, need_l)
    c.commit()

    # 4) 指数：从 20230101 起补
    imax = None if full else max_in(c, "idx")
    start = "20230101" if (full or not imax) else imax
    if full:
        c.execute("DELETE FROM idx")
    pull_idx(pro, c, start, today)
    c.commit()

    # 4b) 上证指数日 K：首屏 K 线图用
    omax = None if full else max_in(c, "idx_ohlc")
    if full:
        c.execute("DELETE FROM idx_ohlc")
    pull_idx_ohlc(pro, c, "20240101" if (full or not omax) else omax, today)
    c.commit()

    # 5) 申万行业指数：sw_daily 有行数上限，仅留最近若干日作交叉校验；
    #    行业热度由 build.py 用 sw_member + 个股面板自行聚合
    smax = None if full else max_in(c, "sw")
    if full:
        c.execute("DELETE FROM sw")
    if not smax:
        pull_sw(pro, c, "20260101", today, l1)
        c.commit()

    # 6) 两融：20230101 起
    mmax = None if full else max_in(c, "mg")
    mstart = "20230101" if (full or not mmax) else mmax
    if full:
        c.execute("DELETE FROM mg")
    pull_margin(pro, c, mstart, today)
    c.commit()

    # 去重（append 可能重复）
    for t, k in (("basic_fill", "ts_code,trade_date"), ("limit_fill", "ts_code,trade_date"),
                 ("idx", "trade_date,ts_code"), ("sw", "trade_date,l1_code"),
                 ("mg", "trade_date")):
        c.execute(f"DELETE FROM {t} WHERE rowid NOT IN (SELECT MIN(rowid) FROM {t} GROUP BY {k})")
    c.commit()

    # 7) 沪深300 估值：全历史，供 PE 分位
    hmax = None if full else max_in(c, "hs_pe")
    if full:
        c.execute("DELETE FROM hs_pe")
    pull_hs_pe(pro, c, "20050101" if (full or not hmax) else hmax, today)
    c.commit()

    # 8) 10 年国债收益率：2020 起，供股债性价比
    bmax = None if full else max_in(c, "bond")
    if full:
        c.execute("DELETE FROM bond")
    pull_bond(c, "20200101" if (full or not bmax) else bmax, today)
    c.commit()

    # 9) 国家队宽基 ETF 成交额：读本地库，近 3 年
    emax = None if full else max_in(c, "etf")
    if full:
        c.execute("DELETE FROM etf")
    pull_etf(c, "20220101" if (full or not emax) else emax, today)
    c.commit()

    # 10) ETF 份额：2023 起（份额变动 = 净申赎）
    smax2 = None if full else max_in(c, "etf_share")
    if full:
        c.execute("DELETE FROM etf_share")
    pull_share(pro, c, "20230101" if (full or not smax2) else smax2, today)
    c.commit()

    # 11) 板块资金流：滚动 30 个交易日 + 补历史缺口（接口挂掉的日子自动补回）
    flow_days = all_days[-30:]
    if full:
        c.execute("DELETE FROM ind_flow")
    fmax = c.execute("SELECT MAX(trade_date) FROM ind_flow").fetchone()[0]
    if fmax and not full:
        gap = [d for d in all_days if d > fmax]
        if gap:
            flow_days = sorted(set(flow_days) | set(gap))
            print(f"  ind_flow 补缺口 {len(gap)} 天：{gap[0]} → {gap[-1]}")
    pull_flow(pro, c, flow_days)
    c.commit()

    # 12) 短线复盘：近 12 个交易日的申万一级日线 + 涨停清单
    rev_days = [d for d in all_days if d >= "20260101"][-12:]
    if full:
        c.execute("DELETE FROM limit_d")
    pull_sw_day(pro, c, rev_days, l1)
    pull_limit_d(pro, c, rev_days)
    pull_kpl(pro, c, rev_days)
    pull_mfdc(pro, c, rev_days)
    if full:
        c.execute("DELETE FROM lhb")
        c.execute("DELETE FROM lhb_inst")
    pull_lhb(pro, c, rev_days)
    c.commit()

    for t in ("basic_fill", "limit_fill", "idx", "sw", "mg", "hs_pe", "bond", "etf",
              "etf_share", "ind_flow", "limit_d", "kpl", "mfdc", "lhb", "lhb_inst"):
        n = c.execute(f"SELECT COUNT(*) FROM {t}").fetchone()[0]
        mx = c.execute(f"SELECT MAX(trade_date) FROM {t}").fetchone()[0]
        print(f"  {t}: {n} 行, 最新 {mx}")
    c.close()


if __name__ == "__main__":
    run(full="--full" in sys.argv)

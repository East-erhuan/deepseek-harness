#!/usr/bin/env python3
"""
全市场威科夫阶段选股 - 一键脚本（数据源：本地 SQLite 数据库）
用法:
  run.py                      # 从 local_kline.db 读数据 → 分类 → 生成HTML
  run.py --date 20260820      # 指定基准日
  run.py --out "E:/..."   # 指定输出目录
  run.py --db /path/db        # 指定数据库路径（默认 E:/HERMES DOC/quant/local_kline.db）
  run.py --fetch              # 不用库，重新拉全市场数据到 /tmp 缓存（fallback）
"""
import os, sys, time, glob, csv, argparse, datetime, sqlite3
import pandas as pd
import numpy as np

DB_DEFAULT = "E:/HERMES DOC/quant/local_kline.db"
CACHE = "/tmp/wyckoff_all"

TOKEN = os.environ.get("TUSHARE_TOKEN", "")
if not TOKEN:
    for p in [os.path.expanduser("~/.tushare_token"), os.path.expanduser("~/tushare_token.txt")]:
        if os.path.exists(p):
            TOKEN = open(p).read().strip(); break
import tushare as ts
pro = ts.pro_api(TOKEN) if TOKEN else None

# ============ 数据源 1：本地 SQLite（推荐，快，前复权价） ============
def load_from_db(db_path):
    """从 local_kline.db 读 daily + adj_factor，计算前复权价"""
    t0 = time.time()
    conn = sqlite3.connect(db_path)
    df = pd.read_sql_query(
        "SELECT ts_code, trade_date, open, high, low, close, vol FROM daily", conn)
    adj = pd.read_sql_query(
        "SELECT ts_code, trade_date, adj_factor FROM adj_factor", conn)
    conn.close()

    df = df.merge(adj, on=["ts_code", "trade_date"], how="left")
    # 前复权：以每只股票最新交易日的 adj_factor 为基准
    df = df.sort_values(["ts_code", "trade_date"]).reset_index(drop=True)
    g = df.groupby("ts_code", sort=False)
    latest_adj = g["adj_factor"].transform("last")
    df["adj_factor"] = df["adj_factor"].fillna(1.0)
    df["latest_adj"] = latest_adj.fillna(1.0)
    ratio = df["adj_factor"] / df["latest_adj"]
    for col in ["open", "high", "low", "close"]:
        df[col] = df[col] * ratio

    # 计算 pre_close（前复权后按股票分组的前收盘）和 pct_chg
    df["pre_close"] = g["close"].shift(1)
    df["pct_chg"] = (df["close"] / df["pre_close"] - 1) * 100
    df["trade_date"] = df["trade_date"].astype(str)
    print(f"从 SQLite 读取 {len(df)}行, {df['ts_code'].nunique()}只 (前复权), 耗时{time.time()-t0:.0f}s", flush=True)
    return df

# ============ 数据源 2：Tushare 横截面拉取（fallback） ============
def fetch_all(end_date="20260820"):
    if pro is None:
        print("无 TUSHARE_TOKEN，无法拉取"); sys.exit(1)
    os.makedirs(CACHE, exist_ok=True)
    cal = pro.trade_cal(start_date="20230101", end_date=end_date, is_open="1")
    trade_dates = sorted(cal["cal_date"].tolist())
    print(f"交易日数: {len(trade_dates)}", flush=True)
    fields = "ts_code,trade_date,open,high,low,close,pre_close,pct_chg,vol"
    cur_year, f, writer = None, None, None
    total_rows = 0
    t0 = time.time()
    for i, d in enumerate(trade_dates):
        y = d[:4]
        if y != cur_year:
            if f: f.close()
            cur_year = y
            f = open(f"{CACHE}/daily_{y}.csv", "w", newline="")
            writer = csv.writer(f)
            writer.writerow(fields.split(","))
        try:
            df = pro.daily(trade_date=d, fields=fields)
            if df is not None and not df.empty:
                writer.writerows(df[fields.split(",")].values.tolist())
                total_rows += len(df)
        except Exception:
            time.sleep(1)
        if (i+1) % 100 == 0:
            print(f"  进度 {i+1}/{len(trade_dates)} 累计{total_rows}行 耗时{time.time()-t0:.0f}s", flush=True)
        time.sleep(0.05)
    if f: f.close()
    print(f"拉取完成: {total_rows}行, 耗时{time.time()-t0:.0f}s", flush=True)

def load_from_cache():
    files = sorted(glob.glob(f"{CACHE}/daily_*.csv"))
    df = pd.concat([pd.read_csv(f) for f in files], ignore_index=True)
    df = df.drop_duplicates(subset=["ts_code", "trade_date"])
    df["trade_date"] = df["trade_date"].astype(str)
    df["pct_chg"] = df["pct_chg"].fillna(0)
    print(f"从缓存读取 {len(df)}行, {df['ts_code'].nunique()}只", flush=True)
    return df

# ============ 分类 ============
def classify(df, end_date="20260820"):
    t0 = time.time()
    if pro is None:
        print("无 TUSHARE_TOKEN，无法查名称/市值，仅按代码分类"); sys.exit(1)

    basic = pro.stock_basic(fields="ts_code,symbol,name,industry,list_status")
    basic = basic[~basic["ts_code"].str.endswith(".BJ")]
    basic = basic[~basic["name"].str.contains("ST|退", na=False)]
    db = pro.daily_basic(trade_date=end_date, fields="ts_code,close,total_mv")
    db = db[(db["total_mv"] >= 100000) & (db["close"] >= 2)]
    pool = set(basic["ts_code"]) & set(db["ts_code"])
    name_map = dict(zip(basic["ts_code"], basic["name"]))
    ind_map = dict(zip(basic["ts_code"], basic["industry"]))
    print(f"候选池 {len(pool)}只", flush=True)

    df = df[df["ts_code"].isin(pool)].copy()
    df = df.sort_values(["ts_code", "trade_date"]).reset_index(drop=True)

    g = df.groupby("ts_code", sort=False)
    df["vol_ma20"] = g["vol"].transform(lambda x: x.rolling(20, min_periods=5).mean())
    df["vr"] = df["vol"] / df["vol_ma20"]
    df["ma20"] = g["close"].transform(lambda x: x.rolling(20, min_periods=5).mean())
    df["ma60"] = g["close"].transform(lambda x: x.rolling(60, min_periods=5).mean())
    df["upper_shadow"] = (df["high"] - df[["open", "close"]].max(axis=1)) / df["close"] * 100
    df["lower_shadow"] = (df[["open", "close"]].min(axis=1) - df["low"]) / df["close"] * 100
    df["pct"] = df["pct_chg"]
    df["hi20_prev"] = g["high"].transform(lambda x: x.rolling(20, min_periods=5).max().shift(1))
    df["lo20_prev"] = g["low"].transform(lambda x: x.rolling(20, min_periods=5).min().shift(1))
    df["lo30_prev3"] = g["low"].transform(lambda x: x.rolling(30, min_periods=5).min().shift(3))

    df["ev_SC"] = (df["vr"] > 1.8) & (df["pct"] < -4) & (df["lower_shadow"] > 2.5)
    df["ev_BC"] = (df["vr"] > 1.6) & (df["pct"] > 5) & (df["upper_shadow"] > 2.5)
    df["ev_SOS"] = (df["vr"] > 2.0) & (df["pct"] > 4) & (df["close"] > df["hi20_prev"] * 1.005)
    df["ev_SOW"] = (df["vr"] > 1.5) & (df["pct"] < -4) & (df["close"] < df["lo20_prev"] * 0.995)
    df["ev_Test"] = (df["vr"] < 0.7) & (df["pct"] > -2.5) & (df["pct"] < 0.5) & \
                    ((df["close"] - df["lo30_prev3"]).abs() / df["lo30_prev3"] < 0.02)
    df["_seq"] = g.cumcount(ascending=False)
    df["_in60"] = df["_seq"] < 60

    def agg_one(grp):
        grp = grp.sort_values("trade_date")
        cur = grp["close"].iloc[-1]
        n = len(grp)
        ath = grp["high"].max(); atl = grp["low"].min()
        ath_idx = grp["high"].idxmax(); ath_date = grp.loc[ath_idx, "trade_date"]
        gain_from_atl = (cur / atl - 1) * 100 if atl > 0 else 0
        ret_from_ath = (cur / ath - 1) * 100 if ath > 0 else 0
        tail60 = grp.tail(60)
        hi60 = tail60["high"].max(); lo60 = tail60["low"].min()
        pos60 = (cur - lo60) / (hi60 - lo60) * 100 if hi60 > lo60 else 50
        ret_from_lo60 = (cur / lo60 - 1) * 100 if lo60 > 0 else 0
        lo60_idx = tail60["low"].idxmin()
        days_since_low = len(grp) - grp.index.get_loc(lo60_idx) - 1
        ret60 = (cur / grp["close"].iloc[-61] - 1) * 100 if n > 61 else 0
        ma20 = grp["ma20"].iloc[-1]; ma60 = grp["ma60"].iloc[-1]
        trend_up = cur > ma20 > ma60; trend_down = cur < ma20 < ma60
        last_vr10 = grp["vr"].tail(10).mean()
        tail = grp.tail(60)
        recent_sc = tail["ev_SC"].any(); recent_bc = tail["ev_BC"].any()
        recent_sos = tail["ev_SOS"].any(); recent_sow = tail["ev_SOW"].any()
        recent_test = tail["ev_Test"].any(); any_sow = grp["ev_SOW"].any()
        def last_date(col, full=False):
            src = grp if full else tail
            hit = src[src[col]]
            return hit["trade_date"].iloc[-1] if len(hit) else ""
        return pd.Series({
            "cur": cur, "ath": ath, "atl": atl, "ath_date": ath_date,
            "gain_from_atl": gain_from_atl, "ret_from_ath": ret_from_ath,
            "hi60": hi60, "lo60": lo60, "pos60": pos60,
            "ret_from_lo60": ret_from_lo60, "days_since_low": days_since_low,
            "ret60": ret60, "trend_up": trend_up, "trend_down": trend_down,
            "last_vr10": last_vr10,
            "recent_sc": recent_sc, "recent_bc": recent_bc, "recent_sos": recent_sos,
            "recent_sow": recent_sow, "recent_test": recent_test, "any_sow": any_sow,
            "last_sc_date": last_date("ev_SC"), "last_bc_date": last_date("ev_BC"),
            "last_sow_date": last_date("ev_SOW"), "any_sow_date": last_date("ev_SOW", True),
        })

    agg = df.groupby("ts_code", sort=False).apply(agg_one, include_groups=False)

    def classify_row(r):
        is_long_bull = r["gain_from_atl"] > 100
        if is_long_bull:
            if r["ret_from_ath"] <= -30:
                if r["recent_sow"] or (r["any_sow"] and r["trend_down"]):
                    stage, sub, conf = "markdown", "early", 0.65
                    ev = [f"长牛股(涨{r['gain_from_atl']:.0f}%)，距历史最高{r['ret_from_ath']:.1f}%", f"近60日SOW破位({r['last_sow_date']})"]
                else:
                    stage, sub, conf = "markdown", "early", 0.55
                    ev = [f"长牛股(涨{r['gain_from_atl']:.0f}%)，距历史最高{r['ret_from_ath']:.1f}%", "高位深回撤观察是否SOW"]
            elif r["ret_from_ath"] <= -15:
                if r["recent_bc"] or (r["pos60"] > 55 and not r["trend_up"]):
                    stage, sub, conf = "distribution", "mid", 0.55
                    ev = [f"长牛股(涨{r['gain_from_atl']:.0f}%)，距最高{r['ret_from_ath']:.1f}%", "高位回调警惕派发"]
                else:
                    stage, sub, conf = "markup", "late", 0.55
                    ev = [f"长牛股(涨{r['gain_from_atl']:.0f}%)，距最高{r['ret_from_ath']:.1f}%", "拉升后期高位震荡"]
            else:
                if r["recent_bc"] and r["pos60"] > 55:
                    stage, sub, conf = "distribution", "early", 0.6
                    ev = [f"长牛股(涨{r['gain_from_atl']:.0f}%)，距最高{r['ret_from_ath']:.1f}%", f"BC({r['last_bc_date']})高位放量"]
                else:
                    stage, sub, conf = "markup", "late", 0.55
                    ev = [f"长牛股(涨{r['gain_from_atl']:.0f}%)，距最高{r['ret_from_ath']:.1f}%", "高位运行"]
        else:
            if r["ret_from_ath"] < -35:
                if r["recent_sc"] or (r["pos60"] < 35 and r["ret_from_lo60"] > 3):
                    if r["days_since_low"] < 20:
                        stage, sub, conf = "markdown", "late", 0.55
                        ev = [f"距历史最高{r['ret_from_ath']:.1f}%", f"低位仅{r['days_since_low']}日(<1月)待确认", f"低位反弹{r['ret_from_lo60']:+.1f}%"]
                    else:
                        if r["pos60"] >= 55:
                            stage, sub, conf = "accumulation", "late", 0.6
                            ev = [f"距历史最高{r['ret_from_ath']:.1f}%", f"低位横盘{r['days_since_low']}日已构建区间", f"价格上攻至{r['pos60']:.0f}%位置，接近突破(SOS前夜)"]
                        elif r["pos60"] >= 35:
                            stage, sub, conf = "accumulation", "mid", 0.6
                            ev = [f"距历史最高{r['ret_from_ath']:.1f}%", f"低位横盘{r['days_since_low']}日区间中部震荡", (f"SC({r['last_sc_date']})" if r["recent_sc"] else "缩量震荡")]
                        else:
                            stage, sub, conf = "accumulation", "early", 0.65
                            ev = [f"距历史最高{r['ret_from_ath']:.1f}%", f"低位{r['days_since_low']}日区间下部", (f"SC({r['last_sc_date']})" if r["recent_sc"] else f"低位反弹{r['ret_from_lo60']:+.1f}%")]
                elif r["ret_from_lo60"] > 25:
                    stage, sub, conf = "markdown", "bounce", 0.55
                    ev = [f"深回撤{r['ret_from_ath']:.1f}%后强反弹{r['ret_from_lo60']:+.1f}%", f"低位{r['days_since_low']}日看能否站稳"]
                elif r["pos60"] < 30 and r["ret_from_lo60"] > 0 and r["last_vr10"] < 1.0:
                    stage, sub, conf = "accumulation", "mid", 0.55
                    ev = [f"低位{r['pos60']:.0f}%缩量企稳", f"距最高{r['ret_from_ath']:.1f}%需Test/Spring确认"]
                else:
                    stage, sub, conf = "markdown", "mid", 0.6
                    ev = [f"深回撤{r['ret_from_ath']:.1f}%", f"60日{r['ret60']:.1f}%未见SC"]
            elif r["ret_from_ath"] < -15:
                if r["pos60"] < 25 and r["trend_down"]:
                    stage, sub, conf = "markdown", "late", 0.55
                    ev = [f"位置{r['pos60']:.0f}%低位但趋势向下", f"距最高{r['ret_from_ath']:.1f}%等SC企稳"]
                elif r["any_sow"] and r["trend_up"]:
                    stage, sub, conf = "markdown", "bounce", 0.6
                    ev = [f"历史SOW({r['any_sow_date']})后反弹", f"位置{r['pos60']:.0f}%放量滞涨则LPSY"]
                elif r["recent_sow"] or (r["trend_down"] and not r["recent_bc"]):
                    if r["any_sow"] and r["trend_down"]:
                        stage, sub, conf = "markdown", "mid", 0.65
                        ev = [f"距最高{r['ret_from_ath']:.1f}%趋势向下", f"SOW({r['any_sow_date']})"]
                    else:
                        stage, sub, conf = "distribution", "late", 0.6
                        ev = [f"距最高{r['ret_from_ath']:.1f}%破位迹象"]
                elif r["recent_bc"] and not r["trend_up"]:
                    stage, sub, conf = "markdown", "mid", 0.6
                    ev = [f"下跌中反弹BC({r['last_bc_date']})", f"距最高{r['ret_from_ath']:.1f}%反弹非反转"]
                elif r["trend_up"]:
                    stage, sub, conf = "markup", "mid", 0.6
                    ev = [f"趋势向上距最高{r['ret_from_ath']:.1f}%", f"位置{r['pos60']:.0f}%"]
                else:
                    stage, sub, conf = "distribution", "mid", 0.6
                    ev = [f"距最高{r['ret_from_ath']:.1f}%高位滞涨", "警惕UTAD"]
            else:
                if r["recent_bc"] and (r["pos60"] > 55 or r["ret_from_ath"] > -8):
                    if r["trend_up"] and r["ret60"] > 5:
                        stage, sub, conf = "markup", "late", 0.55
                        ev = [f"加速赶顶60日{r['ret60']:.1f}%位置{r['pos60']:.0f}%", f"BC({r['last_bc_date']})"]
                    else:
                        stage, sub, conf = "distribution", "early", 0.65
                        ev = [f"BC({r['last_bc_date']})", f"距最高{r['ret_from_ath']:.1f}%量价背离"]
                elif r["recent_sos"]:
                    stage, sub, conf = "markup", "early", 0.65
                    ev = [f"近60日SOS突破", f"位置{r['pos60']:.0f}%"]
                elif r["recent_test"]:
                    stage, sub, conf = "markup", "mid", 0.55
                    ev = [f"近60日Test缩量回踩", f"距最高{r['ret_from_ath']:.1f}%"]
                elif r["pos60"] > 70 and r["trend_up"]:
                    stage, sub, conf = "markup", "late", 0.55
                    ev = [f"高位{r['pos60']:.0f}%趋势向上", "观察量价"]
                elif r["pos60"] < 35:
                    stage, sub, conf = "accumulation", "late", 0.5
                    ev = [f"位置{r['pos60']:.0f}%但距最高{r['ret_from_ath']:.1f}%", "区间构建"]
                else:
                    stage, sub, conf = "markup", "mid", 0.55
                    ev = [f"距最高{r['ret_from_ath']:.1f}%位置{r['pos60']:.0f}%", "趋势中"]
        zh = {
            ("accumulation","early"):"吸筹早期", ("accumulation","mid"):"吸筹中期", ("accumulation","late"):"吸筹末期",
            ("markup","early"):"拉升早期", ("markup","mid"):"拉升中期", ("markup","late"):"拉升末期",
            ("distribution","early"):"派发早期", ("distribution","mid"):"派发中期", ("distribution","late"):"派发晚期",
            ("markdown","early"):"下跌初期", ("markdown","mid"):"下跌中继", ("markdown","late"):"下跌末期", ("markdown","bounce"):"下跌反弹",
        }
        return pd.Series({"stage": stage, "sub": sub, "stage_zh": zh.get((stage,sub), f"{stage}/{sub}"), "conf": conf, "ev": ev})

    res = agg.apply(classify_row, axis=1)
    agg = pd.concat([agg, res], axis=1)
    agg["ts_code"] = agg.index
    agg["name"] = agg["ts_code"].map(name_map)
    agg["industry"] = agg["ts_code"].map(ind_map)

    priority = {"吸筹末期":0, "拉升早期":1, "吸筹中期":2, "吸筹早期":3,
                "拉升中期":4, "拉升末期":5, "派发早期":6, "派发中期":7, "派发晚期":8,
                "下跌反弹":9, "下跌末期":10, "下跌初期":11, "下跌中继":12}
    agg["pri"] = agg["stage_zh"].map(lambda x: priority.get(x, 99))
    agg = agg.sort_values(["pri", "gain_from_atl"], ascending=[True, False]).reset_index(drop=True)
    os.makedirs(CACHE, exist_ok=True)  # 走 SQLite 读取路径时下载函数的 makedirs 不会执行, 此处补建
    agg.to_json(f"{CACHE}/result.json", orient="records", force_ascii=False)
    print(f"分类完成 {len(agg)}只, 耗时{time.time()-t0:.0f}s", flush=True)
    print("\n阶段分布:\n" + agg["stage_zh"].value_counts().to_string(), flush=True)
    return agg

# ============ 生成 HTML ============
def gen_html(agg, end_date="20260820", out_dir="E:/HERMES DOC/01_投资分析/"):
    priority = {"吸筹末期":0, "拉升早期":1, "吸筹中期":2, "吸筹早期":3,
                "拉升中期":4, "拉升末期":5, "派发早期":6, "派发中期":7, "派发晚期":8,
                "下跌反弹":9, "下跌末期":10, "下跌初期":11, "下跌中继":12}
    agg = agg.sort_values(["pri", "gain_from_atl"], ascending=[True, False])
    color = {
        "吸筹末期":"#d5f5e3","吸筹中期":"#eef7f0","吸筹早期":"#eef7f0",
        "拉升早期":"#fef9e7","拉升中期":"#fef9e7","拉升末期":"#fef9e7",
        "派发早期":"#fdecea","派发中期":"#fdecea","派发晚期":"#fdecea",
        "下跌反弹":"#f4ecf7","下跌末期":"#f4ecf7","下跌初期":"#f4ecf7","下跌中继":"#f4ecf7",
    }
    OPPORTUNITY = {"吸筹末期", "拉升早期", "吸筹中期", "吸筹早期"}
    recs = agg.to_dict("records")
    groups = {}
    for x in recs:
        groups.setdefault(x["stage_zh"], []).append(x)
    total = len(recs)
    oppo = [x for x in recs if x["stage_zh"] in OPPORTUNITY]
    long_bull = sum(1 for x in recs if (x.get("gain_from_atl") or 0) > 100)

    def fp(v):
        try: return f"{v:.2f}"
        except: return str(v)

    rows = []
    for stage, items in groups.items():
        tag = "机会区" if stage in OPPORTUNITY else ""
        rows.append(f'<tr class="grp" style="background:{color[stage]};"><td colspan="6"><strong>{stage}</strong>（{len(items)}只）{tag}</td></tr>')
        for x in items:
            ev = "；".join(x.get("ev") or []) if x.get("ev") else ""
            gain = x.get("gain_from_atl") or 0
            ret = x.get("ret_from_ath") or 0
            rows.append(
                f'<tr><td>{x["ts_code"][:6]}</td><td>{x.get("name","")}</td><td>{x.get("industry","")}</td>'
                f'<td>{fp(x.get("cur"))}</td>'
                f'<td>长周期 {fp(x.get("atl"))}~{fp(x.get("ath"))}<br>涨 {gain:.0f}% · 距最高 {ret:.1f}%</td>'
                f'<td style="font-size:12px;color:#444;">{ev}</td></tr>')

    now = datetime.datetime.now().strftime("%Y-%m-%d %H:%M")
    html = f'''<!DOCTYPE html>
<html lang="zh-CN"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>A股威科夫阶段选股报告 · {end_date}</title>
<style>
:root {{ --ink:#1a1a2e; --bg:#f7f5f0; --card:#fff; --line:#e5e2d8; --acc:#b3541e; --bull:#1e7d4f; }}
* {{ margin:0; padding:0; box-sizing:border-box; }}
body {{ font-family:"PingFang SC","Microsoft YaHei",sans-serif; background:var(--bg); color:var(--ink); line-height:1.6; font-size:14px; }}
.wrap {{ max-width:1100px; margin:0 auto; padding:32px 20px 60px; }}
header.hero {{ background:linear-gradient(135deg,#1a1a2e,#2d2d4a); color:#fff; border-radius:14px; padding:28px 30px; margin-bottom:24px; }}
header.hero h1 {{ font-size:24px; margin-bottom:6px; }}
header.hero p {{ color:#c9c9dd; font-size:13px; }}
.kpis {{ display:grid; grid-template-columns:repeat(auto-fit,minmax(150px,1fr)); gap:10px; margin:16px 0 24px; }}
.kpi {{ background:var(--card); border:1px solid var(--line); border-radius:10px; padding:12px 14px; }}
.kpi .k {{ font-size:11px; color:#888; }} .kpi .v {{ font-size:20px; font-weight:700; margin-top:2px; }}
.kpi.oppo .v {{ color:var(--bull); }}
.note {{ background:#fdf6ec; border:1px solid #ecd9b8; border-radius:10px; padding:12px 16px; margin:14px 0; font-size:13px; }}
table {{ width:100%; border-collapse:collapse; background:var(--card); margin:10px 0; }}
th,td {{ border:1px solid var(--line); padding:7px 9px; text-align:left; vertical-align:top; }}
th {{ background:#f0ede4; font-size:13px; position:sticky; top:0; }}
tr.grp td {{ font-size:14px; }} tr:hover {{ background:#faf8f3; }}
footer {{ margin-top:32px; padding-top:14px; border-top:1px solid var(--line); color:#999; font-size:12px; }}
</style></head><body><div class="wrap">
<header class="hero"><h1>A股威科夫阶段选股报告</h1>
<p>筛选基准：{end_date} 收盘 · 排除 ST/退市/北交所/市值&lt;10亿/股价&lt;2元 · 数据 本地SQLite(2019至今) · 生成于 {now}</p></header>
<div class="kpis">
<div class="kpi"><div class="k">候选池</div><div class="v">{total}</div></div>
<div class="kpi oppo"><div class="k">机会区</div><div class="v">{len(oppo)}</div></div>
<div class="kpi"><div class="k">长牛股(涨1倍以上)</div><div class="v">{long_bull}</div></div></div>
<div class="note"><strong>排序规则：</strong>吸筹末期 &gt; 拉升早期 &gt; 吸筹中期 &gt; 吸筹早期 &gt; 其他。<strong>吸筹末期=即将突破(最优先)；拉升早期=SOS刚突破；吸筹中/早期=底部构建需等确认。</strong>阶段判定基于3年长周期（长牛股高位回撤归"下跌初期"而非吸筹）。</div>
<table><thead><tr><th>代码</th><th>名称</th><th>行业</th><th>现价</th><th>长周期区间/涨幅</th><th>威科夫证据</th></tr></thead><tbody>
{chr(10).join(rows)}
</tbody></table>
<footer>威科夫阶段是"倾向性判断"而非投资结论，吸筹早期/末期需 Test/Spring/SOS 信号确认。本报告用于研究，不构成投资建议。</footer>
</div></body></html>'''
    os.makedirs(out_dir, exist_ok=True)
    out = os.path.join(out_dir, f"A股威科夫阶段选股报告_{end_date}.html")
    open(out, "w", encoding="utf-8").write(html)
    print(f"HTML 已生成: {out}")
    print(f"候选池 {total} 只，机会区 {len(oppo)} 只，长牛股 {long_bull} 只")
    print("\n=== 机会区前20 ===")
    for x in oppo[:20]:
        print(f"{x['ts_code'][:6]} {x.get('name','')} [{x['stage_zh']}] {x.get('industry','')} 现价{x.get('cur')} 涨{x.get('gain_from_atl',0):.0f}%")

if __name__ == "__main__":
    ap = argparse.ArgumentParser(description="全市场威科夫阶段选股（SQLite 数据源）")
    ap.add_argument("--date", default="20260820", help="基准日")
    ap.add_argument("--out", default="E:/HERMES DOC/01_投资分析/", help="输出目录")
    ap.add_argument("--db", default=DB_DEFAULT, help="SQLite 数据库路径")
    ap.add_argument("--fetch", action="store_true", help="不用库，重新拉全市场到 /tmp 缓存")
    args = ap.parse_args()

    if args.fetch:
        fetch_all(args.date)
        df = load_from_cache()
    else:
        if os.path.exists(args.db):
            df = load_from_db(args.db)
        else:
            print(f"数据库不存在: {args.db}，尝试从缓存读...")
            df = load_from_cache()

    agg = classify(df, args.date)
    gen_html(agg, args.date, args.out)

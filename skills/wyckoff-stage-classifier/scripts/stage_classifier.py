#!/usr/bin/env python3
"""
威科夫阶段分类器 - 批量给A股代码标注威科夫阶段
用法:
  stage_classifier.py 688256
  stage_classifier.py 688256 002371 600346
  stage_classifier.py --file codes.txt
  stage_classifier.py 688256 --json
数据: Tushare 日线，3年（约750交易日），用于长周期结构判断
"""
import os, sys, json, time, argparse
import pandas as pd
import numpy as np

TOKEN = os.environ.get("TUSHARE_TOKEN", "")
if not TOKEN:
    for p in [os.path.expanduser("~/.tushare_token"), os.path.expanduser("~/tushare_token.txt")]:
        if os.path.exists(p):
            TOKEN = open(p).read().strip()
            break
if not TOKEN:
    print("NO_TOKEN: 请设置 TUSHARE_TOKEN 环境变量或 ~/.tushare_token"); sys.exit(1)

import tushare as ts
pro = ts.pro_api(TOKEN)

def fetch(code):
    """拉3年日线（长周期判断需要），返回 DataFrame"""
    suffix = "SH" if code.startswith("6") else "SZ"
    try:
        df = pro.daily(ts_code=f"{code}.{suffix}", start_date="20230101", end_date="20260820")
    except Exception:
        try:
            df = pro.daily(ts_code=f"{code}.{suffix}", start_date="20230101")
        except Exception as e:
            return None, str(e)
    if df is None or df.empty:
        return None, "EMPTY"
    df = df.sort_values("trade_date").reset_index(drop=True)
    df["date"] = pd.to_datetime(df["trade_date"], format="%Y%m%d")
    df["vr"] = df["vol"] / df["vol"].rolling(20).mean()          # 量比 vs 20日均量
    df["pct"] = (df["close"] - df["pre_close"]) / df["pre_close"] * 100
    df["upper_shadow"] = (df["high"] - df[["open", "close"]].max(axis=1)) / df["close"] * 100
    df["lower_shadow"] = (df[["open", "close"]].min(axis=1) - df["low"]) / df["close"] * 100
    return df, None

def detect_events(df, n):
    """近 n 日内检测关键事件，返回事件列表[(date, code, vr, pct, note)]"""
    events = []
    start = max(0, len(df) - n)
    for i in range(start, len(df)):
        r = df.loc[i]
        vr, pct, us, ls = r["vr"], r["pct"], r["upper_shadow"], r["lower_shadow"]
        close = r["close"]
        date = str(r["date"].date())
        if vr > 1.8 and pct < -4 and ls > 2.5:
            events.append((date, "SC", vr, pct, f"卖出高潮 放量{pct:.1f}% 长下影{ls:.1f}%"))
        elif vr > 1.6 and pct > 5 and us > 2.5:
            events.append((date, "BC", vr, pct, f"买入高潮 涨{pct:.1f}% 长上影{us:.1f}%"))
        elif vr > 2.0 and pct > 4:
            hi20 = df.loc[max(0, i-20):i-1, "high"].max() if i > 0 else 0
            if close > hi20 * 1.005:
                events.append((date, "SOS", vr, pct, f"强势征兆 放量突破20日高点 涨{pct:.1f}%"))
        elif vr > 1.5 and pct < -4:
            lo20 = df.loc[max(0, i-20):i-1, "low"].min() if i > 0 else 1e9
            if close < lo20 * 0.995:
                events.append((date, "SOW", vr, pct, f"弱势征兆 放量跌破20日低点 跌{pct:.1f}%"))
        elif vr < 0.7 and -2.5 < pct < 0.5:
            lo30 = df.loc[max(0, i-30):i-3, "low"].min() if i > 3 else 0
            if abs(close - lo30) / lo30 < 0.02:
                events.append((date, "Test", vr, pct, f"测试 缩量回踩支撑 vr={vr:.2f}"))
    return events

def classify(df):
    """核心判定：长周期结构 + 回撤深度 + 事件"""
    n = len(df)
    if n < 60:
        return {"stage": "unknown", "sub_stage": "", "stage_zh": "数据不足", "confidence": 0,
                "evidence": [f"仅{n}行数据"], "key_levels": {}}

    cur = df["close"].iloc[-1]

    # ===== 长周期（3年/全量） =====
    ath = df["high"].max()                      # 历史最高（3年）
    atl = df["low"].min()                       # 历史最低（3年）
    ath_idx = df["high"].idxmax()
    ath_date = df.loc[ath_idx, "date"]
    gain_from_atl = (cur / atl - 1) * 100       # 从历史最低涨幅
    ret_from_ath = (cur / ath - 1) * 100        # 从历史最高回撤
    longterm_pos = (cur - atl) / (ath - atl) * 100 if ath > atl else 50  # 长周期位置

    # ===== 短期（近60日） =====
    hi60 = df["high"].tail(60).max()
    lo60 = df["low"].tail(60).min()
    pos60 = (cur - lo60) / (hi60 - lo60) * 100 if hi60 > lo60 else 50
    ret_from_lo60 = (cur / lo60 - 1) * 100

    # 趋势
    ret60 = (cur / df["close"].iloc[-61] - 1) * 100 if n > 61 else 0
    ma20 = df["close"].tail(20).mean()
    ma60 = df["close"].tail(60).mean()
    trend_up = cur > ma20 > ma60
    trend_down = cur < ma20 < ma60
    last_vr10 = df["vr"].tail(10).mean()

    # 事件
    ev60 = detect_events(df, 60)
    ev_all = detect_events(df, min(750, n))
    recent_sc = [e for e in ev60 if e[1] == "SC"]
    recent_bc = [e for e in ev60 if e[1] == "BC"]
    recent_sos = [e for e in ev60 if e[1] == "SOS"]
    recent_sow = [e for e in ev60 if e[1] == "SOW"]
    recent_test = [e for e in ev60 if e[1] == "Test"]
    any_sow = [e for e in ev_all if e[1] == "SOW"]

    lo60_idx = df["low"].tail(60).idxmin()
    days_since_low = len(df) - 1 - lo60_idx

    stage, sub, confidence = "", "", 0.5
    evidence = []

    # ============ 主判定 ============
    is_long_bull = gain_from_atl > 100   # 从历史最低涨了1倍以上 = 长牛股

    if is_long_bull:
        # ---- 长牛股：高位结构，绝不可能"吸筹" ----
        if ret_from_ath <= -30:
            # 从历史最高回撤超30%
            if recent_sow or (any_sow and trend_down):
                stage, sub, confidence = "markdown", "early", 0.65
                evidence = [f"长牛股（从最低涨{gain_from_atl:.0f}%），从历史最高{ath:.2f}({ath_date.date()})回撤{ret_from_ath:.1f}%",
                            f"近60日SOW破位，派发后进入下跌"]
            else:
                stage, sub, confidence = "markdown", "early", 0.55
                evidence = [f"长牛股（从最低涨{gain_from_atl:.0f}%），从历史最高{ath:.2f}({ath_date.date()})回撤{ret_from_ath:.1f}%",
                            f"高位深回撤，观察是否破位（SOW）确认下跌"]
        elif ret_from_ath <= -15:
            # 回撤15-30%：高位回调/派发中
            if recent_bc or (pos60 > 55 and not trend_up):
                stage, sub, confidence = "distribution", "mid", 0.55
                evidence = [f"长牛股（涨{gain_from_atl:.0f}%），从历史最高回撤{ret_from_ath:.1f}%",
                            "高位回调中，警惕派发"]
            else:
                stage, sub, confidence = "markup", "late", 0.55
                evidence = [f"长牛股（涨{gain_from_atl:.0f}%），从历史最高回撤{ret_from_ath:.1f}%",
                            "拉升后期的高位震荡"]
        else:
            # 回撤<15%：仍在顶部区域
            if recent_bc and pos60 > 55:
                stage, sub, confidence = "distribution", "early", 0.6
                evidence = [f"长牛股（涨{gain_from_atl:.0f}%），距历史最高仅{ret_from_ath:.1f}%",
                            f"近60日BC: {recent_bc[-1][0]}，高位放量警惕派发"]
            else:
                stage, sub, confidence = "markup", "late", 0.55
                evidence = [f"长牛股（涨{gain_from_atl:.0f}%），距历史最高{ret_from_ath:.1f}%，高位运行",
                            "观察放量滞涨信号"]

    else:
        # ---- 非长牛股：才可能处于吸筹/底部结构 ----
        if ret_from_ath < -35:
            # 深回撤区
            if recent_sc or (pos60 < 35 and ret_from_lo60 > 3):
                if days_since_low < 20:
                    stage, sub, confidence = "markdown", "late", 0.55
                    evidence = [f"从历史最高{ath:.2f}({ath_date.date()})回撤{ret_from_ath:.1f}%",
                                f"低位仅{days_since_low}日（<1个月），刚见底待确认",
                                f"低位反弹{ret_from_lo60:+.1f}%，需Test/Spring确认后转吸筹"]
                else:
                    stage, sub, confidence = "accumulation", "early", 0.65
                    ev = [f"从历史最高{ath:.2f}({ath_date.date()})回撤{ret_from_ath:.1f}%",
                          f"低位已{days_since_low}日，开始构建吸筹区间"]
                    if recent_sc:
                        ev.append(f"近60日SC: {recent_sc[-1][0]} {recent_sc[-1][4]}")
                    else:
                        ev.append(f"低位反弹 {ret_from_lo60:+.1f}%，位置{pos60:.0f}%")
                    evidence = ev
            elif ret_from_lo60 > 25:
                stage, sub, confidence = "markdown", "bounce", 0.55
                evidence = [f"深回撤{ret_from_ath:.1f}%后强反弹{ret_from_lo60:+.1f}%",
                            f"低位{days_since_low}日，需看反弹能否站稳"]
            elif pos60 < 30 and ret_from_lo60 > 0 and last_vr10 < 1.0:
                stage, sub, confidence = "accumulation", "mid", 0.55
                evidence = [f"低位{pos60:.0f}%缩量企稳 vr均{last_vr10:.2f}",
                            f"从历史最高回撤{ret_from_ath:.1f}%，需Test/Spring确认"]
            else:
                stage, sub, confidence = "markdown", "mid", 0.6
                evidence = [f"深回撤{ret_from_ath:.1f}%，位置{pos60:.0f}%",
                            f"60日涨幅{ret60:.1f}%，未现SC见底信号"]

        elif ret_from_ath < -15:
            # 中回撤区
            if pos60 < 25 and trend_down:
                stage, sub, confidence = "markdown", "late", 0.55
                evidence = [f"位置{pos60:.0f}%（低位）但趋势仍向下",
                            f"从历史最高回撤{ret_from_ath:.1f}%，等待SC/企稳信号"]
            elif any_sow and trend_up:
                stage, sub, confidence = "markdown", "bounce", 0.6
                evidence = [f"历史SOW破位({any_sow[-1][0]})后反弹，从历史最高回撤{ret_from_ath:.1f}%",
                            f"位置{pos60:.0f}%，反弹放量滞涨则LPSY确认"]
            elif recent_sow or (trend_down and not recent_bc):
                if any_sow and trend_down:
                    stage, sub, confidence = "markdown", "mid", 0.65
                    evidence = [f"从历史最高{ath:.2f}回撤{ret_from_ath:.1f}%", "趋势向下",
                                f"历史SOW: {any_sow[-1][0]}"]
                else:
                    stage, sub, confidence = "distribution", "late", 0.6
                    evidence = [f"从历史最高回撤{ret_from_ath:.1f}%", "破位下跌迹象"]
            elif recent_bc and not trend_up:
                stage, sub, confidence = "markdown", "mid", 0.6
                evidence = [f"下跌中反弹BC({recent_bc[-1][0]})，从历史最高回撤{ret_from_ath:.1f}%",
                            "反弹是卖出机会而非反转"]
            elif trend_up:
                stage, sub, confidence = "markup", "mid", 0.6
                evidence = [f"趋势向上，从历史最高回撤{ret_from_ath:.1f}%（健康回调）", f"位置{pos60:.0f}%"]
            else:
                stage, sub, confidence = "distribution", "mid", 0.6
                evidence = [f"从历史最高{ath:.2f}({ath_date.date()})回撤{ret_from_ath:.1f}%",
                            "高位滞涨/反弹失败，警惕UTAD"]

        else:
            # 接近历史高点
            if recent_bc and (pos60 > 55 or ret_from_ath > -8):
                if trend_up and ret60 > 5:
                    stage, sub, confidence = "markup", "late", 0.55
                    evidence = [f"加速赶顶 60日涨{ret60:.1f}% 位置{pos60:.0f}%",
                                f"BC: {recent_bc[-1][0]} 价新高量需配合"]
                else:
                    stage, sub, confidence = "distribution", "early", 0.65
                    evidence = [f"近60日BC: {recent_bc[-1][0]} {recent_bc[-1][4]}",
                                f"距历史最高仅{ret_from_ath:.1f}%，量价背离警惕派发"]
            elif recent_sos:
                stage, sub, confidence = "markup", "early", 0.65
                evidence = [f"近60日SOS: {recent_sos[-1][0]} {recent_sos[-1][4]}",
                            f"突破启动，位置{pos60:.0f}%"]
            elif recent_test:
                stage, sub, confidence = "markup", "mid", 0.55
                evidence = [f"近60日Test: {recent_test[-1][0]} 缩量回踩", f"距历史最高{ret_from_ath:.1f}%"]
            elif pos60 > 70 and trend_up:
                stage, sub, confidence = "markup", "late", 0.55
                evidence = [f"高位{pos60:.0f}% 趋势向上", "可能加速或滞涨，需观察量价"]
            elif pos60 < 35:
                stage, sub, confidence = "accumulation", "late", 0.5
                evidence = [f"位置{pos60:.0f}%但距历史最高{ret_from_ath:.1f}%", "区间构建中"]
            else:
                stage, sub, confidence = "markup", "mid", 0.55
                evidence = [f"距历史最高{ret_from_ath:.1f}%，位置{pos60:.0f}%", "趋势中"]

    zh_map = {
        ("accumulation", "early"): "吸筹早期",
        ("accumulation", "mid"): "吸筹中期",
        ("accumulation", "late"): "吸筹末期",
        ("markup", "early"): "拉升早期",
        ("markup", "mid"): "拉升中期",
        ("markup", "late"): "拉升末期",
        ("distribution", "early"): "派发早期",
        ("distribution", "mid"): "派发中期",
        ("distribution", "late"): "派发晚期",
        ("markdown", "early"): "下跌初期",
        ("markdown", "mid"): "下跌中继",
        ("markdown", "late"): "下跌末期",
        ("markdown", "bounce"): "下跌反弹",
    }
    stage_zh = zh_map.get((stage, sub), f"{stage}/{sub}")

    key_levels = {
        "current": round(cur, 2),
        "hi60": round(hi60, 2), "lo60": round(lo60, 2),
        "pos60_pct": round(pos60, 1),
        "ath": round(ath, 2), "ath_date": str(ath_date.date()),
        "atl": round(atl, 2),
        "gain_from_atl_pct": round(gain_from_atl, 0),
        "ret_from_ath_pct": round(ret_from_ath, 1),
        "ret60_pct": round(ret60, 1),
    }

    return {"stage": stage, "sub_stage": sub, "stage_zh": stage_zh,
            "confidence": round(confidence, 2), "evidence": evidence, "key_levels": key_levels}

def get_name(code):
    try:
        r = pro.stock_basic(ts_code=f"{code}.{'SH' if code.startswith('6') else 'SZ'}", fields="ts_code,name,industry")
        if r is not None and not r.empty:
            return r.iloc[0]["name"], r.iloc[0].get("industry", "")
    except Exception:
        pass
    return code, ""

def main():
    ap = argparse.ArgumentParser(description="威科夫阶段分类器")
    ap.add_argument("codes", nargs="*", help="6位股票代码")
    ap.add_argument("--file", help="从文件读代码（每行一个）")
    ap.add_argument("--json", action="store_true", help="输出JSON")
    args = ap.parse_args()

    codes = list(args.codes)
    if args.file:
        with open(args.file) as f:
            for line in f:
                for c in line.replace(",", " ").split():
                    c = c.strip()
                    if c.isdigit() and len(c) == 6 and c not in codes:
                        codes.append(c)
    if not codes:
        print("请提供代码或 --file"); sys.exit(1)

    results = []
    for code in codes:
        df, err = fetch(code)
        name, ind = get_name(code)
        if df is None:
            results.append({"code": code, "name": name, "industry": ind, "error": err})
            continue
        r = classify(df)
        r.update({"code": code, "name": name, "industry": ind})
        results.append(r)
        time.sleep(0.1)

    if args.json:
        print(json.dumps(results, ensure_ascii=False, indent=1))
        return

    order = {"accumulation": 0, "markup": 1, "distribution": 2, "markdown": 3, "unknown": 9}
    results.sort(key=lambda x: (order.get(x.get("stage"), 9), x.get("code", "")))
    print(f"{'代码':<8}{'名称':<12}{'行业':<10}{'阶段':<8}{'置信':<6}{'现价':<9}{'长周期':<22}{'距最高':<8}")
    print("-" * 100)
    for r in results:
        if "error" in r:
            print(f"{r['code']:<8}{r['name']:<12}{r.get('industry',''):<10}ERROR: {r['error']}")
            continue
        kl = r["key_levels"]
        print(f"{r['code']:<8}{r['name']:<12}{r.get('industry',''):<10}{r['stage_zh']:<8}{r['confidence']:<6}"
              f"{kl['current']:<9}{kl['atl']}~{kl['ath']}({kl['gain_from_atl_pct']:.0f}%){kl['ret_from_ath_pct']:>8}%")
    print()
    for r in results:
        if "error" not in r:
            print(f"◆ {r['code']} {r['name']} [{r['stage_zh']} 置信{r['confidence']}]")
            for e in r["evidence"]:
                print(f"    - {e}")

if __name__ == "__main__":
    main()

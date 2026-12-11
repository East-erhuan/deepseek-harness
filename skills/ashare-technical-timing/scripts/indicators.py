#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""indicators.py — A股技术指标 / 形态 / 结构 / 支撑压力（纯计算层，不取数）

输入统一为 DataFrame[date, open, high, low, close, vol, amount]，按 date 升序。
本模块只做向后计算（rolling / ewm / 历史 pivot），**不含未来函数**。

设计口径（与通达信/同花顺对齐的部分）
- MA: 简单移动平均；EMA: adjust=False 递推
- MACD: DIF=EMA12-EMA26, DEA=EMA9(DIF), 柱=(DIF-DEA)*2
- KDJ(9,3,3): RSV 的 SMA(3,1) 等价于 ewm(alpha=1/3, adjust=False)
- RSI: Wilder 平滑（alpha=1/N）
- BOLL(20,2): 标准差用总体标准差 ddof=0（通达信口径）
- ATR14: TR 的 14 日简单均值
- 量比: 当日成交量 / 前 5 日均量（**不含当日**，避免自我稀释）
"""

from __future__ import annotations

import numpy as np
import pandas as pd

NAN = float("nan")

# --------------------------------------------------------------------------
# 小工具
# --------------------------------------------------------------------------
def fnum(x, default=NAN) -> float:
    """安全转 float；nan / inf / None / 非数值 -> default。"""
    try:
        v = float(x)
    except (TypeError, ValueError):
        return default
    return v if np.isfinite(v) else default

def last(df: pd.DataFrame, col: str, default=NAN) -> float:
    if df is None or col not in df.columns or len(df) == 0:
        return default
    return fnum(df[col].iloc[-1], default)

def prev(df: pd.DataFrame, col: str, n: int = 1, default=NAN) -> float:
    if df is None or col not in df.columns or len(df) <= n:
        return default
    return fnum(df[col].iloc[-1 - n], default)

def r2(x, nd: int = 2):
    v = fnum(x)
    return None if v != v else round(v, nd)

def r4(x, nd: int = 4):
    v = fnum(x)
    return None if v != v else round(v, nd)

def pct(a, b) -> float:
    """a 相对 b 的涨跌幅（%）。"""
    a, b = fnum(a), fnum(b)
    if a != a or b != b or b == 0:
        return NAN
    return (a / b - 1.0) * 100.0

# --------------------------------------------------------------------------
# 指标
# --------------------------------------------------------------------------
def add_indicators(df: pd.DataFrame) -> pd.DataFrame:
    """在副本上补齐全部指标列。数据不足时相关列为 NaN，不抛异常。"""
    d = df.copy()
    c, h, l, v = d["close"], d["high"], d["low"], d["vol"]

    for p in (5, 10, 20, 60, 120):
        d[f"MA{p}"] = c.rolling(p).mean()

    d["EMA12"] = c.ewm(span=12, adjust=False).mean()
    d["EMA26"] = c.ewm(span=26, adjust=False).mean()
    d["DIF"] = d["EMA12"] - d["EMA26"]
    d["DEA"] = d["DIF"].ewm(span=9, adjust=False).mean()
    d["MACD"] = (d["DIF"] - d["DEA"]) * 2.0

    low9, high9 = l.rolling(9).min(), h.rolling(9).max()
    rng = (high9 - low9).replace(0, np.nan)
    rsv = (c - low9) / rng * 100.0
    d["K"] = rsv.ewm(alpha=1 / 3, adjust=False).mean()
    d["D"] = d["K"].ewm(alpha=1 / 3, adjust=False).mean()
    d["J"] = 3 * d["K"] - 2 * d["D"]

    delta = c.diff()
    gain, loss = delta.clip(lower=0), (-delta).clip(lower=0)
    for p in (6, 12, 24):
        ag = gain.ewm(alpha=1 / p, adjust=False).mean()
        al = loss.ewm(alpha=1 / p, adjust=False).mean()
        rs = ag / al.replace(0, np.nan)
        out = 100.0 - 100.0 / (1.0 + rs)
        out = out.where(al > 0, 100.0)          # 区间内从未下跌 -> 100
        out = out.where(~((ag <= 0) & (al <= 0)), 50.0)
        d[f"RSI{p}"] = out

    mid = c.rolling(20).mean()
    std = c.rolling(20).std(ddof=0)
    d["BOLL_MID"] = mid
    d["BOLL_UP"] = mid + 2 * std
    d["BOLL_LOW"] = mid - 2 * std
    width = (d["BOLL_UP"] - d["BOLL_LOW"])
    d["BOLL_BW"] = width / mid * 100.0          # 带宽（%）
    d["BOLL_PCTB"] = (c - d["BOLL_LOW"]) / width.replace(0, np.nan)

    pc = c.shift(1)
    tr = pd.concat([(h - l), (h - pc).abs(), (l - pc).abs()], axis=1).max(axis=1)
    d["TR"] = tr
    d["ATR14"] = tr.rolling(14).mean()
    d["ATR_PCT"] = d["ATR14"] / c * 100.0

    d["OBV"] = (np.sign(c.diff()).fillna(0.0) * v).cumsum()

    vol_ma5 = v.rolling(5).mean().shift(1)      # 前 5 日均量（不含当日）
    d["VOL_MA5"] = vol_ma5
    d["VOL_RATIO"] = v / vol_ma5.replace(0, np.nan)

    d["HIGH20"] = h.rolling(20).max().shift(1)  # 前 20 日最高（不含当日）
    d["LOW20"] = l.rolling(20).min().shift(1)
    d["HIGH60"] = h.rolling(60).max().shift(1)
    d["LOW60"] = l.rolling(60).min().shift(1)
    d["RET1"] = c.pct_change() * 100.0
    d["RET5"] = c.pct_change(5) * 100.0
    d["RET20"] = c.pct_change(20) * 100.0
    return d

def add_weekly(df: pd.DataFrame) -> pd.DataFrame:
    """日线 -> 周线（W-FRI），并计算周线 MA/MACD。最后一根可能是未走完的当周。"""
    if df is None or len(df) < 10:
        return pd.DataFrame(columns=["date", "open", "high", "low", "close", "vol", "amount"])
    s = df.set_index("date")
    w = s.resample("W-FRI").agg({
        "open": "first", "high": "max", "low": "min", "close": "last",
        "vol": "sum", "amount": "sum",
    }).dropna(subset=["close"])
    if w.empty:
        return w
    c = w["close"]
    for p in (5, 10, 20):
        w[f"WMA{p}"] = c.rolling(p).mean()
    e12 = c.ewm(span=12, adjust=False).mean()
    e26 = c.ewm(span=26, adjust=False).mean()
    w["WDIF"] = e12 - e26
    w["WDEA"] = w["WDIF"].ewm(span=9, adjust=False).mean()
    w["WMACD"] = (w["WDIF"] - w["WDEA"]) * 2
    return w.reset_index()

def weekly_trend(w: pd.DataFrame) -> dict:
    """周线趋势判定：收盘/周MA20、周MA5vsMA10、周MA20斜率、周MACD。"""
    if w is None or len(w) < 5:
        return {"trend": "数据不足", "score": 0, "sub": 0.0, "bars": 0 if w is None else len(w),
                "notes": ["周线不足 5 根，趋势判定降级为日线"]}

    close = last(w, "close")
    ma5, ma10, ma20 = last(w, "WMA5"), last(w, "WMA10"), last(w, "WMA20")
    ma20_4ago = fnum(w["WMA20"].iloc[-5]) if len(w) >= 5 and "WMA20" in w else NAN
    slope20 = pct(ma20, ma20_4ago) if ma20 == ma20 and ma20_4ago == ma20_4ago else NAN

    pts, notes = 0, []
    if close == close and ma20 == ma20:
        pts += 1 if close > ma20 else -1
        notes.append(f"周收盘{'高于' if close > ma20 else '低于'}周MA20({ma20:.2f}){abs(pct(close, ma20)):.1f}%")
    if ma5 == ma5 and ma10 == ma10:
        pts += 1 if ma5 > ma10 else -1
        notes.append(f"周MA5{'上穿/位于' if ma5 > ma10 else '低于'}周MA10")
    if slope20 == slope20:
        pts += 1 if slope20 > 0 else -1
        notes.append(f"周MA20 四周斜率 {slope20:+.2f}%")
    wdif, wdea = last(w, "WDIF"), last(w, "WDEA")
    if wdif == wdif and wdea == wdea:
        pts += 1 if wdif > wdea else -1
        notes.append(f"周MACD {'金叉状态' if wdif > wdea else '死叉状态'}")

    if pts >= 2 and close == close and ma20 == ma20 and close > ma20:
        trend = "多头"
    elif pts <= -2 and close == close and ma20 == ma20 and close < ma20:
        trend = "空头"
    elif pts >= 2:
        trend = "多头"
    elif pts <= -2:
        trend = "空头"
    else:
        trend = "震荡"

    partial = False
    try:
        partial = pd.Timestamp(w["date"].iloc[-1]).isoweekday() < 5
    except Exception:
        pass
    if partial:
        notes.append("当周未走完，周线最后一根为进行中数据")

    return {
        "trend": trend, "score": int(pts), "sub": float(np.clip(pts / 4.0, -1, 1)),
        "bars": int(len(w)), "close": r2(close), "wma5": r2(ma5), "wma10": r2(ma10),
        "wma20": r2(ma20), "ma20_slope4w": r2(slope20), "wdif": r4(wdif), "wdea": r4(wdea),
        "partial_week": bool(partial), "notes": notes,
    }

# --------------------------------------------------------------------------
# 趋势 / 结构
# --------------------------------------------------------------------------
def daily_trend(d: pd.DataFrame) -> dict:
    close = last(d, "close")
    ma5, ma10, ma20, ma60, ma120 = (last(d, f"MA{p}") for p in (5, 10, 20, 60, 120))
    ma20_5ago = fnum(d["MA20"].iloc[-6]) if len(d) >= 6 else NAN
    slope20 = pct(ma20, ma20_5ago) if ma20 == ma20 and ma20_5ago == ma20_5ago else NAN
    hi20, lo20 = last(d, "HIGH20"), last(d, "LOW20")
    new_high20 = bool(close == close and hi20 == hi20 and close > hi20)
    new_low20 = bool(close == close and lo20 == lo20 and close < lo20)

    align, align_sub = "均线交织", 0.0
    if all(x == x for x in (ma5, ma10, ma20, ma60)):
        if ma5 > ma10 > ma20 > ma60:
            align, align_sub = "多头排列(5>10>20>60)", 1.0
        elif ma5 < ma10 < ma20 < ma60:
            align, align_sub = "空头排列(5<10<20<60)", -1.0
        elif ma5 > ma10 > ma20:
            align, align_sub = "短期多头(5>10>20)", 0.6
        elif ma5 < ma10 < ma20:
            align, align_sub = "短期空头(5<10<20)", -0.6

    sub = 0.55 * align_sub
    if close == close and ma20 == ma20:
        sub += 0.2 if close > ma20 else -0.2
    if close == close and ma60 == ma60:
        sub += 0.15 if close > ma60 else -0.15
    if slope20 == slope20:
        sub += 0.1 if slope20 > 0 else -0.1
    if new_high20:
        sub += 0.25
    if new_low20:
        sub -= 0.25
    sub = float(np.clip(sub, -1, 1))

    desc = []
    if align != "均线交织":
        desc.append(align)
    if close == close and ma20 == ma20:
        desc.append(f"收盘{'站上' if close > ma20 else '跌破'}MA20({ma20:.2f})")
    if new_high20:
        desc.append("创20日新高")
    if new_low20:
        desc.append("创20日新低")

    return {
        "ma5": r2(ma5), "ma10": r2(ma10), "ma20": r2(ma20), "ma60": r2(ma60), "ma120": r2(ma120),
        "ma20_slope5": r2(slope20), "alignment": align, "new_high20": new_high20,
        "new_low20": new_low20, "pct_vs_ma20": r2(pct(close, ma20)),
        "pct_vs_ma60": r2(pct(close, ma60)), "sub": round(sub, 3),
        "notes": desc,
    }

def swing_points(df: pd.DataFrame, span: int = 2) -> tuple[list, list]:
    """分形法找摆动高/低点：high[i] 为 [i-span, i+span] 内最高。返回 [(idx, price)]。"""
    highs, lows = [], []
    if df is None or len(df) < 2 * span + 1:
        return highs, lows
    h, l = df["high"].to_numpy(float), df["low"].to_numpy(float)
    n = len(df)
    for i in range(span, n - span):
        w_h = h[i - span:i + span + 1]
        w_l = l[i - span:i + span + 1]
        if np.isfinite(h[i]) and h[i] == np.nanmax(w_h):
            highs.append((i, float(h[i])))
        if np.isfinite(l[i]) and l[i] == np.nanmin(w_l):
            lows.append((i, float(l[i])))
    return highs, lows

def structure(df: pd.DataFrame, lookback: int = 90) -> dict:
    """HH/HL 结构：最近两个摆动高点/低点的抬升或下移。"""
    sub = df.tail(lookback).reset_index(drop=True)
    highs, lows = swing_points(sub, span=2)
    res = {"structure": "数据不足", "sub": 0.0, "higher_high": None, "higher_low": None,
           "last_swing_high": None, "last_swing_low": None}
    if len(highs) >= 2 and len(lows) >= 2:
        (i1, p1), (i2, p2) = highs[-2], highs[-1]
        (j1, q1), (j2, q2) = lows[-2], lows[-1]
        hh, hl = p2 > p1 * 1.005, q2 > q1 * 1.005
        if hh and hl:
            st, s = "上升结构(HH+HL)", 0.8
        elif (not hh) and (not hl):
            st, s = "下降结构(LH+LL)", -0.8
        elif hh and not hl:
            st, s = "高点抬升/低点下移(扩张)", 0.1
        else:
            st, s = "高点下移/低点抬升(收敛)", -0.1
        res.update({
            "structure": st, "sub": s, "higher_high": bool(hh), "higher_low": bool(hl),
            "last_swing_high": r2(p2), "prev_swing_high": r2(p1),
            "last_swing_low": r2(q2), "prev_swing_low": r2(q1),
            "bars_since_high": int(len(sub) - 1 - i2), "bars_since_low": int(len(sub) - 1 - j2),
        })
    return res

def divergence(df: pd.DataFrame, ind_col: str = "DIF", lookback: int = 60,
               span: int = 2, min_gap: float = 0.005) -> dict:
    """价格与指标背离（摆动点法，只看已确认的历史 pivot）。

    顶背离：后一个价格摆动高点更高，而指标高点更低。
    底背离：后一个价格摆动低点更低，而指标低点更高。
    """
    out = {"top": False, "bottom": False, "desc": "", "bars_ago": None, "sub": 0.0}
    if df is None or len(df) < 30 or ind_col not in df.columns:
        return out
    sub = df.tail(lookback).reset_index(drop=True)
    highs, lows = swing_points(sub, span=span)
    ind = sub[ind_col].to_numpy(float)
    price = sub["close"].to_numpy(float)

    def _cmp(pairs, kind):
        if len(pairs) < 2:
            return None
        (ia, pa), (ib, pb) = pairs[-2], pairs[-1]
        if not (np.isfinite(ind[ia]) and np.isfinite(ind[ib])):
            return None
        if kind == "top" and pb > pa * (1 + min_gap) and ind[ib] < ind[ia]:
            return ("顶背离", ib, f"价格 {pa:.2f}→{pb:.2f} 抬高，{ind_col} {ind[ia]:.3f}→{ind[ib]:.3f} 走低")
        if kind == "bottom" and pb < pa * (1 - min_gap) and ind[ib] > ind[ia]:
            return ("底背离", ib, f"价格 {pa:.2f}→{pb:.2f} 走低，{ind_col} {ind[ia]:.3f}→{ind[ib]:.3f} 抬高")
        return None

    top = _cmp(highs, "top")
    bot = _cmp(lows, "bottom")
    if top:
        out.update({"top": True, "desc": top[2], "bars_ago": int(len(sub) - 1 - top[1]), "sub": -0.8})
    if bot:
        out.update({"bottom": True, "desc": bot[2] if not top else out["desc"] + "；" + bot[2],
                    "bars_ago": int(len(sub) - 1 - bot[1]) if not top else out["bars_ago"],
                    "sub": 0.8 if not top else 0.0})
    return out

# --------------------------------------------------------------------------
# 指标信号
# --------------------------------------------------------------------------
def macd_state(d: pd.DataFrame) -> dict:
    dif, dea, hist = last(d, "DIF"), last(d, "DEA"), last(d, "MACD")
    pdif, pdea = prev(d, "DIF"), prev(d, "DEA")
    phist = prev(d, "MACD")
    cross, cross_ago = "无", None
    if dif == dif and dea == dea:
        if pdif == pdif and pdea == pdea:
            if pdif <= pdea and dif > dea:
                cross = "金叉"
            elif pdif >= pdea and dif < dea:
                cross = "死叉"
    # 最近一次交叉发生在几根前（用于“刚交叉”加权）
    if "DIF" in d and "DEA" in d and len(d) >= 3:
        diff = (d["DIF"] - d["DEA"]).tail(30).to_numpy(float)
        for k in range(0, min(10, len(diff) - 1)):
            a, b = diff[-1 - k], diff[-2 - k]
            if np.isfinite(a) and np.isfinite(b) and a * b < 0:
                cross_ago = k
                if cross == "无":
                    cross = "金叉" if a > 0 else "死叉"
                break
    zone = "零轴上(多头区)" if (dif == dif and dif > 0) else "零轴下(空头区)" if dif == dif else "—"
    hist_dir = "放" if (hist == hist and phist == phist and abs(hist) > abs(phist)) else "缩"
    div = divergence(d, "DIF")

    sub = 0.0
    if dif == dif and dea == dea:
        sub += 0.35 if dif > dea else -0.35
    if dif == dif:
        sub += 0.25 if dif > 0 else -0.25
    if cross == "金叉":
        sub += 0.35 if (cross_ago is not None and cross_ago <= 3) else 0.2
    elif cross == "死叉":
        sub -= 0.35 if (cross_ago is not None and cross_ago <= 3) else 0.2
    if hist == hist and phist == phist:
        sub += 0.1 if hist > phist else -0.1
    sub += div["sub"] * 0.4
    sub = float(np.clip(sub, -1, 1))

    return {
        "dif": r4(dif), "dea": r4(dea), "hist": r4(hist), "zone": zone,
        "cross": cross, "cross_bars_ago": cross_ago if cross_ago is not None else 0 if cross != "无" else None,
        "hist_dir": hist_dir, "divergence": div, "sub": round(sub, 3),
    }

def oscillator_state(d: pd.DataFrame) -> dict:
    k, dd, j = last(d, "K"), last(d, "D"), last(d, "J")
    pk, pdd = prev(d, "K"), prev(d, "D")
    rsi6, rsi12, rsi24 = last(d, "RSI6"), last(d, "RSI12"), last(d, "RSI24")
    kdj_cross = None
    if all(x == x for x in (k, dd, pk, pdd)):
        if pk <= pdd and k > dd:
            kdj_cross = "金叉"
        elif pk >= pdd and k < dd:
            kdj_cross = "死叉"
    zone = "超买" if (j == j and j > 100) else "超卖" if (j == j and j < 0) else \
        ("偏高" if (k == k and k > 80) else "偏低" if (k == k and k < 20) else "中性")
    div = divergence(d, "RSI12")

    sub = 0.0
    if kdj_cross == "金叉":
        sub += 0.45 if (k == k and k < 40) else 0.25
    elif kdj_cross == "死叉":
        sub -= 0.45 if (k == k and k > 60) else 0.25
    if j == j:
        sub += 0.2 if j < 0 else -0.2 if j > 100 else 0.0
    if rsi6 == rsi6:
        if rsi6 > 80:
            sub -= 0.25
        elif rsi6 < 20:
            sub += 0.25
        elif 40 <= rsi6 <= 60:
            sub += 0.05 if (rsi12 == rsi12 and rsi6 > rsi12) else -0.05
    if rsi12 == rsi12:
        sub += 0.15 if rsi12 > 50 else -0.15
    sub += div["sub"] * 0.4
    sub = float(np.clip(sub, -1, 1))

    return {
        "k": r2(k), "d": r2(dd), "j": r2(j), "kdj_cross": kdj_cross, "kdj_zone": zone,
        "rsi6": r2(rsi6), "rsi12": r2(rsi12), "rsi24": r2(rsi24),
        "rsi_zone": "超买" if (rsi6 == rsi6 and rsi6 > 80) else "超卖" if (rsi6 == rsi6 and rsi6 < 20) else "中性",
        "rsi_divergence": div, "sub": round(sub, 3),
    }

def boll_state(d: pd.DataFrame) -> dict:
    up, mid, low_ = last(d, "BOLL_UP"), last(d, "BOLL_MID"), last(d, "BOLL_LOW")
    close, pctb, bw = last(d, "close"), last(d, "BOLL_PCTB"), last(d, "BOLL_BW")
    bw5 = fnum(d["BOLL_BW"].iloc[-6]) if len(d) >= 6 else NAN
    chg = pct(bw, bw5) if bw == bw and bw5 == bw5 else NAN
    if chg == chg and chg > 10:
        shape = "开口"
    elif chg == chg and chg < -10:
        shape = "收口"
    else:
        shape = "平行"

    pos = "—"
    if pctb == pctb:
        pos = ("上轨之上" if pctb > 1 else "上轨与中轨之间" if pctb > 0.5 else
               "中轨与下轨之间" if pctb > 0 else "下轨之下")

    sub = 0.0
    if pctb == pctb and mid == mid and close == close:
        if pctb > 1:
            sub = -0.3 if shape == "开口" else 0.15
        elif pctb >= 0.75:
            sub = 0.7 if (close > mid and shape == "开口") else 0.4
        elif pctb >= 0.45:
            sub = 0.15 if close > mid else -0.15
        elif pctb >= 0.15:
            sub = -0.4
        else:
            sub = 0.2 if shape == "收口" else -0.6
    sub = float(np.clip(sub, -1, 1))
    return {
        "upper": r2(up), "mid": r2(mid), "lower": r2(low_), "pct_b": r2(pctb, 3),
        "bandwidth": r2(bw), "bw_chg5": r2(chg), "shape": shape, "position": pos,
        "sub": round(sub, 3),
    }

def volume_state(d: pd.DataFrame) -> dict:
    close = last(d, "close")
    open_ = last(d, "open")
    vr = last(d, "VOL_RATIO")
    ret1 = last(d, "RET1")
    hi20, lo20 = last(d, "HIGH20"), last(d, "LOW20")
    ma20, ma5 = last(d, "MA20"), last(d, "MA5")
    vol = last(d, "vol")
    vma5 = last(d, "VOL_MA5")

    tags, sub = [], 0.0
    breakout = bool(close == close and hi20 == hi20 and close > hi20 and vr == vr and vr > 1.5)
    if breakout:
        tags.append(f"放量突破前20日高 {hi20:.2f}（量比 {vr:.2f}）")
        sub += 0.9

    stall = bool(vr == vr and vr > 1.8 and ret1 == ret1 and ret1 < 0.5 and
                 close == close and open_ == open_ and (close - open_) / open_ * 100 < 0.8 and close < (last(d, "high") or close) * 0.995)
    if stall:
        tags.append(f"放量滞涨（量比 {vr:.2f}，当日 {ret1:+.2f}%，冲高未收在高位）")
        sub -= 0.7

    shrink_pullback = bool(vr == vr and vr < 0.8 and ma20 == ma20 and close == close and
                           close > ma20 and pct(close, ma20) < 3.0)
    if shrink_pullback:
        tags.append(f"缩量回踩MA20（量比 {vr:.2f}，距MA20 {pct(close, ma20):+.2f}%）")
        sub += 0.75

    heavy_down = bool(vr == vr and vr > 1.5 and ret1 == ret1 and ret1 < -2.0)
    if heavy_down:
        tags.append(f"放量下跌（量比 {vr:.2f}，当日 {ret1:+.2f}%）")
        sub -= 0.8

    if not tags:
        if vr == vr:
            tags.append(f"量能平稳（量比 {vr:.2f}）")
            sub += 0.1 if (ret1 == ret1 and ret1 > 0 and vr > 1.0) else 0.0
    if close == close and lo20 == lo20 and close < lo20:
        tags.append(f"跌破前20日低 {lo20:.2f}")
        sub -= 0.4
    sub = float(np.clip(sub, -1, 1))

    return {
        "vol": round(vol, 2) if vol == vol else None,
        "vol_ma5": round(vma5, 2) if vma5 == vma5 else None,
        "vol_ratio": r2(vr), "breakout": breakout, "stall": stall,
        "shrink_pullback": shrink_pullback, "heavy_down": heavy_down,
        "tags": tags, "sub": round(sub, 3),
    }

# --------------------------------------------------------------------------
# K 线形态
# --------------------------------------------------------------------------
def candle_patterns(d: pd.DataFrame, lookback: int = 5) -> list:
    """最近 lookback 根 K 线的形态。单根：十字星/锤子线；两根：吞没；三根：早晨/黄昏之星。"""
    out = []
    if d is None or len(d) < 3:
        return out
    start = max(9, len(d) - lookback)
    for i in range(start, len(d)):
        row, pr = d.iloc[i], d.iloc[i - 1]
        dt = pd.Timestamp(row["date"]).strftime("%Y%m%d")
        o, c, h, l = (fnum(row[k]) for k in ("open", "close", "high", "low"))
        po, pc = fnum(pr["open"]), fnum(pr["close"])
        if not all(np.isfinite(x) for x in (o, c, h, l, po, pc)):
            continue
        body, total = abs(c - o), h - l
        upper, lower = h - max(o, c), min(o, c) - l
        if total <= 0:
            continue
        rng_pct = total / c * 100 if c else 0.0

        if body / total < 0.1 and rng_pct < 4:
            out.append({"date": dt, "pattern": "十字星", "bias": 0,
                        "desc": "多空胶着，趋势可能停顿"})
            continue
        if lower > body * 2 and upper < body * 0.6 and body / total < 0.5:
            out.append({"date": dt, "pattern": "锤子线", "bias": 1 if c >= o else 0,
                        "desc": "下影线长，下方有承接"})
            continue
        # 吞没
        prev_body = abs(pc - po)
        if (pc < po and c > o and c > po and o < pc and body > prev_body * 1.05):
            out.append({"date": dt, "pattern": "看涨吞没", "bias": 1, "desc": "阳线吞没前阴线"})
            continue
        if (pc > po and c < o and c < po and o > pc and body > prev_body * 1.05):
            out.append({"date": dt, "pattern": "看跌吞没", "bias": -1, "desc": "阴线吞没前阳线"})
            continue
        # 早晨/黄昏之星（三根）
        if i >= 2:
            p2 = d.iloc[i - 2]
            p2o, p2c = fnum(p2["open"]), fnum(p2["close"])
            b1, b2 = abs(pc - po), abs(p2c - p2o)
            mid1 = (p2o + p2c) / 2
            if (p2c < p2o and b1 > 0 and body < b1 * 0.5 and
                    min(po, pc) < min(p2o, p2c) and c > o and c > mid1):
                out.append({"date": dt, "pattern": "早晨之星", "bias": 1,
                            "desc": "长阴 + 小实体 + 长阳收复一半"})
            elif (p2c > p2o and b1 > 0 and body < b1 * 0.5 and
                  max(po, pc) > max(p2o, p2c) and c < o and c < mid1):
                out.append({"date": dt, "pattern": "黄昏之星", "bias": -1,
                            "desc": "长阳 + 小实体 + 长阴回吐一半"})
    return out[-4:]

# --------------------------------------------------------------------------
# 支撑 / 压力（60 日 pivot 聚类）
# --------------------------------------------------------------------------
def _cluster(points: list, tol: float = 0.015) -> list:
    pts = sorted(points, key=lambda x: x[1])
    clusters: list = []
    for idx, price in pts:
        if clusters:
            cur = clusters[-1]
            if abs(price - cur["price"]) / max(cur["price"], 1e-9) <= tol:
                cur["price"] = (cur["price"] * cur["n"] + price) / (cur["n"] + 1)
                cur["n"] += 1
                cur["idx"].append(idx)
                cur["high"] = max(cur["high"], price)
                cur["low"] = min(cur["low"], price)
                continue
        clusters.append({"price": price, "high": price, "low": price, "n": 1, "idx": [idx]})
    return clusters

def support_resistance(d: pd.DataFrame, window: int = 60, tol: float = 0.015) -> dict:
    """近 window 日 pivot 高低点聚类（±tol 合并），输出最近 2 支撑 / 2 压力。"""
    close = last(d, "close")
    sub = d.tail(window).reset_index(drop=True)
    highs, lows = swing_points(sub, span=2)
    pts = [(i, p) for i, p in highs] + [(i, p) for i, p in lows]
    n = len(sub)
    clusters = _cluster(pts, tol=tol)

    def _fmt(c):
        return {
            "price": r2(c["price"]), "low": r2(c["low"]), "high": r2(c["high"]),
            "touches": int(c["n"]), "last_touch_bars_ago": int(n - 1 - max(c["idx"])),
            "dist_pct": r2(pct(c["price"], close)),
        }

    sup = sorted([c for c in clusters if c["price"] < close * 0.998],
                 key=lambda c: close - c["price"])
    res = sorted([c for c in clusters if c["price"] > close * 1.002],
                 key=lambda c: c["price"] - close)
    supports = [_fmt(c) for c in sup[:2]]
    resistances = [_fmt(c) for c in res[:2]]

    fallback = False
    if not supports:
        lo = last(d, "LOW60") if last(d, "LOW60") == last(d, "LOW60") else last(d, "low")
        if lo == lo:
            supports = [{"price": r2(lo), "low": r2(lo), "high": r2(lo), "touches": 0,
                         "last_touch_bars_ago": None, "dist_pct": r2(pct(lo, close))}]
            fallback = True
    if not resistances:
        hi = last(d, "HIGH60") if last(d, "HIGH60") == last(d, "HIGH60") else last(d, "high")
        if hi == hi:
            resistances = [{"price": r2(hi), "low": r2(hi), "high": r2(hi), "touches": 0,
                            "last_touch_bars_ago": None, "dist_pct": r2(pct(hi, close))}]
            fallback = True

    near_sup = supports[0]["dist_pct"] if supports else None
    near_res = resistances[0]["dist_pct"] if resistances else None
    sub_score = 0.0
    if near_sup is not None and abs(near_sup) <= 2.0:
        sub_score += 0.7
    if near_res is not None and abs(near_res) <= 2.0:
        sub_score -= 0.5
    if not resistances or (near_res is not None and near_res > 8):
        sub_score += 0.3
    sub_score = float(np.clip(sub_score, -1, 1))

    return {
        "window": int(min(window, len(d))), "supports": supports, "resistances": resistances,
        "fallback": fallback, "sub": round(sub_score, 3),
    }

def atr_levels(d: pd.DataFrame) -> dict:
    close, atr = last(d, "close"), last(d, "ATR14")
    ma20 = last(d, "MA20")
    low10 = fnum(d["low"].tail(10).min()) if len(d) >= 10 else NAN
    return {
        "atr14": r2(atr), "atr_pct": r2(last(d, "ATR_PCT")),
        "stop_atr2": r2(close - 2 * atr) if close == close and atr == atr else None,
        "ma20": r2(ma20), "low10": r2(low10),
    }

#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""technical.py — A股技术指标分析与择时（CLI 主程序）

用法::

    python technical.py 600519 --days 250          # 中文报告
    python technical.py 000001 --days 250 --json   # 结构化 JSON
    python technical.py 300750 --days 120 --out report.md
    python technical.py 600519 --date 20260930     # 只用到该日
    python technical.py --batch codes.txt --days 250 --json

数据来自共享层 _lib/ashare_data.py（本地前复权库 + 全市场宽度），离线可跑。
本工具只做技术面择时，不构成投资建议。
"""

from __future__ import annotations

import argparse
import json
import math
import sys
from collections import Counter
from datetime import datetime
from pathlib import Path

# Windows 控制台/重定向默认 GBK：强制 utf-8，失败则忽略
for _s in (sys.stdout, sys.stderr):
    try:
        _s.reconfigure(encoding="utf-8")
    except Exception:
        pass

_HERE = Path(__file__).resolve()
sys.path.insert(0, str(_HERE.parents[2] / "_lib"))
sys.path.insert(0, str(_HERE.parent))

import numpy as np
import pandas as pd

from ashare_data import breadth, daily_basic, latest_trade_date, load_qfq, normalize_code

try:
    import indicators as ind
except ImportError:  # pragma: no cover
    sys.path.insert(0, str(_HERE.parent))
    import indicators as ind

SCHEMA = "ashare-technical-timing/v1"
DISCLAIMER = ("本报告由 ashare-technical-timing 依据历史行情自动生成，仅用于技术面研究，"
              "不构成任何投资建议或买卖要约。技术指标滞后于价格，历史规律不代表未来；"
              "据此操作，风险自担。")

# 打分权重（合计 100）
WEIGHTS = {
    "weekly": 25, "daily": 20, "macd": 15, "osc": 10,
    "volume": 12, "boll": 6, "pattern": 6, "sr": 6,
}

SIGNAL_BANDS = [(55, "强烈买入"), (25, "买入"), (-20, "观察"), (-45, "减仓"), (-101, "卖出")]

class DataError(RuntimeError):
    pass

# --------------------------------------------------------------------------
# 基础工具
# --------------------------------------------------------------------------
def norm_code(code: str) -> str:
    """代码归一化。与 _lib 的差异：920xxx/43/83/87/88 归北交所（_lib 把 9 开头都当沪市）。"""
    c = str(code).strip().upper().replace(" ", "")
    if "." in c:
        num, ex = c.split(".")[0], c.split(".")[1]
        ex = {"XSHG": "SH", "XSHE": "SZ", "BSE": "BJ"}.get(ex, ex)
        return f"{num}.{ex}"
    for pre in ("SH", "SZ", "BJ"):
        if c.startswith(pre) and c[2:].isdigit():
            return f"{c[2:]}.{pre}"
    num = c.zfill(6)
    if num.startswith(("43", "83", "87", "88", "92")):
        return f"{num}.BJ"
    if num.startswith("6"):
        return f"{num}.SH"
    if num.startswith(("0", "2", "3")):
        return f"{num}.SZ"
    if num.startswith(("4", "8")):
        return f"{num}.BJ"
    return normalize_code(num)

_NAME_CACHE: dict = {}

def stock_name(ts_code: str) -> str:
    if ts_code in _NAME_CACHE:
        return _NAME_CACHE[ts_code]
    name = ""
    f = Path.home() / ".dsh" / "cache" / "stock_basic.csv"
    try:
        if f.exists():
            df = pd.read_csv(f, dtype=str)
            hit = df[df["ts_code"] == ts_code]
            if len(hit):
                name = str(hit["name"].iloc[0]).strip()
    except Exception:
        pass
    _NAME_CACHE[ts_code] = name
    return name

def disp_len(s: str) -> int:
    return sum(2 if ord(ch) > 0x2E80 else 1 for ch in str(s))

def pad(s: str, width: int) -> str:
    s = str(s)
    return s + " " * max(0, width - disp_len(s))

def fmt(x, nd: int = 2, suffix: str = "") -> str:
    v = ind.fnum(x)
    if v != v:
        return "-"
    return f"{v:.{nd}f}{suffix}"

def fmt_pct(x, nd: int = 2, sign: bool = True) -> str:
    v = ind.fnum(x)
    if v != v:
        return "-"
    return f"{v:+.{nd}f}%" if sign else f"{v:.{nd}f}%"

def clip(x, lo=-1.0, hi=1.0) -> float:
    return float(min(hi, max(lo, x)))

def bval(mk: dict, key: str, scale: float = 100.0):
    """安全取宽度字段（None / 缺失 / nan 统一为 None）。"""
    b = mk.get("breadth") or {}
    v = ind.fnum(b.get(key))
    return v * scale if v == v else None

def clean(obj):
    """递归清洗成 json 可序列化的原生类型（nan -> None）。"""
    if isinstance(obj, dict):
        return {str(k): clean(v) for k, v in obj.items()}
    if isinstance(obj, (list, tuple)):
        return [clean(v) for v in obj]
    if isinstance(obj, (np.integer,)):
        return int(obj)
    if isinstance(obj, (np.floating, float)):
        v = float(obj)
        return None if (math.isnan(v) or math.isinf(v)) else round(v, 6)
    if isinstance(obj, (np.bool_, bool)):
        return bool(obj)
    if obj is None or isinstance(obj, (str, int)):
        return obj
    return str(obj)

# --------------------------------------------------------------------------
# 市场温度
# --------------------------------------------------------------------------
def market_temperature(as_of: str) -> dict:
    """全市场宽度 -> 温度与仓位系数（1.0 / 0.6 / 0.3）。"""
    out = {"available": False, "date": as_of, "label": "未知", "pts": 0,
           "position_coeff": 0.6, "breadth": {}, "notes": []}
    try:
        b = breadth(as_of)
    except Exception as exc:  # 数据层异常时不阻断个股分析
        out["notes"].append(f"breadth() 调用失败({type(exc).__name__})，按中性 0.6 处理")
        return out
    if not b:
        out["notes"].append("宽度数据为空，按中性 0.6 处理")
        return out
    pct20, med = ind.fnum(b.get("pct_above_ma20")), ind.fnum(b.get("median_ret20"))
    pts = 0
    if pct20 == pct20:
        pts += 1 if pct20 >= 0.55 else (-1 if pct20 < 0.40 else 0)
    if med == med:
        pts += 1 if med >= 0 else (-1 if med < -0.02 else 0)
    coeff = 1.0 if pts >= 1 else (0.6 if pts == 0 else 0.3)
    label = "高温(进攻)" if pts >= 1 else ("中性" if pts == 0 else "低温(防守)")
    out.update({"available": True, "breadth": clean(b), "pts": int(pts),
                "label": label, "position_coeff": coeff})
    out["notes"].append(
        f"站上MA20 {pct20:.1%}｜20日涨跌中位数 {med:+.2%} -> 温度{label}，仓位系数 {coeff}")
    return out

# --------------------------------------------------------------------------
# 阶段 / 象限
# --------------------------------------------------------------------------
def daily_phase(d, trend, vol, osc, pats) -> str:
    close, ma20, ma60, ma5 = (ind.last(d, k) for k in ("close", "MA20", "MA60", "MA5"))
    near20 = abs(ind.pct(close, ma20)) <= 3.0 if ma20 == ma20 else False
    bull_ok = any(p["bias"] > 0 for p in pats[-2:]) or osc.get("kdj_cross") == "金叉"
    if vol["breakout"]:
        return "放量突破"
    if vol["shrink_pullback"] and (close > ind.last(d, "open") or bull_ok):
        return "缩量回踩企稳"
    if near20 and close < ma20:
        return "回踩未稳"
    if trend["new_low20"]:
        return "破位下行"
    if trend["new_high20"]:
        return "创新高"
    if close == close and ma20 == ma20 and ma60 == ma60 and close > ma20 > ma60:
        return "趋势上行"
    if close == close and ma5 == ma5 and close > ma5:
        return "反弹"
    return "震荡"

def quadrant(wt: str, phase: str) -> str:
    if wt == "多头" and phase in ("缩量回踩企稳", "回踩未稳"):
        return "周线多头 × 日线回踩 -> 可买/等确认"
    if wt == "多头" and phase in ("放量突破", "创新高", "趋势上行"):
        return "周线多头 × 日线走强 -> 顺势持有"
    if wt == "多头":
        return "周线多头 × 日线震荡 -> 持股观察"
    if wt == "空头" and phase in ("反弹", "缩量回踩企稳"):
        return "周线空头 × 日线反弹 -> 只做短线/不追"
    if wt == "空头" and phase in ("破位下行",):
        return "周线空头 × 日线破位 -> 不接飞刀"
    if wt == "空头":
        return "周线空头 × 日线震荡 -> 反弹减仓"
    if wt == "震荡":
        return "周线震荡 × 日线" + phase + " -> 区间对待"
    return "多周期数据不足 -> 仅参考日线"

# --------------------------------------------------------------------------
# 价位：入场 / 止损 / 目标 / 仓位
# --------------------------------------------------------------------------
def _ok(x) -> bool:
    """数值且非 NaN（None == None 会被误判为 True）。"""
    return x is not None and isinstance(x, (int, float)) and x == x


def build_entry(signal, phase, close, ma20, hi20, sr) -> dict:
    res = (sr.get("resistances") or [{}])[0].get("price") if sr.get("resistances") else None
    if signal in ("减仓", "卖出"):
        ref = res or ma20 or (close * 1.05 if close == close else None)
        return {"price": None, "zone": None, "type": "no_new_long",
                "condition": (f"不建议新开多仓；持仓者可在反弹至 {fmt(ref)}（近端压力/MA20）"
                              f"分批减仓，跌破止损位离场")}
    if phase in ("缩量回踩企稳", "回踩未稳") and ma20 == ma20:
        trig = max(ma20 * 1.005, close if close > ma20 else ma20 * 1.005)
        return {"price": round(trig, 2),
                "zone": [round(min(ma20, close) * 0.99, 2), round(trig * 1.02, 2)],
                "type": "pullback",
                "condition": (f"回踩MA20({ma20:.2f})不破，收盘站上 {trig:.2f} 且量比>0.8 时买入；"
                              f"收盘跌破 {ma20 * 0.97:.2f} 视为回踩失败")}
    if phase in ("放量突破", "创新高") and hi20 == hi20:
        trig = close
        return {"price": round(trig, 2), "zone": [round(hi20, 2), round(close * 1.02, 2)],
                "type": "breakout",
                "condition": (f"已放量突破前20日高 {hi20:.2f}，回踩 {hi20:.2f} 不破可买；"
                              f"跌回 {hi20 * 0.97:.2f} 以下视为假突破")}
    trig = hi20 * 1.001 if _ok(hi20) else close
    return {"price": round(trig, 2),
            "zone": [round(ma20, 2) if _ok(ma20) else None, round(trig * 1.02, 2)],
            "type": "wait_confirm",
            "condition": (f"等收盘突破前20日高 {trig:.2f}（放量更佳）或回踩MA20"
                          f"（{fmt(ma20)}）缩量企稳再介入")}

def build_stop(close, ma20, low10, atr) -> dict:
    comps = {"MA20": ma20, "近10日低点": low10,
             "收盘-2ATR": (close - 2 * atr) if (_ok(close) and _ok(atr)) else None}
    vals = {k: v for k, v in comps.items() if v == v and v is not None and v < close}
    if vals:
        base, price = min(vals.items(), key=lambda kv: kv[1])
    else:
        base, price = "回落8%", close * 0.92
    return {"price": round(float(price), 2), "basis": f"min(三项)={base}",
            "components": {k: (round(float(v), 2) if v == v and v is not None else None)
                           for k, v in comps.items()},
            "pct": round(ind.pct(price, close), 2)}

def position_plan(entry_price, stop, equity, coeff, cap_pct=30.0, risk_pct=1.0) -> dict:
    """单笔 1% 账户风险 -> 仓位；再乘市场温度系数并封顶 30%。"""
    formula = ("position_pct = min(风险预算1% × 权益 / (entry - stop) × entry / 权益, 30%) × 温度系数"
               " = min(1% × entry/(entry-stop), 30%) × 温度系数")
    risk_ps = (entry_price - stop) if (entry_price and stop and entry_price > stop) else None
    if not risk_ps:
        return {"pct": 0.0, "shares": 0, "equity": equity, "risk_pct": risk_pct,
                "raw_pct": 0.0, "cap_pct": cap_pct, "market_coeff": coeff,
                "shares_risk": 0.0, "formula": formula}
    raw_pct = min(risk_pct / 100.0 * entry_price / risk_ps * 100.0, cap_pct)
    pct = raw_pct * coeff
    shares_risk = risk_pct / 100.0 * equity / risk_ps
    shares = int(equity * pct / 100.0 / entry_price)
    lots = shares // 100
    return {"pct": round(pct, 1), "shares": shares, "lots": lots, "equity": equity,
            "risk_pct": risk_pct, "raw_pct": round(raw_pct, 1), "cap_pct": cap_pct,
            "market_coeff": coeff, "shares_risk": round(shares_risk, 0), "formula": formula}

def build_targets(entry_price, stop, hi20, hi60) -> dict:
    if not entry_price or not stop or entry_price <= stop:
        return {"r1": None, "r2": None, "prior_high": None, "r_multiple_prior": None,
                "prior_high_above_entry": None,
                "note": "无有效入场/止损，无法计算R倍数"}
    risk = entry_price - stop
    prior = max([v for v in (hi20, hi60) if _ok(v)], default=None)
    above = bool(prior and prior > entry_price * 1.002)
    return {"r1": round(entry_price + risk, 2), "r2": round(entry_price + 2 * risk, 2),
            "prior_high": round(prior, 2) if prior else None,
            "r_multiple_prior": round((prior - entry_price) / risk, 2) if above else None,
            "prior_high_above_entry": above,
            "note": ("1R = entry + (entry - stop)；2R = entry + 2R；prior_high 为 20/60 日高点"
                     + ("" if above else "（已在入场价之下，突破即新高，按 1R/2R 止盈）"))}

# --------------------------------------------------------------------------
# 主分析
# --------------------------------------------------------------------------
def analyze(code, days=250, as_of=None, equity=1_000_000, turnover=False, market=None,
            use_cache=True, df=None) -> dict:
    ts_code = norm_code(code)
    if df is None:
        df = load_qfq(ts_code, end=as_of, limit=days)
    else:
        # 批量扫描时由调用方预加载：这里只做截断，保证无未来数据
        df = df.copy()
        if as_of:
            df = df[pd.to_datetime(df["date"]) <= pd.to_datetime(str(as_of))]
        df = df.tail(days)
    if df is None or df.empty:
        raise DataError(f"{ts_code} 在本地行情库中无数据（--date 之前无 K 线？）")
    df = df.reset_index(drop=True)
    bars = len(df)
    d = ind.add_indicators(df)

    close = ind.last(d, "close")
    last_date = pd.Timestamp(d["date"].iloc[-1]).strftime("%Y%m%d")
    first_date = pd.Timestamp(d["date"].iloc[0]).strftime("%Y%m%d")

    wdf = ind.add_weekly(df)
    wt = ind.weekly_trend(wdf)
    trend = ind.daily_trend(d)
    stc = ind.structure(d)
    macd = ind.macd_state(d)
    osc = ind.oscillator_state(d)
    vol = ind.volume_state(d)
    boll = ind.boll_state(d)
    pats = ind.candle_patterns(d, lookback=5)
    sr = ind.support_resistance(d, window=min(60, bars))
    atr = ind.atr_levels(d)

    phase = daily_phase(d, trend, vol, osc, pats)
    quad = quadrant(wt["trend"], phase)

    # ---- 打分 -------------------------------------------------------------
    pat_sub = clip(sum(p["bias"] for p in pats[-3:]) / 2.0)
    parts = [
        ("周线趋势", WEIGHTS["weekly"], wt["sub"]),
        ("日线趋势/结构", WEIGHTS["daily"], 0.65 * trend["sub"] + 0.35 * stc["sub"]),
        ("MACD", WEIGHTS["macd"], macd["sub"]),
        ("KDJ/RSI", WEIGHTS["osc"], osc["sub"]),
        ("量价", WEIGHTS["volume"], vol["sub"]),
        ("布林带", WEIGHTS["boll"], boll["sub"]),
        ("K线形态", WEIGHTS["pattern"], pat_sub),
        ("支撑压力", WEIGHTS["sr"], sr["sub"]),
    ]
    detail, base = [], 0.0
    for name, w, sub in parts:
        sub = clip(ind.fnum(sub, 0.0))
        pts = w * sub
        base += pts
        detail.append({"item": name, "weight": w, "sub": round(sub, 3), "points": round(pts, 2)})

    adj, adj_notes = 0.0, []
    if wt["trend"] == "多头" and phase in ("缩量回踩企稳", "放量突破"):
        adj += 8.0
        adj_notes.append(f"周线多头 × 日线{phase}，多周期共振 +8")
    if wt["trend"] == "空头" and base > 20:
        adj += 20.0 - base
        adj_notes.append(f"周线空头，日线反弹只做短线，得分封顶 +20（扣 {base - 20:.1f}）")
    if trend["new_low20"] and wt["trend"] == "空头":
        adj -= 5.0
        adj_notes.append("周线空头 + 日线创20日新低，破位加速 -5")

    score = clip(base + adj, -100, 100)
    signal = next(s for th, s in SIGNAL_BANDS if score >= th)

    # ---- 价位 -------------------------------------------------------------
    ma20, hi20, hi60 = trend["ma20"], ind.last(d, "HIGH20"), ind.last(d, "HIGH60")
    entry = build_entry(signal, phase, close, ma20, hi20, sr)
    stop = build_stop(close, ma20, atr["low10"], atr["atr14"])
    entry_price = ind.fnum(entry.get("price")) if entry.get("price") else close
    targets = build_targets(entry_price, stop["price"], hi20, hi60)
    mk = market or market_temperature(last_date)
    coeff = mk.get("position_coeff", 0.6)
    pos = position_plan(entry_price, stop["price"], equity, coeff)
    if signal in ("减仓", "卖出"):
        pos.update({"pct": 0.0, "shares": 0, "lots": 0})

    # ---- 理由 -------------------------------------------------------------
    s1 = (sr.get("supports") or [None])[0]
    r1 = (sr.get("resistances") or [None])[0]
    if macd["cross"] == "无":
        cross_txt = "无交叉"
    else:
        ago = macd.get("cross_bars_ago")
        cross_txt = f"{macd['cross']}（{ago}根前）" if ago is not None else macd["cross"]
    if wt.get("wma20") is None:
        w_reason = (f"周线{wt['trend']}（仅 {wt.get('bars')} 根周线，周MA20 不可用）："
                    f"周收盘 {fmt(wt.get('close'))}，周MA5/10 "
                    f"{fmt(wt.get('wma5'))}/{fmt(wt.get('wma10'))}，"
                    f"周MACD {'多头' if (wt.get('wdif') or 0) > (wt.get('wdea') or 0) else '空头'}。")
    else:
        w_reason = (f"周线{wt['trend']}：周收盘 {fmt(wt.get('close'))}，周MA20 {fmt(wt.get('wma20'))}"
                    f"（{fmt_pct(ind.pct(wt.get('close'), wt.get('wma20')))}），周MA20 四周斜率 "
                    f"{fmt_pct(wt.get('ma20_slope4w'))}，"
                    f"周MACD {'多头' if (wt.get('wdif') or 0) > (wt.get('wdea') or 0) else '空头'}。")
    reasons = [
        w_reason,
        f"日线{phase}：MA5/10/20/60 = {fmt(trend['ma5'])}/{fmt(trend['ma10'])}/"
        f"{fmt(trend['ma20'])}/{fmt(trend['ma60'])}，{trend['alignment']}，收盘距MA20 "
        f"{fmt_pct(trend['pct_vs_ma20'])}、距MA60 {fmt_pct(trend['pct_vs_ma60'])}；结构 {stc['structure']}。",
        f"MACD：DIF {fmt(macd['dif'], 4)} / DEA {fmt(macd['dea'], 4)}，{macd['zone']}，"
        f"{cross_txt}，柱体{macd['hist_dir']}"
        + (f"；{macd['divergence']['desc']}" if macd["divergence"].get("desc") else "；无顶/底背离") + "。",
        f"摆动指标：K {fmt(osc['k'])} / D {fmt(osc['d'])} / J {fmt(osc['j'])}（{osc['kdj_zone']}，"
        f"{osc['kdj_cross'] or '无交叉'}），RSI6 {fmt(osc['rsi6'])} / RSI12 {fmt(osc['rsi12'])}"
        f"（{osc['rsi_zone']}）。",
        f"量价：量比 {fmt(vol['vol_ratio'])}（前5日均量口径），" + "；".join(vol["tags"]) + "。",
        f"布林带：%B {fmt(boll['pct_b'], 3)}，带宽 {fmt(boll['bandwidth'])}%"
        f"（5日 {fmt_pct(boll['bw_chg5'])}，{boll['shape']}），价格位于{boll['position']}。",
        f"支撑压力：上方 {fmt(r1.get('price') if r1 else None)}"
        f"（{fmt_pct(r1.get('dist_pct') if r1 else None)}）"
        f"，下方 {fmt(s1.get('price') if s1 else None)}"
        f"（{fmt_pct(s1.get('dist_pct') if s1 else None)}）。",
        f"市场温度 {mk['label']}：全市场站上MA20 {fmt_pct(bval(mk, 'pct_above_ma20'), 1, sign=False)}、"
        f"20日涨跌中位数 {fmt_pct(bval(mk, 'median_ret20', 100.0))}"
        f"，仓位系数 {coeff}。",
    ]
    if pats:
        reasons.append("K线形态：" + "；".join(
            f"{p['date']} {p['pattern']}（{p['desc']}）" for p in pats[-3:]) + "。")
    keep = reasons[:3] + [r for r in reasons[3:] if abs(base) >= 5][:3]
    keep = reasons[:3] + [r for r in reasons[3:] if abs(base) >= 5][:3]
    kw = ("金叉", "死叉", "背离", "突破", "回踩", "超买", "超卖", "新高", "新低", "吞没", "星")
    reasons = (keep + [r for r in reasons[3:] if any(k in r for k in kw) and r not in keep])[:6]
    if len(reasons) < 3:
        reasons += [f"近{bars}根K线区间 {fmt(ind.last(d, 'low'))}~{fmt(ind.last(d, 'high'))}，"
                    f"5日涨跌 {fmt_pct(ind.last(d, 'RET5'))}，20日涨跌 {fmt_pct(ind.last(d, 'RET20'))}。",
                    f"ATR14 {fmt(atr['atr14'])}（占价 {fmt(atr['atr_pct'])}%），日均波动决定止损与仓位。",
                    f"OBV {fmt(ind.last(d, 'OBV'), 0)}，能量潮方向与价格{'同向' if (ind.last(d, 'RET20') or 0) >= 0 else '反向'}。"]

    # ---- 失效条件 ---------------------------------------------------------
    invalid = [f"收盘价跌破止损 {fmt(stop['price'])}（{fmt_pct(stop['pct'])}），本结论立即作废。"]
    if ma20 == ma20:
        invalid.append(f"日线收盘失守 MA20 {fmt(ma20)} 且 3 日内未收回，视为结构转弱。")
    if wt.get("wma20"):
        invalid.append(f"周线收盘跌破周MA20 {fmt(wt['wma20'])}，多头前提消失。")
    invalid.append("MACD 在零轴下方死叉，或 DIF 跌破前低，动能确认转空。")
    if mk.get("breadth"):
        invalid.append("全市场站上MA20 比例跌破 25%（宽度恶化），任何多头信号降级为观察。")
    if r1:
        invalid.append(f"放量（量比>1.5）冲高至 {fmt(r1.get('price'))} 后收回，视为假突破。")

    # ---- 数据质量 ---------------------------------------------------------
    qnotes = []
    if bars < 60:
        qnotes.append(f"仅 {bars} 根K线（<60）：MA60/MA120、周线MA20、结构判定均降级，结论可靠性低")
    elif bars <= 125:
        qnotes.append(f"仅 {bars} 根K线（<=125）：MA120 与 60 日高低点样本偏少，参考意义有限")
    if wt.get("bars", 0) < 20:
        qnotes.append(f"周线仅 {wt.get('bars')} 根：周线趋势判定降级")
    if wt.get("partial_week"):
        qnotes.append("当周未走完，周线最后一根为进行中数据")
    if sr.get("fallback"):
        qnotes.append("支撑压力无有效 pivot，退回 60 日高低点")
    tr = None
    if turnover:
        try:
            db = daily_basic(last_date)
            hit = db[db["ts_code"] == ts_code]
            if len(hit):
                tr = {"turnover_rate": ind.fnum(hit["turnover_rate"].iloc[0]),
                      "turnover_rate_f": ind.fnum(hit["turnover_rate_f"].iloc[0]),
                      "volume_ratio": ind.fnum(hit["volume_ratio"].iloc[0]),
                      "date": last_date, "source": "tushare daily_basic"}
            else:
                qnotes.append("daily_basic 无该代码换手率")
        except Exception as exc:
            qnotes.append(f"换手率获取失败({type(exc).__name__})，已跳过")
    result = {
        "schema": SCHEMA, "symbol": ts_code, "code": ts_code.split(".")[0],
        "name": stock_name(ts_code), "as_of": last_date, "requested_date": as_of,
        "generated_at": datetime.now().strftime("%Y-%m-%d %H:%M:%S"), "bars": bars,
        "window": {"start": first_date, "end": last_date},
        "data_quality": {"sufficient": bars >= 60, "bars": bars, "notes": qnotes},
        "price": {"close": ind.r2(close), "open": ind.r2(ind.last(d, "open")),
                  "high": ind.r2(ind.last(d, "high")), "low": ind.r2(ind.last(d, "low")),
                  "chg_pct": ind.r2(ind.last(d, "RET1")), "ret5": ind.r2(ind.last(d, "RET5")),
                  "ret20": ind.r2(ind.last(d, "RET20")), "vol": ind.last(d, "vol"),
                  "amount": ind.last(d, "amount")},
        "indicators": {
            "ma": {f"MA{p}": trend[f"ma{p}"] for p in (5, 10, 20, 60, 120)},
            "ema12": ind.r2(ind.last(d, "EMA12")), "ema26": ind.r2(ind.last(d, "EMA26")),
            "macd": {k: macd[k] for k in ("dif", "dea", "hist", "zone", "cross",
                                          "cross_bars_ago", "hist_dir")},
            "kdj": {k: osc[k] for k in ("k", "d", "j", "kdj_cross", "kdj_zone")},
            "rsi": {k: osc[k] for k in ("rsi6", "rsi12", "rsi24", "rsi_zone")},
            "boll": {k: boll[k] for k in ("upper", "mid", "lower", "pct_b", "bandwidth",
                                          "bw_chg5", "shape", "position")},
            "atr": {"atr14": atr["atr14"], "atr_pct": atr["atr_pct"],
                    "stop_atr2": atr["stop_atr2"]},
            "obv": ind.last(d, "OBV"),
            "obv_chg5_pct": ind.r2(ind.pct(ind.last(d, "OBV"), ind.prev(d, "OBV", 5))),
            "vol_ratio": vol["vol_ratio"], "high20": ind.r2(hi20),
            "low20": ind.r2(ind.last(d, "LOW20")), "high60": ind.r2(hi60),
            "low60": ind.r2(ind.last(d, "LOW60")), "turnover": clean(tr)},
        "trend": {"weekly": wt, "daily": trend, "structure": stc, "phase": phase, "quadrant": quad},
        "signals": {"macd": macd, "oscillator": osc, "volume": vol, "boll": boll,
                    "patterns": pats, "support_resistance": sr},
        "market": mk,
        "timing": {"signal": signal, "score": round(score, 1), "score_base": round(base, 1),
                   "score_adjust": round(adj, 2), "adjust_notes": adj_notes, "weights": WEIGHTS,
                   "score_detail": detail, "quadrant": quad, "reasons": reasons, "entry": entry,
                   "entry_price": round(entry_price, 2) if entry_price == entry_price else None,
                   "stop": stop["price"], "stop_detail": stop, "targets": targets,
                   "position_pct": pos["pct"], "position": pos, "invalidations": invalid},
        "disclaimer": DISCLAIMER,
    }
    return clean(result)

# --------------------------------------------------------------------------
# 报告
# --------------------------------------------------------------------------
def render_report(r: dict) -> str:
    t, p, tr, mk = r["timing"], r["price"], r["trend"], r["market"]
    inds, sig = r["indicators"], r["signals"]
    L = []
    L.append("=" * 64)
    L.append(f" {r['symbol']} {r['name']} · A股技术面择时")
    L.append(f" 数据截止 {r['as_of']} ｜ K线 {r['bars']} 根（{r['window']['start']} ~ {r['window']['end']}）"
             f" ｜ 生成 {r['generated_at']}")
    L.append("=" * 64)
    L.append(f"【结论】{t['signal']}  评分 {t['score']:+.1f}（区间 -100 ~ +100）")
    L.append(f" 象限 {t['quadrant']}")
    L.append(f" 市场 {mk['label']}（站上MA20 {fmt_pct(bval(mk, 'pct_above_ma20'), 1, sign=False)}"
             f" ｜ 20日涨跌中位数 {fmt_pct(bval(mk, 'median_ret20'))}）"
             f" -> 仓位系数 {mk.get('position_coeff')}")
    lots = t["position"].get("lots") or 0
    if t["position_pct"] <= 0:
        L.append(f" 建议仓位 0%（{t['signal']}，不新开仓；已有仓位按下方失效条件处置）")
    else:
        L.append(f" 建议仓位 {t['position_pct']}%（约 {t['position']['shares']} 股"
                 + (f" / {lots} 手" if lots else "") +
                 f"，账户 {t['position']['equity']:,.0f} 元、风险预算 {t['position']['risk_pct']}%"
                 f"×市场系数 {t['position']['market_coeff']}、上限 {t['position']['cap_pct']}%）")

    L.append("")
    L.append("【价位】")
    L.append(f" 现价 {fmt(p['close'])}（{fmt_pct(p['chg_pct'])}）  ｜  止损 {fmt(t['stop'])}（{fmt_pct(t['stop_detail']['pct'])}）")
    e = t["entry"]
    etype = {"pullback": "回踩买入", "breakout": "突破买入", "wait_confirm": "等确认",
             "no_new_long": "不新开仓"}.get(e.get("type"), e.get("type") or "-")
    if e.get("price"):
        L.append(f" 入场 {fmt(e['price'])}（区间 {fmt(e['zone'][0])} ~ {fmt(e['zone'][1])}，{etype}）")
    L.append(f" 条件 {e['condition']}")
    tg = t["targets"]
    tlabel = "参考目标(持仓者)" if t["signal"] in ("减仓", "卖出") else "目标"
    L.append(f" {tlabel} 1R {fmt(tg['r1'])} ｜ 2R {fmt(tg['r2'])} ｜ 前高 {fmt(tg['prior_high'])}"
             + (f"（{tg['r_multiple_prior']}R）" if tg.get("r_multiple_prior") is not None
                else "（入场即新高，无历史套牢盘参考）" if tg.get("prior_high") else ""))
    L.append(f" 止损构成 {t['stop_detail']['basis']}：" + " ｜ ".join(
        f"{k} {fmt(v)}" for k, v in t["stop_detail"]["components"].items()))

    L.extend(["", "【理由】"])
    for i, x in enumerate(t["reasons"], 1):
        L.append(f" {i}. {x}")

    L.extend(["", "【打分】(权重合计 100，得分 -100 ~ +100)"])
    for d in t["score_detail"]:
        L.append(f" {pad(d['item'], 14)}{d['weight']:>3} × {d['sub']:+.2f} = {d['points']:+6.2f}")
    L.append(f" {'加权合计':<12}{t['score_base']:+7.2f}" +
             (f" ｜ 共振/封顶调整 {t['score_adjust']:+.2f}" if t["score_adjust"] else "") +
             f" ｜ 最终 {t['score']:+.1f}")
    for n in t["adjust_notes"]:
        L.append(f"   - {n}")

    L.extend(["", "【指标快照】"])
    ma = inds["ma"]
    L.append(" 均线    " + " ｜ ".join(f"{k} {fmt(v)}" for k, v in ma.items()))
    L.append(f" EMA     EMA12 {fmt(inds['ema12'])} ｜ EMA26 {fmt(inds['ema26'])}")
    m = inds["macd"]
    L.append(f" MACD    DIF {fmt(m['dif'], 4)} ｜ DEA {fmt(m['dea'], 4)} ｜ 柱 {fmt(m['hist'], 4)}（{m['hist_dir']}） ｜ {m['zone']} ｜ {m['cross']}")
    k = inds["kdj"]
    L.append(f" KDJ     K {fmt(k['k'])} ｜ D {fmt(k['d'])} ｜ J {fmt(k['j'])} ｜ {k['kdj_zone']} ｜ {k['kdj_cross'] or '无交叉'}")
    rs = inds["rsi"]
    L.append(f" RSI     RSI6 {fmt(rs['rsi6'])} ｜ RSI12 {fmt(rs['rsi12'])} ｜ RSI24 {fmt(rs['rsi24'])} ｜ {rs['rsi_zone']}")
    b = inds["boll"]
    L.append(f" BOLL    上 {fmt(b['upper'])} ｜ 中 {fmt(b['mid'])} ｜ 下 {fmt(b['lower'])} ｜ %B {fmt(b['pct_b'], 3)} ｜ 带宽 {fmt(b['bandwidth'])}%（{b['shape']}）")
    a = inds["atr"]
    L.append(f" ATR     ATR14 {fmt(a['atr14'])}（{fmt(a['atr_pct'])}%）｜ close-2ATR {fmt(a['stop_atr2'])}")
    L.append(f" 量能    量比 {fmt(inds['vol_ratio'])} ｜ OBV {fmt(inds['obv'], 0)}（5日 {fmt_pct(inds['obv_chg5_pct'])}） ｜ 成交量 {fmt(p['vol'], 0)} 手 ｜ 成交额 {fmt(p['amount'], 0)} 千元")
    L.append(f" 高低    20日高 {fmt(inds['high20'])} ｜ 20日低 {fmt(inds['low20'])} ｜ 60日高 {fmt(inds['high60'])} ｜ 60日低 {fmt(inds['low60'])}")
    to = inds.get("turnover")
    L.append(" 换手    " + (f"{fmt(to['turnover_rate'])}%（自由流通 {fmt(to['turnover_rate_f'])}%，量比 {fmt(to['volume_ratio'])}，{to['source']}）"
                          if to else "未取（加 --turnover 从 daily_basic 取，需联网/Token）"))

    L.extend(["", "【周线】"])
    w = tr["weekly"]
    for n in w.get("notes", []):
        L.append(f" - {n}")
    L.append(f" 周线判定 {w['trend']}（{w.get('score'):+d} 分，{w.get('bars')} 根）")

    L.extend(["", "【信号明细】"])
    v = sig["volume"]
    L.append(" 量价    " + "；".join(v["tags"]))
    if sig["patterns"]:
        L.append(" 形态    " + "；".join(f"{x['date']} {x['pattern']}（{x['desc']}）" for x in sig["patterns"]))
    else:
        L.append(" 形态    近5日无典型形态")
    md, od = sig["macd"]["divergence"], sig["oscillator"]["rsi_divergence"]
    L.append(f" 背离    MACD {'顶背离' if md['top'] else '底背离' if md['bottom'] else '无'} ｜ RSI {'顶背离' if od['top'] else '底背离' if od['bottom'] else '无'}")
    s = sig["support_resistance"]

    def _lv(items):
        return "；".join(f"{fmt(x['price'])}（{fmt_pct(x['dist_pct'])}，{x['touches']}次触碰）"
                        for x in items) or "-"
    L.append(" 支撑    " + _lv(s["supports"]))
    L.append(" 压力    " + _lv(s["resistances"]))

    L.append("")
    L.append("【结论失效条件】")
    for x in t["invalidations"]:
        L.append(f" - {x}")

    if r["data_quality"]["notes"]:
        L.append("")
        L.append("【数据说明】")
        for x in r["data_quality"]["notes"]:
            L.append(f" - {x}")

    L.append("")
    L.append("【免责声明】" + r["disclaimer"])
    return "\n".join(L)

def batch_table(results: list) -> str:
    head = (pad("#", 4) + pad("代码", 12) + pad("名称", 10) + pad("信号", 10) + pad("评分", 9)
            + pad("现价", 10) + pad("入场", 10) + pad("止损", 10) + pad("仓位%", 8) + "象限")
    lines = [head, "-" * (disp_len(head) + 8)]
    for i, r in enumerate(results, 1):
        t = r["timing"]
        lines.append(
            pad(i, 4) + pad(r["symbol"], 12) + pad(r["name"] or "-", 10)
            + pad(t["signal"], 10) + pad(f"{t['score']:+.1f}", 9)
            + pad(fmt(r["price"]["close"]), 10)
            + pad(fmt(t["entry"]["price"]) if t["entry"].get("price") else "-", 10)
            + pad(fmt(t["stop"]), 10) + pad(f"{t['position_pct']:.1f}", 8)
            + t["quadrant"]
        )
    return "\n".join(lines)

# --------------------------------------------------------------------------
# CLI
# --------------------------------------------------------------------------
def parse_date(s):
    if not s:
        return None
    s = str(s).strip().replace("-", "").replace("/", "")
    if len(s) != 8 or not s.isdigit():
        raise argparse.ArgumentTypeError("日期格式应为 YYYYMMDD 或 YYYY-MM-DD")
    datetime.strptime(s, "%Y%m%d")
    return s

def main(argv=None):
    ap = argparse.ArgumentParser(
        description="A股技术指标分析与择时（本地前复权库 + 全市场宽度）",
        formatter_class=argparse.RawDescriptionHelpFormatter,
        epilog="示例:\n  python technical.py 600519 --days 250\n"
               "  python technical.py 000001 --json\n"
               "  python technical.py --batch codes.txt --days 250")
    ap.add_argument("code", nargs="?", help="股票代码，如 600519 / 000001.SZ / 920001")
    ap.add_argument("--batch", help="批量文件，每行一个代码（# 开头为注释）")
    ap.add_argument("--days", type=int, default=250, help="使用的K线根数（默认 250）")
    ap.add_argument("--date", type=parse_date, help="截止交易日 YYYYMMDD，只用该日及以前数据")
    ap.add_argument("--json", action="store_true", help="输出结构化 JSON")
    ap.add_argument("--out", help="把文本报告写入该 markdown 文件")
    ap.add_argument("--equity", type=float, default=1_000_000, help="账户权益（默认 100 万）")
    ap.add_argument("--turnover", action="store_true", help="联网从 daily_basic 取换手率")
    args = ap.parse_args(argv)

    if not args.code and not args.batch:
        ap.error("需要股票代码，或使用 --batch 指定批量文件")
    if args.days < 20:
        ap.error("--days 至少 20")

    if args.batch:
        p = Path(args.batch)
        if not p.exists():
            print(f"批量文件不存在: {p}", file=sys.stderr)
            return 1
        codes = []
        for line in p.read_text(encoding="utf-8-sig").splitlines():
            line = line.split("#")[0].strip()
            if line:
                codes.append(line.split()[0])
        if not codes:
            print("批量文件中没有有效代码", file=sys.stderr)
            return 1
        as_of = args.date or latest_trade_date()
        mk = market_temperature(as_of)
        results, errors = [], []
        for c in codes:
            try:
                results.append(analyze(c, args.days, args.date, args.equity,
                                       args.turnover, market=mk))
            except Exception as exc:
                errors.append({"code": c, "error": f"{type(exc).__name__}: {exc}"})
                print(f"[跳过] {c}: {type(exc).__name__}: {exc}", file=sys.stderr)
        results.sort(key=lambda r: r["timing"]["score"], reverse=True)
        last = results[0]["as_of"] if results else as_of
        if args.json:
            print(json.dumps(clean({"schema": SCHEMA, "as_of": last, "requested_date": args.date,
                                    "days": args.days, "count": len(results), "market": mk,
                                    "results": results, "errors": errors,
                                    "disclaimer": DISCLAIMER}), ensure_ascii=False, indent=2))
        else:
            print(f"批量技术面择时 ｜ 数据截止 {last} ｜ {len(results)} 只 ｜ "
                  f"市场温度 {mk['label']}（系数 {mk['position_coeff']}）\n")
            print(batch_table(results))
            cnt = Counter(r["timing"]["signal"] for r in results)
            print("\n信号分布：" + " ｜ ".join(f"{k} {v}" for k, v in cnt.most_common()))
            print("市场宽度：" + "；".join(mk["notes"]))
        if args.out:
            text = (json.dumps(clean({"as_of": last, "results": results}),
                               ensure_ascii=False, indent=2) if args.json else batch_table(results))
            Path(args.out).write_text(text, encoding="utf-8")
            print(f"\n已写入 {args.out}", file=sys.stderr)
        return 0

    try:
        r = analyze(args.code, args.days, args.date, args.equity, args.turnover)
    except DataError as exc:
        print(f"错误: {exc}", file=sys.stderr)
        return 2
    except Exception as exc:
        print(f"分析失败: {type(exc).__name__}: {exc}", file=sys.stderr)
        return 2

    if args.json:
        print(json.dumps(r, ensure_ascii=False, indent=2))
    else:
        report = render_report(r)
        print(report)
        if args.out:
            Path(args.out).write_text(report + "\n", encoding="utf-8")
            print(f"\n已写入 {args.out}", file=sys.stderr)
    return 0

if __name__ == "__main__":
    sys.exit(main())

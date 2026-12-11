"""v3 的两个新方案（B：12-1 动量 + 行业相对强弱；C：上涨趋势缩量回踩）。

只做“信号计算”，不做组合与下单；评估交给 validate_v3.py。

B 的设计
--------
- 12-1 动量：`P(t-20) / P(t-250) - 1`（剔除最近一个月，避免短期反转污染）
- 6-1 动量：`P(t-20) / P(t-125) - 1`
- 行业相对强弱 RS60：个股 60 日收益 − 所属行业 60 日收益中位数
- 两个版本：等权分位组合（B_raw）与再除以 60 日波动率（B_vol）

C 的设计
--------
上涨趋势中的缩量回踩：
  1. 趋势：收盘 > MA60，MA20 > MA60，MA60 较 20 日前抬升
  2. 回踩：收盘在 MA20 的 -5% ~ +2% 区间，且距 20 日高点回撤 2%~15%
  3. 缩量：近 3 日均量 / 近 20 日均量 ≤ 0.7
  4. 不过热：RSI14 < 70
"""

from __future__ import annotations

import numpy as np
import pandas as pd


def _rsi(close: np.ndarray, n: int = 14) -> float:
    if len(close) < n + 1:
        return np.nan
    diff = np.diff(close[-(n + 1):])
    gain = np.where(diff > 0, diff, 0).mean()
    loss = np.where(diff < 0, -diff, 0).mean()
    if loss == 0:
        return 100.0
    rs = gain / loss
    return 100 - 100 / (1 + rs)


def momentum_components(df: pd.DataFrame) -> dict | None:
    """B 方案的原始分量；数据不足 260 根返回 None。"""
    close = df["close"].to_numpy(dtype=float)
    if len(close) < 260:
        return None
    mom12 = close[-21] / close[-251] - 1
    mom6 = close[-21] / close[-126] - 1
    ret60 = close[-1] / close[-61] - 1
    logret = np.diff(np.log(close[-61:]))
    vol60 = float(np.std(logret, ddof=1) * np.sqrt(252))
    return {"mom12": mom12 * 100, "mom6": mom6 * 100, "ret60": ret60 * 100,
            "vol60": vol60 * 100}


def pullback_signal(df: pd.DataFrame, shrink_th: float | None = 0.7,
                    pull_lo: float = -0.05, pull_hi: float = 0.02,
                    dd_lo: float = -0.15, dd_hi: float = -0.02) -> dict | None:
    """C 方案：上涨趋势 + 缩量回踩。数据不足 130 根返回 None。

    shrink_th=None 时不强制缩量，只把量比作为参考字段返回。
    """
    if len(df) < 130:
        return None
    close = df["close"].to_numpy(dtype=float)
    vol = df["vol"].to_numpy(dtype=float)

    ma20 = close[-20:].mean()
    ma60 = close[-60:].mean()
    ma60_prev = close[-80:-20].mean()
    high20 = close[-20:].max()
    vol20 = vol[-20:].mean()
    vol3 = vol[-3:].mean()
    rsi14 = _rsi(close[-15:])

    trend = bool(close[-1] > ma60 and ma20 > ma60 and ma60 > ma60_prev)
    pull = bool(pull_lo <= close[-1] / ma20 - 1 <= pull_hi)
    dd = bool(dd_lo <= close[-1] / high20 - 1 <= dd_hi)
    shrink = bool(vol3 / vol20 <= shrink_th) if (shrink_th is not None and vol20 > 0) else None
    gone = True if shrink_th is None else shrink
    cool = bool(rsi14 < 70) if rsi14 == rsi14 else False

    return {
        "trigger": bool(trend and pull and dd and gone and cool),
        "trend": trend, "pullback": pull, "drawdown": dd,
        "shrink": shrink, "cool": cool,
        "pct_ma20": round((close[-1] / ma20 - 1) * 100, 2),
        "pct_high20": round((close[-1] / high20 - 1) * 100, 2),
        "vol_ratio": round(vol3 / vol20, 2) if vol20 > 0 else None,
        "rsi14": round(rsi14, 1) if rsi14 == rsi14 else None,
        "trend_only": bool(trend),
    }


# ---------------------------------------------------------------------------
# C2：按用户给定的六条件（全部按当日收盘价测算）
#   1. 周线 MACD 红柱（hist > 0，含当周未走完）
#   2. 日线 MACD DIF > 0
#   3. KDJ 的 J < 13
#   4. 收盘价 > MA60
#   5. 近期低点抬高、高点抬高（swing 为主，窗口法兜底）
#   6. 当日成交量 < 前 5 日平均成交量
# ---------------------------------------------------------------------------
def _macd_series(close: pd.Series):
    ema12 = close.ewm(span=12, adjust=False).mean()
    ema26 = close.ewm(span=26, adjust=False).mean()
    dif = ema12 - ema26
    dea = dif.ewm(span=9, adjust=False).mean()
    hist = (dif - dea) * 2
    return dif, dea, hist


def _higher_lows_highs(d: pd.DataFrame, span: int = 2, lookback: int = 60):
    """返回 (结构是否抬高, 使用的方法)。先用 swing 点，点不够用 10 日窗口。"""
    low = d["low"].to_numpy(float)[-lookback:]
    high = d["high"].to_numpy(float)[-lookback:]
    lows, highs = [], []
    for i in range(span, len(low) - span):
        if low[i] == low[i - span:i + span + 1].min():
            lows.append(low[i])
        if high[i] == high[i - span:i + span + 1].max():
            highs.append(high[i])
    if len(lows) >= 2 and len(highs) >= 2:
        return bool(lows[-1] > lows[-2] and highs[-1] > highs[-2]), "swing"
    l_now, l_prev = d["low"].tail(10).min(), d["low"].iloc[-20:-10].min()
    h_now, h_prev = d["high"].tail(10).max(), d["high"].iloc[-20:-10].max()
    return bool(l_now > l_prev and h_now > h_prev), "window"


def c2_signal(df: pd.DataFrame) -> dict | None:
    """用户定义的 C2 六条件。数据不足 130 根或周线不足 35 根返回 None。"""
    if df is None or len(df) < 130:
        return None
    d = df.copy()
    d["date"] = pd.to_datetime(d["date"])
    close = d["close"]

    # 日线 MACD
    dif, dea, hist = _macd_series(close)
    dif_last = float(dif.iloc[-1])

    # 周线 MACD（含当周，W-FRI）
    w = (d.set_index("date")
         .resample("W-FRI")
         .agg({"open": "first", "high": "max", "low": "min",
               "close": "last", "vol": "sum"})
         .dropna(subset=["close"]))
    if len(w) < 35:
        return None
    _, _, whist = _macd_series(w["close"])
    w_hist = float(whist.iloc[-1])

    # KDJ(9,3,3)
    low9 = d["low"].rolling(9).min()
    high9 = d["high"].rolling(9).max()
    rsv = (close - low9) / (high9 - low9) * 100
    k = rsv.ewm(alpha=1 / 3, adjust=False).mean()
    dd = k.ewm(alpha=1 / 3, adjust=False).mean()
    j = float((3 * k - 2 * dd).iloc[-1])

    ma60 = float(close.tail(60).mean())
    struct_ok, struct_method = _higher_lows_highs(d)
    v_prev5 = float(d["vol"].iloc[-6:-1].mean())
    v_today = float(d["vol"].iloc[-1])
    vol_ok = bool(v_today < v_prev5) if v_prev5 > 0 else False

    conds = {
        "weekly_macd_red": bool(w_hist > 0),
        "daily_dif_pos": bool(dif_last > 0),
        "j_below_13": bool(j < 13),
        "above_ma60": bool(close.iloc[-1] > ma60),
        "higher_lows_highs": struct_ok,
        "volume_below_ma5": vol_ok,
    }
    return {
        "trigger": all(conds.values()),
        "conditions": conds,
        "j": round(j, 2),
        "dif": round(dif_last, 4),
        "weekly_hist": round(w_hist, 4),
        "ma60": round(ma60, 2),
        "close": round(float(close.iloc[-1]), 2),
        "pct_ma60": round((float(close.iloc[-1]) / ma60 - 1) * 100, 2),
        "vol_ratio5": round(v_today / v_prev5, 2) if v_prev5 > 0 else None,
        "struct_method": struct_method,
    }


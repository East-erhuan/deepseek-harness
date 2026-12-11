"""技术面择时 v2：在 v1 打分上叠加「过热惩罚 + 市场 regime 门控」。

设计目标（针对 v1 实测暴露的问题）
--------------------------------
1. v1 与过去 20 日涨幅秩相关 0.70+，本质追涨；2026-06-30 高分组未来 20 日
   跑输低分组 28.6pp。v2 对「短期涨幅过大 / 偏离 MA20 过远」扣分。
2. v1 的市场温度只作用于仓位，不作用于信号；弱市仍大量出买入。
   v2 在宽度 <30% 时把总分封顶 15（最高只能到「观察」），30%~45% 封顶 35。
3. 保留 v1 的全部逻辑，v2 只是后处理，可逐项开关，便于归因。

用法::

    from technical_v2 import analyze
    r = analyze("600519", days=250)
    r["timing"]["score"]      # v2 分
    r["timing"]["score_v1"]   # 原分
    r["timing"]["overlay"]    # 扣分明细
"""

from __future__ import annotations

import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import technical as base  # noqa: E402

# ---- 参数（可调，默认值来自 2026-06-30 失败样本的回看） ----
OVERHEAT_RET20 = 25.0      # 20 日涨幅超过 25% 开始扣分（%）
OVERHEAT_RET20_CAP = 20.0
OVERHEAT_MA20 = 15.0       # 收盘高于 MA20 超过 15% 开始扣分（%）
OVERHEAT_MA20_CAP = 15.0
OVERHEAT_TOTAL_CAP = 30.0
WEAK_BREADTH = 0.30        # 站上 MA20 比例 <30% → 封顶 15
MID_BREADTH = 0.45         # <45% → 封顶 35
CAP_WEAK = 15.0
CAP_MID = 35.0


def _signal(score: float) -> str:
    return next(s for th, s in base.SIGNAL_BANDS if score >= th)


def overlay(r: dict, use_gate: bool = True) -> dict:
    """对 v1 结果做后处理，返回 v2 分与扣分明细。"""
    score = float(r["timing"]["score"])
    ret20 = float(r["price"].get("ret20") or 0.0)
    pct_ma20 = float(r["trend"]["daily"].get("pct_vs_ma20") or 0.0)

    pen_ret = min(OVERHEAT_RET20_CAP, max(0.0, (ret20 - OVERHEAT_RET20) * 1.0))
    pen_ma = min(OVERHEAT_MA20_CAP, max(0.0, (pct_ma20 - OVERHEAT_MA20) * 1.0))
    penalty = min(OVERHEAT_TOTAL_CAP, pen_ret + pen_ma)
    score_heat = score - penalty

    breadth = (r.get("market", {}).get("breadth") or {}).get("pct_above_ma20")
    cap = None
    if use_gate and breadth is not None:
        if breadth < WEAK_BREADTH:
            cap = CAP_WEAK
        elif breadth < MID_BREADTH:
            cap = CAP_MID
    score_v2 = min(score_heat, cap) if cap is not None else score_heat
    score_v2 = max(-100.0, min(100.0, score_v2))
    return {
        "score": round(score_v2, 1),
        "score_v1": round(score, 1),
        "score_heat": round(score_heat, 1),
        "penalty": round(penalty, 1),
        "penalty_ret20": round(pen_ret, 1),
        "penalty_ma20": round(pen_ma, 1),
        "cap": cap,
        "breadth_ma20": breadth,
        "signal": _signal(score_v2),
        "signal_v1": r["timing"]["signal"],
    }


def analyze(code, days: int = 250, as_of: str | None = None, equity: float = 1_000_000,
            turnover: bool = False, market: dict | None = None, df=None,
            use_gate: bool = True) -> dict:
    """v1 analyze + v2 后处理。返回结构与 v1 一致，timing 里多 score_v1/overlay。"""
    r = base.analyze(code, days=days, as_of=as_of, equity=equity, turnover=turnover,
                     market=market, df=df)
    ov = overlay(r, use_gate=use_gate)
    out = dict(r)
    out["timing"] = dict(r["timing"])
    out["timing"]["score_v1"] = ov["score_v1"]
    out["timing"]["score"] = ov["score"]
    out["timing"]["signal_v1"] = ov["signal_v1"]
    out["timing"]["signal"] = ov["signal"]
    out["timing"]["overlay"] = ov
    # 信号降级后不再给新开仓建议
    if ov["signal"] in ("减仓", "卖出"):
        out["timing"]["position_pct"] = 0.0
        out["timing"]["position"] = {**out["timing"].get("position", {}), "pct": 0.0,
                                     "shares": 0, "lots": 0}
    return out


if __name__ == "__main__":
    import json
    code = sys.argv[1] if len(sys.argv) > 1 else "600519"
    r = analyze(code)
    print(json.dumps({k: r["timing"][k] for k in
                      ("signal", "signal_v1", "score", "score_v1", "overlay")},
                     ensure_ascii=False, indent=2))

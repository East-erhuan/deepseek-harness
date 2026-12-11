# Information Risk Measurement for A-Share Quant

## Knowledge Chain

```
PIN (Easley et al. 1996) — classic model
  ├─→ Modified PIN (郑振龙 & 杨伟 2009) — adds "market order flow shock" motive
  └─→ VPIN (Easley, López de Prado, O'Hara 2012) — volume-synchronized, real-time
```

## Why This Matters for QA191 / Style Rotation

**Core insight**: High-turnover stocks have LOWER information risk (NPIN).
Not because informed trading is less absolute, but because liquidity dilutes it.

Modified PIN on A-shares (2015-2018, by turnover quintile):

| Turnover | NPIN (info risk) | PMOS (market shock share) |
|----------|-----------------|--------------------------|
| Lowest   | 0.12            | 0.20                     |
| Q2       | 0.08            | 0.18                     |
| Q3       | 0.07            | 0.16                     |
| Q4       | 0.06            | 0.14                     |
| Highest  | 0.06            | 0.12                     |

**Implication**: QA191's all-A-2000 pool (sorted by turnover) is not just a liquidity filter — it's an adverse-selection filter. Low-turnover stocks have 2x the information risk.

## Classic PIN's Fatal Flaw

Classic PIN assumes only 2 trading motives (informed + uninformed). This implies buy/sell volumes should be **negatively correlated** (bad news → sells surge, buys drop).

Real A-share data: buy/sell volumes are **POSITIVELY correlated** (both rise on active days, both fall on quiet days).

Modified PIN adds a 3rd motive: **market order flow shock** (λ parameter) — public events (policy, index rebalancing) that cause both sides to surge simultaneously. This fixes the correlation sign and prevents PIN from overestimating information risk.

## VPIN: The Practical Proxy

VPIN is a fast, non-parametric version. Instead of estimating latent parameters via MLE, it directly computes:

```
VPIN = |2 × Σ(v_i × Φ(δp_i/σ)) - VBS| / total_volume
```

Where δp_i = price range within volume bucket i, and Φ = normal CDF.
Intuition: larger price moves within a volume bucket → more informed trading probability.

**Key advantage**: Computable from 1-minute bars (Tushare `stk_mins`, 2000+ points required).
No MLE optimization needed — real-time capable.

## Practical Applications

1. **QA191 stock filter**: Add "avg daily turnover > 1%" or "avg daily amount > 50M" as hard constraint — not just for execution, but for adverse selection protection.

2. **FG enhancement**: Low FG + high VPIN = panic + informed selling → strong cash signal. Low FG + low VPIN = just liquidity drought → possible bounce, don't over-cash.

3. **Style rotation**: Compute VPIN separately for CSI300/CSI500/ChiNext. Divergence signals style rotation. All-three-spike = systemic crisis → unified cash.

4. **VPIN as crash predictor**: Original paper showed VPIN spiked hours before 2010 Flash Crash. Test on A-share: did VPIN spike before 2024.1 crash? Before 2024.9.24 rally?

## Implementation Difficulty

- Modified PIN: requires daily tick-level buy/sell direction data → Tushare unavailable, MLE complex → NOT feasible
- VPIN: requires 1-min bars only → Tushare `stk_mins` (8120 points sufficient) → FEASIBLE now
- Recommended: pilot VPIN on CSI300 1-min data first, test crash prediction power before full commitment

## References

- Easley, Kiefer, O'Hara, Paperman (1996). Liquidity, information and infrequently traded stocks. *Journal of Finance*.
- Easley, López de Prado, O'Hara (2012). Flow Toxicity and Liquidity in a High-frequency World. *Review of Financial Studies*.
- 郑振龙, 杨伟 (2009). 基于修正的PIN模型的股票信息风险测度研究. 厦门大学.
- GitHub VPIN implementation: `yt-feng/VPIN` (simplified, 1-min bar, Python 2.7 — needs rewrite)

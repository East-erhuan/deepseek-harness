# A-share Trading Cost Reference (Post-2023.8.28)

## Individual Stocks (A-share)

| Cost Item | Buy Side | Sell Side | Notes |
|-----------|----------|-----------|-------|
| **印花税** (Stamp Duty) | 0% | **0.05%** (万5) | Halved from 0.1% on 2023-08-28 |
| **佣金** (Commission) | **0.025%** (万2.5) | **0.025%** (万2.5) | Typical retail rate; floor ¥5 per trade |
| **过户费** (Transfer Fee) | **0.001%** (万0.1) | **0.001%** (万0.1) | Shanghai + Shenzhen, since 2022-04-29 |
| **Total One-Way** | **0.026%** (万2.6) | **0.076%** (万7.6) | |
| **Round-Trip** | | **0.102%** (千1.02) | |

## ETFs

| Cost Item | Buy Side | Sell Side |
|-----------|----------|-----------|
| 印花税 | 0% | 0% (A-share ETFs exempt since 2015) |
| 佣金 | 万0.5~万2.5 | 万0.5~万2.5 |
| 过户费 | 0% | 0% |

Conservative simulation rate: **0.04%** (万4) single-side for ETFs.

## Historical Mistake

Before this correction (2026-06-29), the QA191 simulation used `COST_RATE = 0.0015` (千1.5) as a single-side average. This was **3x too high** because:
1. Used old stamp duty rate of 千1 (should be 万5 since 2023.8.28)
2. Applied stamp duty to both buy and sell (should be sell-only)
3. Arithmetic in the comment didn't even add up (千1+万2.5+万0.5 = 千1.3 ≠ 千1.5)

Correct approach: separate buy and sell costs:
```python
COST_SELL = 0.00076  # 卖出: 印花税万5 + 佣金万2.5 + 过户费万0.1
COST_BUY  = 0.00026  # 买入: 佣金万2.5 + 过户费万0.1
cost = (len(sold) * COST_SELL + len(bought) * COST_BUY) / TOP_N
```

## Impact

For QA191 with ~35 stocks turnover/day (100万 portfolio, Top20 equal-weight):
- **Old (wrong)**: ¥2,625/day → ~15% annual cost
- **New (correct)**: ¥905/day → ~5.1% annual cost

# Signal Smoothing: FG EMA Pattern

## Problem

Oscillator-type signals built from daily ratios (e.g., advancers/decliners, up/down volume) produce violent single-day swings. Example from Style Rotation v4 FG formula:

```
ad_r = (advancers / decliners) × 50
```

On a day where 3 ETFs go up and 2 down: ad_r = 75. Next day, 2 up, 3 down: ad_r = 33. A **42-point swing** from a single day's direction change. This causes false-positive cash triggers and unnecessary turnover costs.

## Solution: EMA Smoothing

Apply exponential moving average to the raw signal before threshold comparison:

```python
FG_SMOOTH_ALPHA = 0.5  # half-life ~2 days
fg_smooth = ALPHA * fg_raw + (1 - ALPHA) * prev_fg_smooth
```

Store `fg_smooth` in position.json between runs. On first run (no previous), use raw value.

## Verified Results (Style Rotation v4, 2026-07-01)

| Date | Raw FG | Smooth FG | Without Smoothing | With Smoothing |
|------|--------|-----------|-------------------|----------------|
| 6/24 | 75 | 75 | 持仓 | 持仓 |
| 6/25 | 76 | 76 | 持仓 | 持仓 |
| 6/26 | 42 | 59 | **空仓** 🔴 | 持仓 |
| 6/29 | 75 | 67 | 持仓 | 持仓 |
| 6/30 | 75 | 71 | 持仓 | 持仓 |
| 7/1  | 41 | 56 | **空仓** 🔴 | 持仓 |

- **Saved**: 2 false cash triggers → ~¥800 turnover saved in 6 days
- **In a real crash** (FG 75→42→38→25→20): triggers cash on day 3-4 instead of day 2, extra exposure ~1-3%

## When to Use

- Any threshold-based signal built from daily ratios
- When false-positive triggers cost more than 1-2 days of delayed crash detection
- NOT appropriate for: signals that already have built-in smoothing (moving averages), or when the threshold IS the signal itself

## Alpha Selection

- α=0.3: very smooth, ~5-day half-life → too slow for daily signals
- **α=0.5: balanced**, 2-day half-life → recommended default
- α=0.7: light smoothing, 1-day half-life → minimal impact, close to raw

## Pitfalls

- The smoothed signal must be persisted (position.json) — if cron resets it, smoothing is lost
- Always log both raw and smoothed values for debugging
- True crash detection delay is ~1-2 days; verify this is acceptable for your strategy's risk tolerance

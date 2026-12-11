# Walk-Forward Validation

## What It Is

Walk-forward validation trains a model on expanding historical windows and tests on strictly subsequent out-of-sample periods. Unlike a single train/test split (e.g., train 2020-2024.3, test 2024.4+), walk-forward reveals whether the model genuinely generalizes or is overfitting to a specific market regime.

## The QA191 Revelation (2026-07-01)

**Single-split backtest**: Train 2020-2024.3 → Test 2024.4-2026.6 → Post-0409 Sharpe **9.12**

**Walk-forward** (6 windows, 6-month step, 500 CSI500 stocks):
```
2023H2: 年化11.6%  Sharpe 0.62  MaxDD -12.6%
2024H2: 年化1277%  Sharpe 5.65  MaxDD -6.3%
2025H2: 年化777%   Sharpe 7.36  MaxDD -4.4%
2026H1: 年化573%   Sharpe 5.31  MaxDD -8.7%
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
全程:    年化442%   Sharpe 4.88  MaxDD -12.6%
```

**The gap: 9.12 → 4.88. Single-split overestimated by 4.2 Sharpe points.**

## Why Single-Split Lied

The single split trained the model once on 2020-2024.3 and tested on 2024.4-2026.6. This period coincided with the Post-924 bull market — an extreme tail event. The model that happened to fit this regime looked like a miracle.

Walk-forward exposed the truth:
- **2023H2 (pre-924 normal market): Sharpe 0.62** — the model barely beat random
- **Post-924 extreme bull: Sharpe 5.65-7.36** — the model rode a rising tide
- The "9.12" single-split Sharpe was an artifact of training during normal markets and testing during a once-in-a-decade bull run

## What This Means

1. **Survivorship bias was the wrong suspect** — quantified at only 0.3-0.5 Sharpe points. The real crime was regime overfitting (4.2 points).
2. **QA191 is regime-dependent** — it works in strong trending markets (Post-924), not in normal/choppy markets (2023H2). This doesn't make it a bad strategy — it makes it a *situational* one.
3. **Walk-forward is not optional** — any backtest that doesn't do rolling-window validation is presenting fantasy numbers.

## Implementation

Script: `quant/FLRT/qa191_walkforward.py`

Key design choices:
- 6-month sliding windows with expanding training set
- Same model params as single-split (XGBoost, 300 trees, depth=5)
- Factor computation done once for full period, training subset per window
- Use `/tmp/` for SQLite DB to avoid WSL cross-filesystem slowness (750MB DB → 30s copy, 10x speedup)

## When to Use Walk-Forward

- **Mandatory** before any production deployment
- **Mandatory** when single-split Sharpe > 5 (suspiciously high numbers)
- **Mandatory** when the test period includes a known structural break (924, 0409)
- Skip for rapid experimentation — use single-split for iteration speed, walk-forward for final validation only

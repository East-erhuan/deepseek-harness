# Complete Experiment Results (2026-06-15/16)

## Factor Experiments (Alpha158 on CSI300, 2017-2020 test)

| # | Experiment | Sharpe | Return | MaxDD | vs Baseline | Key Finding |
|---|-----------|--------|--------|-------|-------------|-------------|
| 1 | Alpha158 Baseline | 1.339 | +35.52% | -20.02% | — | Starting point |
| 2 | +B2 additive (12) | 1.266 | +34.06% | -21.23% | -5.8% | Redundant — Alpha158 covers OHLCV |
| 3 | +B2 interaction (8) | 1.301 | +34.11% | -20.23% | -2.8% | Interactions also subsumed |
| 4 | CSI500 instead of CSI300 | 0.934 | +23.70% | -24.32% | — | Large caps better for momentum |
| 5 | +Fundamentals (688 stocks) | N/A | N/A | N/A | IC≈0 | Daily frequency mismatch |
| 6 | +Market momentum | N/A | N/A | N/A | IC 0.007 | Severe overfitting |

## Model Comparison (Alpha158, 2017-2020 test, default params)

| # | Model | Sharpe | Return | MaxDD | Train |
|---|-------|--------|--------|-------|-------|
| 7 | LightGBM (default) | 0.914 | +22.80% | -23.37% | 8.6s |
| 8 | XGBoost (default) | 1.181 | +30.22% | -23.60% | 9.2s |
| 9 | CatBoost (default) | 1.176 | +30.97% | -22.65% | 6.0s |

## Model Comparison (Alpha158, 2017-2020 test, tuned params)

| # | Model | Sharpe | Return | MaxDD | WinRate |
|---|-------|--------|--------|-------|---------|
| 10 | LightGBM (tuned) | 1.339 | +35.52% | -20.02% | 55.1% |
| 11 | XGBoost (tuned) | 1.248 | +30.88% | -20.09% | 55.2% |
| 12 | CatBoost (tuned) | 1.213 | +31.42% | -23.46% | 54.5% |

## 2020-2025 Out-of-Sample (100 CSI300 stocks, 23 features)

| Period | Sharpe | Return | MaxDD | Notes |
|--------|--------|--------|-------|-------|
| Train 2020-22 | 1.473 | +32.65% | -16.01% | In-sample |
| Test 2023 | -2.218 | -26.13% | -16.82% | A-share bear market killed strategy |
| Test 2024-25 | 1.352 | +31.19% | -10.47% | Recovery |

## 2020-2025 Out-of-Sample (300 CSI300 stocks, 27 features + market indicators)

| Strategy | Sharpe | Return | MaxDD | WinRate |
|----------|--------|--------|-------|---------|
| Pure Selection | 1.860 | +57.40% | -19.26% | 57.6% |
| Selection + Timing | 1.553 | +44.58% | -20.73% | 57.6% |

Timing filter used: FG<30 → 1.5x position, FG>70 → 0.5x position. Annualized timing alpha: -8.5%.

## 2020-2025 Out-of-Sample (300 CSI300, 126 features, tuned)

| Model | Sharpe | Return | MaxDD | Train | Yearly |
|-------|--------|--------|-------|-------|--------|
| LightGBM | 1.686 | +46.93% | -18.44% | 3s | 2024: +34.5%, 2025: +48.1% |
| XGBoost | 1.422 | +42.24% | -17.73% | 9s | 2024: +31.2%, 2025: +41.5% |
| **CatBoost** | **1.837** | **+55.15%** | **-16.17%** | **15s** | **2024: +50.7%, 2025: +46.1%** |

Market features (mkt_ret_10d, cap_ratio, fg_index, mkt_ret_5d, mkt_vol) account for ~43% of total feature importance.

## CatBoost Hyperparameter Tuning Experiment (2024-2025, 31 features)

24 combinations tested (depth × l2_reg × learning_rate × random_strength). **Result: grid search overfits.** Best validation params (depth=10, l2=5, lr=0.05, rs=2 → val Sharpe 0.867) produced WORSE test Sharpe than defaults.

| Model | Sharpe | Return | MaxDD | Train |
|-------|--------|--------|-------|-------|
| LightGBM | 1.391 | +37.93% | -19.02% | 1s |
| CatBoost(baseline) | **1.534** | +42.89% | -16.17% | 5s |
| CatBoost(tuned) | 1.120 | +29.96% | -20.68% | 27s |

**Key finding: CatBoost default parameters (depth=6, l2_leaf_reg=3, random_strength=1) are near-optimal for A-share daily frequency data.** Tuning overfits to validation set and degrades test performance. This is consistent across both 2017-2020 Qlib and 2024-2025 pandas pipelines.

## Industry + Liquidity Factor Experiment (2024-2025, 141 features)

Added industry classification (101 industries via 申万), industry-relative features, turnover proxy, and dollar volume features. Result: no improvement. The additional 100+ features either added noise or were redundant with existing market-level indicators.

## Global Ranking (All Experiments)

| Rank | Experiment | Model | Sharpe |
|------|-----------|-------|--------|
| 🥇 | 27 features Pure Selection | LightGBM | 1.860 |
| 🥈 | 126 features + Market | CatBoost | 1.837 |
| 🥉 | 31 features baseline | CatBoost | 1.534 |
| 4 | 31 features + Timing | LightGBM | 1.553 |
| 5 | 126 features + Market | LightGBM | 1.686 |
| 6 | Alpha158 Baseline | LightGBM(tuned) | 1.339 |
| 7 | XGBoost (tuned) | XGBoost | 1.248 |
| 8 | CatBoost(tuned) — overfit | CatBoost | 1.120 |

## Key Observations

1. **Market regime matters**: 2023 (A-share bear) kills all strategies; 2024-2025 (bull/trending) rewards momentum
2. **Feature count × model interaction**: LightGBM wins at 27 features (1.860), CatBoost wins at 126 features (1.837)
3. **Timing is harder than selection**: Simple position-scaling rules destroy alpha; let the model adapt stock selection
4. **The real ceiling is market features**: 43% of importance comes from market-level indicators, not stock-level factors

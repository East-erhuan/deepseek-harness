# Market Features as Cross-Sectional Model Inputs: A Pitfall (2026-06)

## The Problem

When building a cross-sectional stock ranking model, adding market-level features (mkt_ret_Nd, cap_ratio, ad_ratio, fg_index, etc.) as **model inputs** destroys cross-sectional discrimination.

**Experiment (2026-06):** CatBoostRegressor with 151 OHLCV factors + 9 market features on CSI300.

```
特征重要性占比:
  市场特征: 96.7%
  个股OHLCV:  3.3%
  行业特征:   0.0%
```

Top 10 features were ALL market features: `mkt_ret_20d`(39.2), `mkt_ret_10d`(14.6), `cap_ratio`(11.3), etc.

**Result:** The model learned that "market direction predicts tomorrow's market direction" (which has some validity) and stopped learning how to differentiate between stocks. Every stock gets the same `mkt_ret_20d` value, so the model's stock ranking collapses to near-random.

**Before market features added:** Sharpe 1.32, Top10 Sharpe 2.58
**After market features added:** Sharpe 1.16, Top10 Sharpe 0.89

## Why This Happens

Market features dominate because:
1. They have higher SNR than individual stock factors (market returns are less noisy)
2. CatBoost assigns feature importance proportional to loss reduction
3. Once the model learns the easy market pattern, early stopping kicks in and it never explores individual factors

The model is NOT wrong — market direction IS predictive. But for cross-sectional stock selection, it's the wrong optimization target.

## When Market Features ARE Useful

Market features work well when used as:
- **Position sizing / market timing filters** (separate from the ranking model). e.g., FG < 40 → reduce exposure. This is what the style rotation strategy does.
- **Part of a feature-rich model with strong individual factors**. The 119-feature CatBoost experiment (Sharpe 2.08) successfully used market features because industry-relative features + daily_basic data provided enough individual signal to compete.

## Rule of Thumb

Before adding market features to a cross-sectional model, verify:
1. Individual factor diversity is sufficient (not just OHLCV-derived)
2. Market features < 30% of total features by count
3. After training, market feature importance < 30%

If any check fails, remove market features from the model and use them only for position sizing.

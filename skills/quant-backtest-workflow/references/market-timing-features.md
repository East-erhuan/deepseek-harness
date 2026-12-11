# Market Timing Features (Fear-Greed + Active Cap)

## Summary

Market-level features (fear-greed index, active market cap ratio, market momentum) consistently dominate model importance (43%+) in A-share stock selection models. But their value is in **stock selection preference switching** — not position sizing / market timing.

## Fear-Greed Index (Computable from OHLCV)

No external data source needed. Build from CSI300 aggregate:

```python
# 1. % stocks above MA20
mkt = daily.pivot_table(values='close', index='trade_date', columns='ts_code')
pct_above_ma20 = (mkt > mkt.rolling(20).mean()).mean(axis=1) * 100

# 2. Advance/Decline ratio
adv_dec = (adv_count / dec_count.clip(1) * 50).clip(0, 100)

# 3. Volume ratio
vol_ratio = (vol_sum / vol_sum.rolling(20).mean() * 50).clip(0, 100)

# 4. New highs ratio
pct_high = (mkt == mkt.rolling(20).max()).mean(axis=1) * 100

# 5. Volatility (inverse)
vol_20d = mkt_ret.rolling(20).std().mean(axis=1) * np.sqrt(252)
vol_inverse = 100 - (vol_20d / vol_20d.max() * 100).clip(0, 100)

# Composite (0-100, higher = greedier)
fg_index = (pct_above_ma20 + adv_dec + vol_ratio + pct_high + vol_inverse) / 5
```

## Active Market Cap

```python
market['active_cap'] = market['amount_sum'].rolling(5).mean()
market['cap_ratio'] = market['active_cap'] / market['active_cap'].rolling(20).mean()
# >1 = market getting more active, <1 = cooling down
```

## Market Momentum

```python
mkt_avg_ret = mkt_ret.mean(axis=1)  # equal-weighted market return
for d in [1, 5, 10, 20]:
    market[f'mkt_ret_{d}d'] = mkt_avg_ret.rolling(d).mean()
```

## Verified Results (2024-2025, 300 CSI300 stocks)

### Feature Importance Rank (LightGBM, 126 features)

| Rank | Feature | Description |
|------|---------|-------------|
| 1 | mkt_ret_10d | 10-day market momentum |
| 2 | cap_ratio | Active market cap ratio |
| 3 | fg_index | Fear-greed composite |
| 4 | mkt_ret_5d | 5-day market momentum |
| 5 | mkt_ret_20d | 20-day market momentum |

Market features account for ~43% of total model importance.

### Timing Experiment

A simple threshold rule (FG<30 → buy more, FG>70 → sell) was tested:

| Strategy | Sharpe | Return | MaxDD |
|----------|--------|--------|-------|
| Pure Selection | 1.860 | +57.40% | -19.26% |
| Selection + Timing | 1.553 | +44.58% | -20.73% |

**Timing LOST money (-8.5% annualized alpha).** The rule reduced position during greed periods in a bull market, missing upside.

## Correct Usage

1. **As model features**: Let the model learn when to prefer momentum vs value stocks based on market state. This works — 43% importance is real.
2. **NOT as position scaling**: Simple threshold rules on market sentiment destroy alpha. The model already adapts its stock selection — don't second-guess it with crude position rules.

## When to Merge Into Stock Data

```python
# After computing market-level features, merge into stock-level dataframe:
data = data.merge(market_stats[['fg_index', 'cap_ratio', 'mkt_ret_5d', 'mkt_ret_20d']],
                  left_on='trade_date', right_index=True, how='left')
```

These become additional feature columns for every stock on every day — same value for all stocks on the same day, but the model learns to use them differently depending on stock characteristics.

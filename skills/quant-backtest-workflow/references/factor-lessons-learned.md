# Factor Experiments — Lessons Learned

## Why Simple OHLCV Factors Fail Against Alpha158

Alpha158's 158 factors encode momentum (Ref/ROC), pullback (Max/close ratio), volume patterns (Corr/Std/Sum), and trend strength across 5/10/20/30/60-day windows. Adding any naive factor derived from the same OHLCV data is typically **redundant** — it adds noise without new information.

### Failed Factor Categories (6 experiments, 0 improvements)

| Factor Class | Example | Sharpe Impact | Root Cause |
|---|---|---|---|
| Momentum + Pullback (additive) | B2: mom_60, pullback_60, vol_ratio | -5.8% | Alpha158's `Ref($close,60)/$close` and `Max($high,60)/$close` already encode identical information |
| Momentum × Pullback (interaction) | B2: pullback × vol_contraction | -2.8% | Interaction terms still use the same 2D price-volume space that Alpha158 has exhausted |
| Market cap subset | CSI500 instead of CSI300 | -30% | Smaller stocks have noisier price patterns; momentum factors work better in large-cap, liquid names |
| Fundamentals (daily freq) | ROE, gross margin, debt ratio | IC ≈ 0 | Quarterly/annual fundamentals have near-zero correlation with daily returns — frequency mismatch |
| Market momentum | 5d/10d/20d CSI300 avg return as factor | IC 0.007 (OOS) | Market beta has zero persistence — severe overfitting in-sample |
| Naive market timing | Fear-Greed threshold rule | Sharpe -19% | Timing rules in trending markets cause whipsawing; market features work better as **stock selection inputs** than position-scalers |

## When Custom Factors CAN Work

To improve on Alpha158, a factor must provide information Alpha158 **cannot compute**:

1. **Cross-sectional, cross-stock**: Industry momentum, sector rotation, supply-chain lead-lag. Alpha158 operates stock-by-stock.
2. **Non-OHLCV data**: Fundamentals at appropriate frequency (monthly/quarterly models), sentiment, macro indicators.
3. **Longer lookback windows**: Alpha158 maxes at 60 days. 120-day, 200-day momentum or 3-year growth trends are untapped.
4. **Proper frequency match**: If using quarterly fundamentals, predict quarterly returns — not daily.

## Feature Computation Pitfalls

### Pitfall 1: DataFrame construction with mismatched index

```python
# WRONG — produces all NaN:
def compute_features(df):
    df = df.sort_values('trade_date').reset_index(drop=True)
    c = df['close']
    f = {'mom_5': c / c.shift(5) - 1}
    return pd.DataFrame(f, index=df['trade_date'])
    # ^^^ Series have RangeIndex, but DatetimeIndex is passed — alignment fails!

# CORRECT:
def compute_features(df):
    df = df.sort_values('trade_date').reset_index(drop=True)
    c = df['close']
    f = {'mom_5': c / c.shift(5) - 1}
    result = pd.DataFrame(f)        # build with RangeIndex
    result.index = df['trade_date']  # then assign index
    result.index.name = 'trade_date'
    return result
```

Why: pandas DataFrame construction from a dict aligns series by index label. Series from `shift()`/`rolling()` on a `reset_index(drop=True)` DataFrame have default RangeIndex (0,1,2...). Passing a DatetimeIndex as `index=` forces alignment — RangeIndex labels don't match DatetimeIndex labels, so everything becomes NaN.

### Pitfall 2: sort_values without reset_index

```python
# WRONG:
df = df.sort_values('trade_date')  # index still in original (unsorted) order
c = df['close']
mom5 = c / c.shift(5)  # shift() uses old index, not sorted position!

# CORRECT:
df = df.sort_values('trade_date').reset_index(drop=True)
c = df['close']
mom5 = c / c.shift(5)  # shift() uses clean 0,1,2,... index
```

### Pitfall 3: Qlib instrument code mismatch

Qlib stores instruments as `SH600000` (uppercase prefix, no separator). Tushare expects `600000.SH`. Conversion:

```python
def qlib_to_ts(code):
    if code.startswith('SH'): return f"{code[2:]}.SH"
    elif code.startswith('SZ'): return f"{code[2:]}.SZ"
    return code

def ts_to_qlib(code):
    if code.endswith('.SH'): return f"SH{code[:-3]}"
    elif code.endswith('.SZ'): return f"SZ{code[:-3]}"
    return code
```

### Pitfall 4: Qlib prepare() receives a string key

When Qlib's `DatasetH.prepare('train')` is called, the `segments` parameter in an overridden `prepare()` method is just the string `'train'` — NOT a date tuple. Access the actual date range via `self.segments[segments]`.

## Fear-Greed Index: Usage Pattern

The FG index is useful as a **feature** (stock selection input), not as a **timing signal** (position sizing).

- As a feature: FG + active_cap_ratio + mkt_ret contribute 43% of model importance. They help the model adapt stock-picking style to market conditions.
- As a timing rule (FG<30 increase, FG>70 decrease): degraded Sharpe from 1.86 to 1.55 in 2024-2025 test. The rule missed upside in a trending bull market.

Rule: let the model learn when and how to use market-level features. Don't manually overlay threshold rules.

## CatBoost Tuning: Defaults Are Near-Optimal

**Finding (2024-2025, 31 features, 24-grid search):** CatBoost default parameters (depth=6, l2_leaf_reg=3, random_strength=1) are near-optimal for daily A-share frequency. Grid search on validation set (2023) overfits — best validation params (depth=10, l2=5, lr=0.05, rs=2) degrade test Sharpe from 1.534 → 1.120 (-27%).

**Consistent pattern:** Same overfitting occurred in both 2017-2020 Qlib pipeline and 2024-2025 pandas pipeline. CatBoost's Ordered Boosting is designed to resist overfitting — aggressive tuning defeats its built-in protections.

**Guideline:** Use CatBoost defaults for production. If tuning, use walk-forward validation (not single-split), and never tune more than 3 parameters simultaneously.

## Feature Count × Model Interaction

Pattern confirmed across 3 experiments:

| Features | LightGBM Sharpe | CatBoost Sharpe | Winner |
|----------|----------------|-----------------|--------|
| 27 | 1.860 | 1.534 | LightGBM |
| 31 | 1.391 | **1.534** | CatBoost |
| 126 | 1.686 | **1.837** | CatBoost |

**Rule:** Few features (<30) → LightGBM (leaf-wise efficiency). Many features (>50) → CatBoost (Ordered Boosting noise resistance).

## Python Background Process Buffering

When running long quant scripts in Hermes background processes, Python output buffering can hide all output (0 lines in process log even after 200+ seconds). Fix:

```bash
# Use -u flag for unbuffered output, redirect to file for later reading
python -u script.py > /tmp/output.log 2>&1
```

The `process(action='log')` capture may also be empty — fall back to file-based logging for long-running quant experiments.

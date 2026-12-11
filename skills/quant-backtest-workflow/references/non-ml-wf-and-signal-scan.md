# Non-ML Strategy WF Validation & Signal Optimization

## Pattern: Expanding-Window Parameter Scan

For strategies without ML training (e.g., ETF momentum rotation, FG-based timing),
Walk-Forward validation means: **parameter scanning per expanding window**.

```python
WINDOWS = [
    ('W1', train('2021-2023'), test('2024')),
    ('W2', train('2021-2024'), test('2025')),
    ('W3', train('2021-2025'), test('2026')),
]

for each window:
    for each param_combo in grid:
        train_result = backtest(train_period, param_combo)
        record(train_sharpe)
    
    best = argmax(train_results)
    test_result = backtest(test_period, best_params)
    record(best_params, test_sharpe)

# Stability check:
#   FG range across windows ≤ 3 → stable (no overfit)
#   FG range > 7 → serious drift (overfit to full period)
```

## Key Finding: Momentum Period Monotonicity (A-Share Style Rotation)

**Shorter momentum periods ALWAYS outperform longer ones.** Tested 9 period pairs [2,3] through [10,20]:

| Periods | Full Sharpe | MaxDD |
|---------|-------------|-------|
| [2,3]   | 5.52        | -10.5% |
| [3,5]   | 4.94        | -19.5% |
| [5,10]  | 4.74        | -20.1% |
| [10,20] | 4.20        | -20.7% |

**Sharpe decreases monotonically as periods lengthen. Drawdown increases monotonically.**

Reason: A-share style rotation is fast — capital flows shift in 2-3 days, not 2-3 weeks.
Longer momentum periods cause delayed exit signals, which is the primary source of large drawdowns.

**Rule: When optimizing momentum-based strategies, always start from the shortest feasible period pair and only extend if overfitting is a concern.**

## Key Finding: Fast FG (MA10) > Standard FG (MA20)

FG computed with MA10 (vs MA20) consistently improves Sharpe across all regimes:

| Regime  | Standard(MA20) | Fast(MA10) | Δ     |
|---------|---------------|------------|-------|
| Pre-924 | 4.45          | 4.64       | +0.19 |
| Post-924| 6.82          | 7.27       | +0.45 |
| Full    | 4.74          | 5.13       | +0.39 |

Exception: Post-0409 extreme trending market prefers MA20 (9.82 vs 9.38) — stability of longer lookback has value in one-directional markets.

## Joint Scan Pattern

Always scan multiple dimensions together, not one-at-a-time:

```python
# ✅ CORRECT: joint scan
for periods in MOM_PAIRS:
    for fg_mode in [standard, fast]:
        for fg_th in range(42, 49):
            result = backtest(periods, fg_mode, fg_th)

# ❌ WRONG: sequential one-dimension scans
# "first optimize momentum, then optimize FG" — misses interactions
```

Joint scan revealed that fast FG + [2,3] momentum is the winning combination;
scanning them separately would have missed this interaction.

## Vectorized Backtest Pattern

For ETF/signal-based strategies (no per-stock factor computation), 
vectorize the backtest loop with numpy for speed:

```python
def vec_backtest(prices, rets, fg_arr, mom_scores, fg_th, temp, start, end):
    """One backtest run in ~milliseconds"""
    # Pre-compute weight matrix for the full period
    valid_mask = (mom_scores.max(axis=1) > 0) & (fg_arr >= fg_th)
    z = mom_scores.sub(mom_scores.mean(axis=1), axis=0).div(...)
    e = np.exp(np.clip(z.values / temp, -50, 50))
    wr = e / e.sum(axis=1, keepdims=True)
    wr = np.clip(wr, FLOOR, CAP)
    
    # Slice to target window and iterate (fast — only ~1400 days)
    w_slice = wr[idx_pos]
    r_slice = rets.loc[idx_slice].values
    
    for i in range(n):
        if i % REBALANCE_FREQ == 0:
            target = w_slice[i]
            cost = np.abs(target - current_w).sum() * COST
            current_w = target.copy()
        port_ret[i] = np.dot(current_w, r_slice[i]) - cost
```

This enables scanning 500+ parameter combos in under 30 seconds.

## Provenance

- Style rotation WF validation: 2026-07-22, `style_rotation_wf.py`
- Signal optimization scan: 2026-07-22, `style_signal_scan.py`
- Both scripts in `quant/FLRT/`

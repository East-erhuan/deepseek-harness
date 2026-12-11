# CatBoost Ranking Pitfalls (2026-06)

## 1. CatBoostRanker vs CatBoostRegressor for Ranking

**YetiRank is NOT available on CatBoostRegressor.**

```python
# ❌ WRONG
from catboost import CatBoostRegressor
model = CatBoostRegressor(loss_function='YetiRank')
# → CatBoostError: Invalid loss_function='YetiRank': for regressor use RMSE, ...

# ✅ CORRECT
from catboost import CatBoostRanker, Pool
model = CatBoostRanker(loss_function='YetiRank')
```

## 2. Pool Objects Required for group_id

CatBoostRanker requires `Pool` objects with `group_id` parameter. Cannot pass `group_id` directly to `fit()`.

```python
train_pool = Pool(X_train, y_train, group_id=g_train)
val_pool = Pool(X_val, y_val, group_id=g_val)
model.fit(train_pool, eval_set=val_pool)
```

## 3. group_id Must Be Pre-Sorted by Group

The data must be sorted by group (trade_date) before creating group_id, otherwise CatBoost raises:

> `CatBoostError: queryIds should be grouped`

```python
# ✅ Must sort by trade_date first
sub = sub.sort_values('trade_date')
group_id = sub['trade_date'].astype(str).factorize()[0]
```

The `.factorize()` on sorted data ensures contiguous group IDs.

## 4. get_feature_importance() Requires Training Data

CatBoostRanker's `get_feature_importance()` needs the training Pool:

```python
# ❌ WRONG (works with CatBoostRegressor but not CatBoostRanker)
importance = model.get_feature_importance()
# → CatBoostError: Feature importance type EFstrType.LossFunctionChange requires training dataset

# ✅ CORRECT
importance = model.get_feature_importance(data=train_pool)
```

## 5. YetiRank vs RMSE for Weak Signals

**Finding:** When the underlying signal is weak (daily OHLCV factors), YetiRank does NOT outperform RMSE.

- RMSE (CatBoostRegressor): early-stops at 5 iterations, uses ~4-20 features
- YetiRank (CatBoostRanker): trains 424 iterations, learns a more complex model

But the ranking quality (Sharpe, IC) is NOT better with YetiRank. The extra capacity just fits noise more carefully. Top10 + RMSE achieved Sharpe 2.58 vs Top10 + YetiRank's 1.33 on the same Post-0409 test set.

**Guidance:** Use YetiRank when the feature set has genuine signal (e.g., fundamentals + sentiment + price). For pure OHLCV factors where Alpha158 already exhausts the signal, RMSE with CatBoostRegressor defaults is simpler and equally effective.

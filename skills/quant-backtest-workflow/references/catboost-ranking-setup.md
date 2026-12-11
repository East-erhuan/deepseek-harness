# CatBoost 排序损失（YetiRank）配置指南

> 基于 2026-06-22 Alpha191 个股选股实验的真实踩坑记录

## 为什么用排序损失

RMSE 损失在日频收益预测中信噪比极低——模型跑 5 轮就早停。YetiRank 优化的是"相对顺序"而非"绝对数值"，更适合截面选股任务。

## 完整代码模板

```python
from catboost import CatBoostRanker, Pool

# 1. 准备数据：必须按 group 排序（YetiRank 要求同一 group 的样本连续）
sub = feat_df[mask].sort_values('trade_date')
X = sub[factor_cols].fillna(0).astype(float)
y = sub['ret_5d']  # 目标：5日前瞻收益

# 2. group_id：每个交易日是一个排序组
group_id = sub['trade_date'].astype(str).factorize()[0]

# 3. Pool 封装
train_pool = Pool(X, y, group_id=group_id)

# 4. CatBoostRanker（不是 CatBoostRegressor！）
model = CatBoostRanker(
    iterations=500, learning_rate=0.03, depth=6,
    l2_leaf_reg=3, random_strength=1,
    loss_function='YetiRank',
    random_seed=42, verbose=100, early_stopping_rounds=50,
)
model.fit(train_pool, eval_set=val_pool)

# 5. 特征重要性：必须传 data
imp = model.get_feature_importance(data=train_pool)

# 6. 预测：直接用 predict() 即可，输出是排序分数
pred = model.predict(X_test)
```

## 三个致命坑

### 坑1：CatBoostRegressor 不支持 YetiRank
```
CatBoostError: Invalid loss_function='YetiRank': for regressor use RMSE...
```
**修复**：用 `CatBoostRanker`，不是 `CatBoostRegressor`。

### 坑2：group_id 不连续
```
CatBoostError: queryIds should be grouped
```
**修复**：数据必须按 `trade_date` 排序，确保同一 group 的样本连续。用 `sub.sort_values('trade_date')` 先行排序。

### 坑3：特征重要性报错
```
CatBoostError: Feature importance type requires training dataset
```
**修复**：`CatBoostRanker` 的 `get_feature_importance()` 必须传入 `data=train_pool`。

## 特征泄漏预防

```python
# 危险：ret_5d 既是目标又是特征
stock_factor_cols = [c for c in feat_df.columns 
                     if c not in ['ts_code','trade_date','next_ret','ret_5d','industry']]
#                                  ↑ 必须排除所有目标列       ↑
```

## 周频收益计算

从日频数据构建周频行业收益的正确方式：

```python
# 1. 用日收益反推净值曲线（cumprod）
ind_daily['nav'] = ind_daily.groupby('industry')['ret_1d'].transform(
    lambda x: (1 + x.fillna(0)).cumprod()
)

# 2. 取每周最后一个交易日
weekly = ind_daily.groupby(['industry', 'week']).last()

# 3. 周度前向收益 = 下周净值 / 本周净值 - 1
weekly['week_ret'] = weekly.groupby('industry')['nav'].transform(
    lambda x: x.shift(-1) / x - 1
)
```

**不要用** `.rolling(5)` + `next_ret` 拼接——next_ret 是日频前向收益，rolling 会跨周错位。

## 多维度评估模板

```python
# 必须包含的维度
metrics = {
    'ann': 年化收益, 'vol': 年化波动,
    'sharpe': 夏普, 'sortino': Sortino, 'calmar': Calmar,
    'mdd': 最大回撤, 'wr': 胜率, 'pf': 盈亏比,
    'beta': Beta, 'alpha': Jensen's Alpha,
    'ic_mean': IC均值, 'ic_ir': ICIR,
}
```

# 向量化参数搜索

## 问题

参数组合多（如 6×6×5×5×3×3=8100 组），逐日 Python 循环超时（>300s）。需要全向量化 NumPy 加速。

## 方法

### 1. 预计算所有信号（一次计算，全局复用）

```python
mom_signals = {}
for periods, name in mom_configs:
    for code in ETF_CODES:
        p = prices[code].values
        moms = [p[per:] / p[:-per] - 1 for per in periods]
        mom_signals[(name, code)] = np.nanmean(moms, axis=0)
```

### 2. Softmax 批量计算（NumPy 广播）

```python
# z-score 标准化 + softmax (全矩阵操作, 无循环)
z = (S - S.mean(axis=1, keepdims=True)) / (S.std(axis=1, keepdims=True).clip(1e-10))
e = np.exp(np.clip(z / temp, -50, 50))  # clip 防溢出
W = e / e.sum(axis=1, keepdims=True)
W = np.clip(W, wf, wc) / np.clip(W, wf, wc).sum(axis=1, keepdims=True)
```

### 3. 调仓模拟（索引更新）

```python
H = np.zeros((n_days, N))
H[rebalance_idx[0]] = W[rebalance_idx[0]]
for k in range(1, len(rebalance_idx)):
    prev, curr = rebalance_idx[k-1], rebalance_idx[k]
    H[prev+1:curr+1] = H[prev]  # 持有期不变
    H[curr] = W[curr]            # 调仓日更新
```

### 4. 日收益 = 持仓 × 收益 - 换手成本

```python
turnover_cost = np.zeros(n)
for k in range(1, len(rebalance_idx)):
    turnover_cost[rebalance_idx[k]] = np.abs(W[curr] - H[prev]).sum() * COST

daily_ret = np.sum(H * R, axis=1) - turnover_cost
```

## 性能

8100 组参数搜索：逐日 Python 循环 >300s → 全向量化 NumPy **4 秒**（~75x 加速）。

## 代码

参考 `E:\HERMES DOC\quant\FLRT\style_optimize_v3.py`（完整示例）

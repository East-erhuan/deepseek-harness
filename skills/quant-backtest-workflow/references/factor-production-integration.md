# 新因子验证 → 生产整合工作流

四步流程，从IC验证到生产代码修改的完整路径。

## Step 1: IC验证（因子评估）

在新数据源上计算IC，确定哪些因子有预测力：

```python
from factor_eval import FactorEvaluator, prepare_forward_returns

evaluator = FactorEvaluator(factor_df, factor_list, 'fwd_ret_10d')
evaluator.full_report()  # IC报告 + 分层回测 + 相关性矩阵
evaluator.ic_decay('factor_name', max_periods=[1, 3, 5, 10, 20])  # 衰减分析
```

**阈值**：|IC_IR| > 0.3 → 有效。实测最优因子IC_IR约-0.52（A股截面以反转为主）。

## Step 2: 特征重要性排名

在Walk-Forward训练后检查各因子的特征重要性。重要性排名末尾且接近0的因子应直接剔除。

**实测案例（8个新资金流因子）**：

| 因子 | IC验证 | WF重要性排名 | 结论 |
|------|--------|------------|------|
| amt_trend | IC_IR=-0.43 ✅ | R10→R17 | ✅ 保留 |
| amihud_20d | 100%WF窗口Top10 ✅ | R21→R24 | ✅ 保留 |
| liquidity_change | 50%WF窗口Top10 ✅ | R27→R32 | ✅ 保留 |
| vol_surge | IC_IR=-0.41 | R64-68 | ❌ 噪音 |
| vol_signal | IC_IR=-0.22 | R67 | ❌ 噪音 |
| vol_up/down_5d | 未独立测 | R64/69 | ❌ 噪音 |
| divergence_top/bottom | IC_IR=-0.34 | R70/71(0) | ❌ 完全无用 |

**规则**：重要性<1%且排名末尾的直接移除。本次8个因子只保留Top 3。

## Step 3: 生产代码三处修改

### 3a. 因子计算函数

在 `compute_stock_factors()` 中添加新因子：

```python
# ── 新增资金流因子 ──
amt5 = a.rolling(5).mean(); amt20 = a.rolling(20).mean()
f['amt_trend'] = amt5 / (amt20 + 1e-10)
amihud_raw = abs(ret) / (a + 1e-10) * 1e8
f['amihud_20d'] = amihud_raw.rolling(20).mean()
f['liquidity_change'] = f['amihud_20d'] / f['amihud_20d'].shift(20) - 1
```

### 3b. OHLCV列识别模式

因子列检测模式需扩展以捕获新因子名称：

```python
# ❌ 旧模式：新因子名不匹配
ohlcv_cols = [c for c in feat_df.columns if c.endswith('d') or 
              c.startswith(('macd','ma_','rsi','gap','intra','co_'))]

# ✅ 新模式：添加新因子前缀
ohlcv_cols = [c for c in feat_df.columns if c.endswith('d') or 
              c.startswith(('macd','ma_','rsi','gap','intra','co_',
                           'amt_trend','amihud','liquidity'))]
```

### 3c. 绕过因子降维

`factor_reduce.json` 白名单不包含新因子，降维后会过滤掉。需在降维后手动加回：

```python
# 因子降维后...
NEW_FLOW_FACTORS = ['amt_trend', 'amihud_20d', 'liquidity_change']
for nf in NEW_FLOW_FACTORS:
    if nf not in factor_cols and nf in feat_df.columns:
        factor_cols.append(nf)
```

## Step 4: 重训对比

用新旧因子集分别训练，对比特征重要性分布和模型表现。

**实测**（新旧池子各训一次）：

| 池子 | 训练样本 | 资金流重要性 | amt_trend排名 |
|------|---------|------------|-------------|
| 旧all2000（僵尸股多）| 1,440,482 | 6.0% | R10 |
| 新all2000（活跃股）| 1,495,526 | 5.7% | R17 |

新池子中排名更分散（R17而非R10），更健康——说明活跃股池中单因子不主导，多因子组合效应更强。

## 教训

- **重要性=0的因子毫无价值**，不应保留"以防万一"
- **新因子需双重验证**（IC分析 + 特征重要性），两者都通过才算有效
- **池子类型影响因子排名**：僵尸股多的池子中某些因子排名虚高（无流动性信号=所有股票同值=高区分力假象）

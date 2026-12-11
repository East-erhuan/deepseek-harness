# 因子降维：相关性分析与冗余剔除

## 问题

日频OHLCV因子池极易产生高度冗余。例如用6个窗口×7类因子格式（mom/ma_dev/vol/amp/pos/vr/ar）计算，62个OHLCV因子中有约60%是其他因子的高仿。冗余因子不增加信息量，但会引入噪音、稀释有效因子权重、加剧过拟合。

## 方法

### Step 1: 相关性分析

对OHLCV因子计算Pearson相关矩阵。取近期数据（如最近半年），采样200只股票，每只取最近30天，得到~6000行因子值，计算相关系数。

```python
corr_matrix = feat_df[ohlcv_cols].corr()
```

### Step 2: 识别高相关对

设定阈值（通常|r|>0.85），找出所有高相关因子对。

### Step 3: 冗余剔除

对每对高相关因子，保留XGBoost/CatBoost feature importance更高的那个，剔除另一个。使用现有模型的特征重要性作为依据——如果模型已经学会了哪个更有用，就用这个信息。

```python
for pair in high_corr_pairs:
    a, b = pair['col_a'], pair['col_b']
    if a in removed or b in removed:
        continue  # 已因其他对被剔除
    if imp_map[a] >= imp_map[b]:
        removed.add(b)
    else:
        removed.add(a)
```

### Step 4: 保留基本面因子

基本面因子数量少（~18个），且来自不同数据源，不做相关性剔除。只对OHLCV因子做降维。

### Step 5: 重新训练 + 回测验证

用精简后的因子集重新训练模型，跑完整回测对比。

## 实战结果（QA191, 2026-07）

| 指标 | 80因子 | 43因子 | 改善 |
|------|--------|--------|------|
| Post-0409 年化 | 147.5% | **176.4%** | +29pp |
| Post-0409 夏普 | 3.30 | **3.52** | +0.22 |
| Post-0409 Calmar | 11.44 | **17.88** | +6.44 |
| 最大回撤 | -12.9% | **-9.9%** | -3pp |
| 换手率 | ~80% | ~80% | 不变 |

**剔除的37个因子**：ma_dev_*(6全灭)、vr_*(6全灭)、rsi_*(4全灭)、ar_*(4)、pos_*(3)、部分长窗口动量/波动率、macd_dif、ma_5x20/10x60/20x120。

**保留的25个OHLCV因子**：mom(10/20/40d)、vol(5/10/40d)、amp(5/10/20/60d)、pos(10/60d)、dd(20/120d)、up(20/60/120d)、skew(20/60d)、ar(5/60d)、macd_bar、gap、intraday、co_ratio。

**关键发现**：换手率没因降维而改善，说明高换手是 Top20 排序漂移大决定的，与因子噪音无关。后续尝试的三种降换手方案均失败：

| 方案 | Post-0409 夏普 | vs 最优 | 结论 |
|------|------|------|------|
| **FREQ=2 (最优)** | **3.52** | — | ✅ 生产 |
| FREQ=3 | 3.07 | -0.45 | ❌ 信号衰减 |
| TopN=25 | 3.13 | -0.39 | ❌ 边缘股振荡 |
| 3日目标+FREQ=3 | 2.83 | -0.69 | ❌ 最差 |

结论：对 QA191 这类日频排名策略，换手率是 alpha 的结构性代价——砍换手等于砍 alpha。FREQ=2 + 1日目标 是本策略的最优配置。

## 实施清单

1. 编写因子相关性分析脚本（参考 `quant/FLRT/factor_reduce.py`）
2. 设定阈值 |r|>0.85
3. 剔除冗余 → 输出 `factor_reduce.json`（含 kept_factors 和 removed_factors）
4. 修改训练脚本：加载 factor_reduce.json，filter factor_cols
5. 修改回测脚本：同上
6. 重新训练 + 回测对比
7. 模拟盘脚本无需修改——它通过 `model_data['factor_cols']` 自动使用精简因子集

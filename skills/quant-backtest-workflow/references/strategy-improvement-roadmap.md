# QA191/Alpha191 策略改进完整路线图

> 来源：2026-07-02 全网搜索，68次搜索，覆盖 GitHub/ArXiv/学术数据库
> 完整报告：`03_量化策略/量化策略改进研究_20260702.md`（Obsidian）

## 当前状态

- 风格轮动v4.1：FG=44(EMA平滑α=0.5)，夏普7.62，ETF轮动
- QA191 v3：43因子XGBoost，全A2000池，Walk-Forward夏普4.88
- 核心问题：过拟合到Post-924行情、换手81%、双策略FG耦合

## 核心发现：AurumQ-RL 项目

GitHub: [yupoet/aurumq-rl](https://github.com/yupoet/aurumq-rl) — A股因子工程+ML选股框架，与当前架构高度重叠

**直接命中我们的坑：**
- Permutation Importance删特征后Sharpe暴跌-0.732（我们80→43可能删错了）
- 2018-2019数据零边际贡献（匹配我们Pre-924夏普0.62）
- 混入不同涨跌停制度板块→泛化崩溃（我们全A2000含创业板/科创板）
- LightGBM > XGBoost（我们只用XGBoost）
- 当前生产最佳：H1 mean_y +0.02882，T1_hit 55.8%

## 三阶段路线图

### P0：修地基（2026-07-02 ✅ 已完成）

| 行动 | 方法 | 预期 | 实际 | 状态 |
|------|------|------|------|------|
| Purged WF + DSR/PSR/PBO | 用`mlfinlab`或`oos-lab`库，purge=5d，计算过拟合概率 | 真实基线（可能再降20-40%） | Purge -0.11夏普，影响极小 | ✅ |
| LightGBM替代XGBoost | 直接换模型，其他参数不变 | AurumQ已验证LightGBM > XGBoost | +0.12夏普，幅度有限 | ✅ |
| 仅主板非ST训练 | 排除科创板/创业板（涨跌停20%），仅10%涨跌停股票 | 跨年泛化改善 | 夏普几乎不变 | ✅ |
| 因子暴露归因 | Fama-French回归，alpha p<0.05且beta<1 | 确保alpha纯度 | 脚本就绪待跑 | 🔲 |

**P0 结论**：三项改进合计夏普 +0.01。回测框架无结构性缺陷。真正瓶颈在 P1 的 labeling 和 loss function，不在模型选择和数据卫生。

### P1：核心改善（下周，1-2周）

| 行动 | 方法 | 预期 |
|------|------|------|
| Main-wave labeling | 替代简单forward return，标记主升浪为正例 | hit rate 4.88%→6.42% |
| 排序损失+换手惩罚 | `Loss = RankingLoss + λ×|rank变化|`，用LightGBM `lambdarank` | 换手81%→40-50% |
| Raw特征替代Rank-Z | 长panel用raw特征优于rank-z标准化（+5.97bps） | 增量alpha |
| exp-decay编码二值特征 | τ=10d，替代0/1直接输入 | 修复-33%准确率 |

### P2：增量增强（后续）

- 资金/筹码因子（融资余额、筹码集中度、股东户数）
- HMM市场状态择时（2-3状态，替代FG单信号）
- Top-K加权持仓替代等权（+7-10bps）
- Stacking多模型集成（XGBoost+LightGBM+CatBoost，IC+3-5%）
- Meta-Labeling减假阳性（López de Prado方法）
- 日内微观因子（尾盘动量、日内偏度、VWAP偏离）

## 方法论要点

- **DSR（Deflated Sharpe Ratio）**：考虑N次试验后的真实显著性，DSR>0.95可信
- **PBO（Probability of Backtest Overfitting）**：CSCV方法，>10%严重过拟合
- **Purged Walk-Forward**：训练/测试边界purge 5天，embargo 1%
- **Purged K-Fold CV**：每组独立训练+purge+embargo，得到夏普分布而非点估计

## P0 实验记录 (2026-07-02)

在 QA191 v3 (全A2000, XGBoost, WF 夏普 4.88) 上测试了四项改进：

| 实验 | 夏普 | vs 基线 | 结论 |
|------|------|---------|------|
| LightGBM 替代 XGBoost | 5.00 | +0.12 | 小幅改善 |
| Purge 5天 | — | -0.11 | 信息泄露不严重 |
| 主板池 (排除创业板/科创板) | — | 影响甚微 | 涨跌停制度差异不显著 |
| P0 合并 (LGBM+P5+主板) | 4.89 | +0.01 | 与基线持平 |
| **lambdarank + 五分位 (0702)** | **3.77** | **-1.11** | ❌ 负面，回退 |

**P0 结论:** 回测框架无结构性缺陷。lambdarank 路线已证伪。策略真正瓶颈在 Post-924 行情主导和换手率，应进入 P1 Main-wave labeling。

详见: `references/lambdarank-pitfall.md`

## 关键参考

- [AurumQ-RL](https://github.com/yupoet/aurumq-rl) — A股因子工程+ML选股
- [oos-lab](https://github.com/OutOfSampleLab/oos-lab) — PSR/DSR/PBO工具包
- [mlfinlab](https://github.com/hudson-and-thames/mlfinlab) — PurgedKFold实现
- López de Prado, "Advances in Financial Machine Learning" (2018)
- Bailey & De Prado, "The Deflated Sharpe Ratio" (2014)

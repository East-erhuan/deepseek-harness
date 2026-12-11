# Riskfolio-Lib：组合优化接入分析

仓库：`dcajasn/Riskfolio-Lib` (★4.4K, 活跃)

## 现状
QA191 v4 选出 Top20 股票，**等权分配**（每只 5%），风控仅有 FG 空仓过滤。

## Riskfolio-Lib 能力

### 层次化方法（最佳匹配）
| 方法 | 说明 | 需要预期收益？ |
|------|------|:---:|
| **HRP** | 层次风险平价 | ❌ 只需协方差 |
| HERC | 层次等风险贡献 | ❌ |
| HERC2 | HERC + 簇内等权 | ❌ |
| NCO | 嵌套聚类优化 | ✅ |

### 经典优化
| 方法 | 说明 |
|------|------|
| 均值-方差 | 经典有效前沿 |
| 均值-CVaR | 尾部风险优化 |
| 均值-CDaR | 最大回撤优化 |
| 风险平价 | 等风险贡献 |
| 风险预算 | 自定义风险分配 |
| Black-Litterman | 融合主观观点 |

支持 26 种凸风险度量，支持约束（最大持仓、行业约束等）。

### 相关性度量（用于层次聚类）
pearson, spearman, kendall, gerber1, gerber2, 绝对值版本, distance correlation, mutual information, tail dependence

## 推荐方案：HRP

Why HRP:
1. **不需要预期收益** — QA191 只做排序不做收益预测，HRP 只依赖协方差矩阵
2. **天然去集中** — 相关性高的股票自动聚簇，簇内分担风险
3. **稳健** — 不像均值-方差那样对输入参数极度敏感
4. **接入极轻** — 只改权重分配，不动 alpha 生成

### 伪代码接入
```python
import riskfolio as rp

# QA191 选出 top20 后，取过去60天收益
returns_60d = get_returns(top20_codes, 60)  # pd.DataFrame: 60 × 20

# HRP 优化
port = rp.HCPortfolio(returns=returns_60d)
w = port.optimization(model='HRP', codependence='pearson', rm='MV')

# 用 w 替代等权
```

### 备选方案
- **HERC** — 如果希望更灵活地控制簇内/簇间风险分配
- **均值-CVaR** — 如果希望量化尾部风险优化（需要预期收益估计）

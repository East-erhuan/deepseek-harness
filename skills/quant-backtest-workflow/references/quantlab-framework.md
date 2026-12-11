# QuantLab 统一回测框架

## 概述

2026-07 构建的统一量化回测基础设施。解决四个核心短板：

| 短板 | 解决方案 | 文件 |
|------|---------|------|
| 手写回测逻辑重复 | 统一 backtrader 适配层 | `quantlab.py` |
| 缺少资金面因子 | efinance 资金流因子模块 | `fundflow_factors.py` |
| 缺少因子评估 | IC/分层/衰减/相关性工具 | `factor_eval.py` |
| 缺少多时间框架 | ETF 轮动周线过滤器 | `etf_rotation_v5.py` |

## 文件索引

```
quant/
├── quantlab.py              # 统一回测引擎 (backtrader适配+AShareData+成本模型+绩效)
├── fundflow_factors.py      # 8个资金流/流动性因子
├── factor_eval.py            # 因子评估工具箱 (IC/分层/衰减/相关性)
├── qa191_v3_optimized.py     # QA191 迁移版 (33因子: 25原版+8新增)
├── etf_rotation_v5.py        # ETF风格轮动 v5 (日线+周线多时间框架)
├── efinance/                 # 东方财富免费API (龙虎榜/资金流向/季报)
├── backtrader/               # backtrader 回测引擎核心源码
└── ml4t_alpha_factors/       # ML4T 教材 Alpha因子参考代码
```

## quantlab.py — 统一回测引擎

**核心函数：**
- `load_stock_bulk(codes, start, end)` — 批量加载 A 股日线 → DataFrame
- `load_etf_data(codes, start, end)` — 批量加载 ETF 日线 → dict
- `AShareCost` — A 股交易成本类（个股卖万7.6/买万2.6，ETF万4）
- `compute_metrics(equity_curve)` — 15+ 绩效指标（Sharpe/Sortino/Calmar/Alpha/Beta/IR）
- `QuantLab` — 统一回测入口类

**关键细节：**
- SQLite `trade_date` 存储为 `YYYYMMDD`（无横线）
- 查询时需 `str(date).replace('-', '')` 转换
- backtrader 已安装在 `~/.hermes-docx-venv/`

## fundflow_factors.py — 资金流因子

**8 个新增因子（不依赖外部API）：**

| 因子 | 含义 | IC(10d) | 方向 |
|------|------|---------|------|
| `vol_surge` | 成交量/20日均量 | -0.054 | 反转 |
| `vol_signal_5d` | 5日放量净信号 | -0.030 | 反转 |
| `amt_trend` | 成交额5日/20日比 | -0.059 | 反转 |
| `divergence_top` | 价涨量缩（顶背离） | — | 警示 |
| `divergence_bottom` | 价跌量增（底背离） | -0.037 | 反转 |
| `amihud_20d` | Amihud非流动性 | — | 流动性 |
| `liquidity_change` | 流动性变化率 | -0.046 | 反转 |

**关键发现：**
- `liquidity_change` 与动量因子相关性仅 -0.04，**增量价值最好**
- `amt_trend` 在33因子中 IC 排第3
- efinance 的主力资金流向API可能限流，以本地量价替代为主

## factor_eval.py — 因子评估工具

**FactorEvaluator 类方法：**
- `ic_report()` — 每个因子的截面 Rank IC（均值/IR/胜率）
- `layered_backtest(factor, n=5)` — 五分位分层回测
- `ic_decay(factor)` — IC 在不同持有期的衰减
- `correlation_matrix()` — 因子截面相关性
- `full_report()` — 一键输出综合报告

**使用示例：**
```python
from factor_eval import FactorEvaluator, prepare_forward_returns
df = prepare_forward_returns(factor_df, periods=[5, 10, 20])
evaluator = FactorEvaluator(df, factor_columns, 'fwd_ret_10d')
evaluator.full_report()
```

## qa191_v3_optimized.py — QA191 迁移版

与原版 `p0_combined_wf.py` 差异：
- 因子数：25 → 33（+8 资金流/流动性）
- 成本模型：统一 `AShareCost`
- 用法：`python qa191_v3_optimized.py [train|eval|run|all]`

**训练结果（2026-07-02，500只主板股票，6个Walk-Forward窗口）：**

6/6 窗口成功训练。RMSE 范围 0.022 → 0.036（随市场复杂度递增）。

| 窗口 | RMSE | Top 新因子 |
|------|------|-----------|
| 2023H2 | 0.0218 | amihud_20d |
| 2024H1 | 0.0284 | amihud_20d, liquidity_change |
| 2024H2 | 0.0321 | amihud_20d, liquidity_change |
| 2025H1 | 0.0269 | amihud_20d |
| 2025H2 | 0.0289 | amihud_20d, liquidity_change |
| 2026H1 | 0.0363 | amihud_20d |

**新因子验证结论：**
- `amihud_20d`（流动性）：6/6 窗口 Top10，**100% 命中率** — 可以放心纳入生产
- `liquidity_change`（流动性变化）：3/6 窗口 Top10，50% — 作为辅助因子
- 最强单因子：`co_ratio`（收盘/开盘比），6/6 窗口 Top3

**回测结果（4个有效窗口）：**

| 窗口 | 收益 | 年化 | Sharpe |
|------|------|------|--------|
| 2023H2 (Pre-924) | -1.4% | -3.0% | -0.13 |
| 2024H2 (Post-924) | +44.0% | +113.6% | +3.52 |
| 2025H2 | +30.9% | +75.3% | +2.13 |
| 2026H1 | +34.2% | +89.6% | +2.44 |

WF平均收益 26.9%/窗口。Pre-924 窗口为负，Post-924 窗口 Sharpe 2.1-3.5。

**已知问题：** 2个窗口（2024H1/2025H1）因日期边界匹配 test_dates<10 被跳过，需修复日期生成逻辑。

## etf_rotation_v5.py — ETF 轮动 v5

与 v4 差异：
- 新增周线趋势过滤器（8周MA确认）
- v5 过滤器偏保守（衰减系数 0.5），实际收益略低于 v4
- 结论：周线过滤可行但强度需调为 0.7-0.8

## 知识库位置

所有代码已以 .md 格式备份到 Obsidian：
`Alex Work Vault/03_量化策略/代码备份/`

## 外部项目评估记录

详细报告：`Alex Work Vault/03_量化策略/量化项目学习报告.md`

已复制的有价值项目：
- **efinance** (788K, 25 py) — 东方财富免费API，龙虎榜/资金流向/季报
- **backtrader** (9.8M, 171 py) — 事件驱动回测引擎
- **ML4T Alpha 因子库** — 100+ 因子参考代码和评估方法论

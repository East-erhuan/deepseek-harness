# GitHub 量化项目评估记录

评估日期：2026-07-20

## 已评估项目

### ✅ 值得深入
| 项目 | Stars | 用途 | 对底座的补充 |
|------|-------|------|-------------|
| `microsoft/qlib` | 46K | AI量化平台 | model_zoo 提供 20+ DL 模型，本地已有 |
| `dcajasn/Riskfolio-Lib` | 4.4K | 组合优化 | 等权 → HRP，填补组合优化空白 |

### ⚠️ 部分有价值
| 项目 | Stars | 评估 |
|------|-------|------|
| `PyPortfolio/PyPortfolioOpt` | 5.9K | 与 Riskfolio-Lib 功能重叠，二选一即可 |
| `AI4Finance-Foundation/FinRL` | 15.8K | 强化学习交易，偏实验性，不适合当前生产策略 |

### ❌ 不推荐
| 项目 | Stars | 原因 |
|------|-------|------|
| `zvtvz/zvt` | 4.2K | 完整量化框架，但用户已有自建六层底座；数据源 Tushare 基本覆盖 |
| `yutiansut/QUANTAXIS` | 10.9K | 太重，全栈框架，与现有架构冲突 |
| `ricequant/rqalpha` | 6.6K | 回测框架，用户已有自研引擎 |
| `vnpy/vnpy` | 43K | 偏期货/CTA，不适用于 A 股 alpha 选股 |

## gh search 技巧
- 中文搜索词在 `gh search` 中效果差，优先英文
- `gh search` 不能加 `--limit` 过滤（直接显示全部结果），用 `| head -N` 截断
- `gh repo view --json` 用于批量拉取元数据
- 注意 `cirosantilli/china-dictatorship` 等政治 spam repo 会出现在某些中文搜索中，手动忽略

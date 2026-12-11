# 成熟量化框架与策略资源

> 整理日期：2026-06-11 | 来源：GitHub API 搜索 + 实际使用评估

## 使用原则

用户倾向：**优先使用成熟框架和已验证的策略，而非从零自建。**
自研B2策略经过5次迭代后，在测试集上年化39%（无手续费）→ 18%（有手续费），最终被放弃。
转而使用 Qlib + WorldQuant 101 Alpha。

## 框架对比（按GitHub星数）

### 第一梯队：完整量化平台

| 项目 | 星数 | 特点 | A股支持 | 推荐用途 |
|------|------|------|---------|----------|
| **Qlib** `microsoft/qlib` | 44k | AI驱动，19个baseline模型，Alpha158/360因子库，滚动训练 | 需下载CSI300数据 | 因子研究+模型对比 |
| **VN.PY** `vnpy/vnpy` | 41k | C++底层+Python，集成CTP/通达信，CTA/套利/做市 | ★★★★★ 原生支持 | 实盘交易 |
| **Backtrader** `mementum/backtrader` | 22k | 最灵活的Python回测，策略即类，社区海量示例 | 需数据适配 | 策略学习+快速回测 |
| **QUANTAXIS** `QUANTAXIS/QUANTAXIS` | 11k | 纯本地方案，数据→回测→模拟→交易 | ★★★★ | 国内量化全链路 |

### 第二梯队：数据与因子

| 项目 | 星数 | 特点 |
|------|------|------|
| **AKShare** `jindaxiang/akshare` | 20k | 免费A股+期货+基金+宏观数据接口 |
| **Tushare** `waditu/tushare` | 15k | 数据最全但需积分，A股标准数据源 |
| **WorldQuant 101 Alpha** `yli188/WorldQuant_alpha101_code` | 807 | 101个经典Alpha因子Python实现 |

### 第三梯队：学习资源

| 项目 | 星数 | 内容 |
|------|------|------|
| `stefan-jansen/machine-learning-for-trading` | 19k | ML选股教程，150+ Jupyter Notebook，覆盖23章从因子到深度强化学习 |
| `edarchimbaud/awesome-systematic-trading` | 8.3k | 系统化交易文献/代码大全 |
| `yhilpisch/py4fi2nd` | 2.2k | Python金融经典教材代码 |

### 补充数据源

| 项目 | 星数 | 特点 | 与 Tushare 的关系 |
|------|------|------|-------------------|
| **efinance** `Micro-sheep/efinance` | 3.5k | 东方财富免费API，零门槛 | 互补：龙虎榜/资金流向/季报一键获取，Tushare限流时备用 |
| **zvt** `zvtvz/zvt` | 4.2k | 统一数据模型+Dash可视化，另类数据源（融资融券/龙虎榜/股东增减持/机构调研） | 互补：数据源比Tushare多，模块化架构 |

### 组合优化

| 项目 | 星数 | 特点 | 适用场景 |
|------|------|------|----------|
| **Riskfolio-Lib** `dcajasn/Riskfolio-Lib` | 4.4k | 分层风险平价(HRP)、均值-方差、Black-Litterman、风险预算 | 等权→优化权重，衰减尾部风险 |
| **PyPortfolioOpt** `PyPortfolio/PyPortfolioOpt` | 5.9k | 经典马科维茨+HRP+Black-Litterman，文档极佳 | 组合权重优化入门首选 |

### 深度学习/强化学习量化

| 项目 | 星数 | 特点 | 适用场景 |
|------|------|------|----------|
| **FinRL** `AI4Finance-Foundation/FinRL` | 15.8k | 深度强化学习交易框架，支持DQN/PPO/A2C等 | 实验性，暂不适合生产 |
| **Qlib model_zoo** | (含在qlib) | GRU/LSTM/TabNet/Transformer/GATs双塔 | 树模型→深度模型的自然升级路径 |

### 回测引擎详细对比（2026-07实测评估）

| 项目 | 大小 | 文件数 | 评级 | 理由 |
|------|------|--------|------|------|
| **backtrader** | 9.8M | 345py | ★★★★★ 已采用 | 60+内置示例、15个分析器、50+指标、多时间框架。事件驱动架构优于我们手写的向量化回测 |
| **rqalpha** | 20M | 189py | ★★★☆☆ 参考 | 米筐开源版，Mod插件架构值得借鉴，但依赖Ricequant数据生态 |
| **QUANTAXIS** | 14M | 192py | ★★☆☆☆ 不采用 | 与qlib重叠，我们qlib都没用起来 |
| **hftbacktest** | 131M | 38py | ★☆☆☆☆ 不匹配 | Rust实现的高频回测，不匹配日频策略 |
| **wondertrader** | 861M | 1py | ★☆☆☆☆ 不匹配 | C++重型交易系统 |
| **Qbot** | 1.1G | 423py | ★☆☆☆☆ 不采用 | 过重，维护成本高 |

## 外部项目评估方法论

当面对一批开源量化项目时，按以下流程系统化评估：

1. **摸底** — `du -sh` + `find -name '*.py' | wc -l` 了解体量和语言构成
2. **粗筛** — 按大小分三类：轻量(<5M，25文件以下)→直接读README；中量(5-50M)→看目录结构+README；重量(>50M)→先判断是否匹配交易频率/资产类别
3. **深度评估** — 读README获取定位 → 看代码文件树理解模块划分 → grep关键API签名 → 与现有工具链对比
4. **决策矩阵** — 每项目回答三个问题：①我们有吗？②重叠吗？③补什么缺口？
5. **提取策略** — HIGH: 复制全部核心代码 / MEDIUM: 参考架构设计，不复制 / LOW: 跳过

## 推荐学习路径

1. **Qlib baseline** → 跑`run_all_model.py`看哪个模型最强 → 选CatBoost/LightGBM深入
2. **WorldQuant 101** → 筛选5-10个动量/反转因子 → 组合测试
3. **自己的因子** → 基于市场理解做"趋势+回调"等 → 与Qlib因子对比
4. **如果上有实盘** → 用Backtrader或VN.PY做交易系统

## 关键发现

- **B2策略教训**：单因子价量策略（动量+回调）在计入手续费后，震荡年从+6.4%变成-10.1%。手续费是高频调仓策略的隐形杀手。
- **成熟框架优势**：Qlib的CatBoost+Alpha158组合在CSI300上长期夏普>1.5，远超自研简单策略。
- **数据优先级**：东方财富K线API（push2his, 2000条）> 腾讯K线API（800条）> Tushare（需积分但最全）

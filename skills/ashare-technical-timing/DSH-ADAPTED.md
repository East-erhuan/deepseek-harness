# DSH 适配说明 / Adaptation Notes

本 skill 以开源项目 **ZICXR/A-Stock-Skills**（MIT）里的 `stock-technical-analysis`
为起点，重写了数据层与择时层，做成 DSH 可直接调用的 Windows 版本。
判定公式（MA/MACD/KDJ/RSI/BOLL/ATR/OBV、K 线形态、支撑压力聚类）沿用上游思路；
数据源、周线多周期、打分、仓位、CLI、报告与 JSON 为本次新增/重写。

## 1. 来源与授权

| 项 | 值 |
|---|---|
| 上游仓库 | https://github.com/ZICXR/A-Stock-Skills |
| 上游 skill | `skills/04-stock-analysis/stock-technical-analysis` |
| commit | `bcda39a5ebfb5f657ddbe6d49d40e7d3ff24e0c7`（2026-06-25） |
| 许可证 | MIT，Copyright (c) 2024 A-Stock-Skills，全文见 `references/ATTRIBUTION.md` |
| 本地 clone | `C:/Users/24128/AppData/Local/Temp/skill-vendor/a-stock-skills` |
| 安装目标 | `C:/Users/24128/.dsh/skills/ashare-technical-timing` |

## 2. 目录结构

```
ashare-technical-timing/
├── SKILL.md                      # 触发、用法、结论怎么读
├── DSH-ADAPTED.md                # 本文件
├── scripts/
│   ├── technical.py              # CLI：单只/批量/JSON/落盘
│   └── indicators.py             # 指标、阶段、结构、背离、形态、支撑压力
└── references/
    ├── timing-framework.md       # 三层决策、权重、公式、失效条件、常见误用
    └── ATTRIBUTION.md            # 上游 MIT 许可证全文
```

## 3. 与上游的关键差异

| 维度 | 上游 | 本 skill |
|---|---|---|
| 数据源 | `akshare.stock_zh_a_hist`（东财接口，本机会 `ConnectionError`） | 本地 `local_kline.db` 前复权 + `adj_factor`；兜底东财 HTTP |
| 周期 | 仅日线 | 日线 + 周线（`W-FRI` 重采样），周线定方向、日线定扣扳机 |
| 输出 | 指标值 + 简单买卖计数 | 评分（-100~+100）+ 信号五档 + 象限 + 入场/止损/1R/2R + 仓位 |
| 市场环境 | 无 | 全市场宽度（站上 MA20 比例、20 日涨跌中位数）→ 仓位系数 1.0/0.6/0.3 |
| 仓位 | 无 | `min(1%×entry/(entry-stop),30%)×温度系数`，按 100 股取整 |
| 风险控制 | 无 | ATR、近 10 日低点、MA20 三选一作止损；六条失效条件 |
| 批量 | 无 | `--batch codes.txt`，按评分排序，支持 JSON |
| 可复现 | 无日期截断 | `--date` 只用到该日，无未来函数 |
| 工程 | 单文件脚本 | 参数校验、错误码（2=数据缺失）、`sys.stdout` UTF-8、JSON `clean()` 处理 NaN |

## 4. 代码来源说明

- `indicators.py`：指标公式为通用技术分析定义（与上游同源），另行实现了周线重采样、
  HH/HL 结构、MACD/RSI 背离、pivot 聚类支撑压力、8 类日线阶段；未直接复制上游文件。
- `technical.py`：打分、象限、入场/止损/目标/仓位、报告渲染、CLI 为本次新写。
- K 线形态（十字星/锤子/吞没/早晨之星/黄昏之星）沿用上游的形态定义与判定思路，
  按本 skill 的数据结构重写。

## 5. 实测（2026-10-21，数据截止 20261013）

| 用例 | 结果 |
|---|---|
| `600519 --days 250` | 观察 +2.9，周线震荡×日线反弹，入场 1334.93，止损 1228.10 |
| `000001 --json` | JSON 17 个顶层字段可解析，买入 +45.4 |
| `300750 --days 120` | 减仓 -34.8，周线空头 |
| `920001 --days 250`（北交所） | 减仓 -39.4，未崩，数据说明正常 |
| `--batch` 5 只 | exit 0，按评分排序：平安银行/茅台/比亚迪/宁德/中国平安 |
| `600519 --date 20260930` | `as_of=20260930`，窗口止于该日，市场宽度按该日计算 |
| 非法代码 `999999` | exit 2，提示「本地行情库中无数据」 |

## 6. 已知限制

- 纯技术面，不含基本面/消息面；必须先过 `ashare-fundamental-screening` 与 `ashare-fraud-minesweeper`。
- 指标按收盘价计算，盘中会变；报告以最后交易日收盘为准。
- 市场温度是全局系数，不区分大小盘；极端涨跌停日宽度会失真。
- 北交所/次新股样本短，MA120、周线 MA20 等会降级并在「数据说明」标注。
- 未建模 T+1、涨跌停一字板、停牌复牌缺口。
- 上游 `main.py` 的 `detect_patterns/calc_support_pressure` 未被直接调用；若后续要对比，
  需注意上游依赖 akshare，本机不可用。

## 7. 2026-10-21 批量扫描适配

- `analyze(code, ..., df=None)` 新增 `df` 参数：允许调用方传入预加载的前复权日线，
  避免全市场扫描时对 5000+ 只逐一查库。`market_scan.py` 用这一路径，261 秒跑完 5017 只。
- 新增 `_ok(x)` 判断（`x is not None and isinstance(x, (int, float)) and x == x`），
  修复次新股只有 10 根 K 线时 `ma20 == ma20`、`atr == atr` 把 `None` 误判为有效值、
  在 `round()`/乘法处抛 `TypeError` 的问题。修复后 `001246.SZ`（10 根）可正常输出「观察」。
- 评分、价位、仓位公式未改；仅入口与空值判断变化。

## 8. 2026-10-21 v2 实验版与检验

- 新增 `scripts/technical_v2.py`：v1 后处理，加「过热惩罚 + regime 门控」，不改指标与权重。
- 新增 `scripts/validate_score.py` / `scripts/validate_v2.py`：按历史日期重算评分并统计
  IC、分层多空、信号组超额。
- 15 个日期 × 400 只的结果：v1 IC20 均值 -0.105（ICIR -0.50，IC>0 占 40%），
  v2 -0.104；但 v2 把「强烈买入」20 日超额从 -1.4% 提到 +0.7%。
- 结论：v2 是风控层，不是 alpha 来源；技术评分不适合当全市场排序因子。
  报告见 `references/validation-v2.md`，原始 JSON 在
  `E:/HERMES DOC/quant/skill_output/technical_v2/validation_v2.json`。

## 9. 2026-10-21 v3：B 动量 + C 趋势回踩

- 新增 `scripts/technical_v3.py`：
  - `momentum_components()`：12-1、6-1 动量 + 60 日收益/波动率（B 方案）
  - `pullback_signal()`：上涨趋势 + 回踩 MA20 + 回撤区间 + 可选缩量（C 方案）
- 新增 `scripts/validate_v3.py`（B/C 基础检验）、`scripts/validate_c.py`（缩量阈值网格）、
  `scripts/pullback_scan.py`（实盘扫描）。
- 结果：
  - B（12-1 + 行业 RS）IC20 -0.085、ICIR -0.40、IC>0 仅 29%，**不进入生产**；
  - C 回踩相对“只在趋势中”有 +1.3pp 的 20 日超额改善（-1.09% → +0.23%~+0.49%），
    但“缩量”阈值没有单调增益，≤0.6 反而变差；**缩量降级为排序/参考项**。
- 报告：`references/validation-v3.md`、`references/validation-c.md`；
  原始 JSON 在 `E:/HERMES DOC/quant/skill_output/technical_v3/`。

## 10. 2026-10-21 C2：用户定义的六条件

- `technical_v3.c2_signal(df)`：周线 MACD 红柱（含当周）、日线 DIF>0、J<13、
  收盘>MA60、低点高点抬高（swing 点，点不够用 10 日窗口兜底）、当日量<前 5 日均量。
- `scripts/validate_c2.py`：15 期 × 1,000 只检验；`scripts/c2_scan.py`：实盘扫描。
- 结果：C2 全部命中 203 次，20 日超额 -1.09%、60 日 -3.13%、胜率 45.3%；
  单条件 J<13 +0.76%、量能 +0.27%，四个趋势条件均为 -1% 左右。
- 结论：J<13 是反转信号，与趋势过滤叠加后互相抵消；需要“拐头确认”或拆成两套规则。
- 报告：`references/validation-c2.md`；原始 JSON 在
  `E:/HERMES DOC/quant/skill_output/technical_c2/`。

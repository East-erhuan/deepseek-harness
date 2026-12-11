---
name: ashare-fundamental-screening
description: A股基本面选股：全市场 5000+ 只按「质量×成长×估值×安全垫」四维打分排名，内置质量成长、深度价值、GARP、红利四套预设，输出候选名单、评分明细与红旗。用于「选股/筛选/找票/基本面排名/哪些公司值得看」；排雷交给 ashare-fraud-minesweeper，买点交给 ashare-technical-timing。
version: 1.0.0
author: DSH session
---

# A股基本面选股

把「基本面选股」做成可重复执行的四步：**定池 → 取数 → 打分 → 出名单**。
输出的是「值得进一步研究的候选池」，不是买入建议；买卖点由 `ashare-technical-timing` 决定，
财务真实性由 `ashare-fraud-minesweeper` 复核。

## 何时使用

- 「帮我选股」「筛一批基本面好的票」「全市场排个名」
- 「找高 ROE、低负债、还在增长的公司」「深度价值」「红利股」「GARP」
- 「这几只票基本面谁更好」→ 先 `--explain` 单只，再跑名单
- 已有主题/行业池，想按基本面排序 → 用 `--explain` 或改脚本里的 universe 过滤

不适用：财务造假定性（用 minesweeper）、精确估值建模（DCF/分部估值）、短线量价（用 B1/B2/威科夫）。

## 环境与数据

| 项 | 值 |
|---|---|
| Python | `E:/Deepseek Harness Doc/02-量化环境/.venv/Scripts/python.exe`（已装 pandas/pyarrow/tushare） |
| 财务 | **Tushare VIP 按报告期批量**（`fina_indicator_vip`/`income_vip`/`balancesheet_vip`/`cashflow_vip`，含去年同期），失败时退回 `E:/HERMES DOC/quant/fundamental_lab/data/*.parquet` |
| 历史 | 营收 3 年 CAGR 用本地 `income.parquet`（同季度对齐） |
| 估值 | Tushare `daily_basic`（当日全市场 PE/PB/PS/股息/市值），无 token 时退回本地月频 `basic.parquet` |
| 行情/股票池 | `E:/HERMES DOC/quant/local_kline.db`（`daily` + `adj_factor`） |
| Token | 环境变量 `TUSHARE_TOKEN`，或 `~/.dsh/secrets/tushare.token`（已配置） |
| 共享数据层 | `~/.dsh/skills/_lib/ashare_data.py` |

脚本只读数据，不写数据库。VIP 快照按报告期缓存 12 小时到 `~/.dsh/cache/vip_<期间>.parquet`；
`stock_basic` 缓存 7 天。首次跑约 10 秒，命中缓存约 3 秒。

## 怎么跑

```powershell
$py = 'E:\Deepseek Harness Doc\02-量化环境\.venv\Scripts\python.exe'
$s  = 'C:\Users\24128\.dsh\skills\ashare-fundamental-screening\scripts\screen.py'

& $py $s                                  # 综合排名 Top 40
& $py $s --preset quality_growth --top 30
& $py $s --preset deep_value
& $py $s --preset garp
& $py $s --preset dividend
& $py $s --explain 600519                 # 单只评分明细
& $py $s --list-presets                   # 看预设条件
& $py $s --date 20260930 --period 20260630  # 历史复盘：行情日 + 已公告报告期
```

常用参数：`--top N`、`--min-score`、`--include-st`、`--include-bj`、`--min-amount`（成交额万元）、
`--min-mv`（市值亿元）、`--industry 半导体,化学制药`、`--codes 名单.txt`、`--period 20260630`、
`--out`（默认 `E:/HERMES DOC/quant/skill_output/fundamental_screen`）。

产物三件套：`screen_<日期>_<预设>.md` / `.csv` / `.json`，同目录可直接给后续 skill 读。

### 全市场扫描（选股 × 择时）

`scripts/market_scan.py` 一次跑完全市场：基本面四维分 + 技术面信号 + 综合分，
输出 5000+ 行 CSV、分类 Markdown 报告和 JSON。约 4~5 分钟（行情预加载 + 逐只算指标）。

```powershell
& $py 'C:\Users\24128\.dsh\skills\ashare-fundamental-screening\scripts\market_scan.py' --top 60
& $py 'C:\Users\24128\.dsh\skills\ashare-fundamental-screening\scripts\market_scan.py' --limit 200  # 试跑
```

- `combined = 0.6×基本面分 + 0.4×技术面分`（技术面 -100~+100 映射到 0~100）。
- 报告分四块：**双优**（基本面 A/B + 技术面买入）、**基本面强等买点**（A/B 但未触发）、
  **技术强基本面弱**（买入信号但 C/D 级，只适合短线/先排雷）、综合分前 N。
- 产物在 `E:/HERMES DOC/quant/skill_output/market_scan/`；CSV 可自己按行业/信号/PE 再筛。

## 打分口径（0~100）

| 维度 | 权重（综合） | 主要输入 |
|---|---|---|
| 质量 | 35% | ROE（年化）、ROIC、毛利率、经营现金流/每股收益、扣非占比 |
| 成长 | 30% | 营收 3 年 CAGR（同季度）、净利 YoY、扣非净利 YoY、营收与利润是否同向 |
| 估值 | 25% | PE_TTM、PB、PEG、股息率，**同行业内百分位** |
| 安全垫 | 10% | 资产负债率、流动比率（金融业不适用负债率，给中性分） |

- 每个子项 = 行业内相对排名（60%）+ 绝对水平（40%），避免小行业「矮子里拔将军」。
- 缺失值按中性 0.5 处理，不会因为一个 NaN 把整项清零。
- 红旗每条 **-6 分**，最多 -24：亏损、经营现金流为负、现金流/利润<0.5、扣非占比<60%、
  毛利率降>5pp、负债率>70%、利润与营收背离、营收降>20%、财报陈旧（>240 天）、
  ROE>80% 异常、**Beneish M>-1.78**、**应收增速超营收 30pp 且应收/总资产>5%**、
  **商誉/净资产>30%**、**应计利润（(净利-经营现金流)/总资产）>10%**。
- 分级：A（≥75 且无红旗）、B（≥65 且红旗≤1）、C（≥55）、D（其余）。

财务口径：ROE/ROIC/ROA 按季度年化（Q1×4、H1×2、Q3×4/3），只用于横截面比较；
毛利率、净利率、负债率是比率，不年化；营收 CAGR 用「同一季度、3 年前」对齐，避免累计口径错配。

详见 `references/methodology.md`（公式、预设阈值、行业处理、已知偏差）。

## 读结果

1. 先看 **A 级 + 红旗为空** 的名单，再看 B 级里分数高但只有一条红旗的。
2. 红旗不是否决，是「必须解释」：比如一次性并表导致利润与营收背离，要能说清。
3. 同行业前 3 名比全市场前 20 名更有参考价值——行业百分位已把行业差异消掉，
   但周期股在景气高点 ROE 会异常漂亮，需人工判断是否在周期顶部。
4. 名单只是候选池。下一步固定走：
   `ashare-fraud-minesweeper`（逐只排雷）→ `ashare-technical-timing`（等买点/定止损）。

## 与其它 skill 的衔接

| 场景 | 用哪个 |
|---|---|
| 全市场基本面初筛 | 本 skill |
| 单只财务造假/爆雷风险 | `ashare-fraud-minesweeper` |
| 买点、止损、仓位、多周期 | `ashare-technical-timing` |
| 主题/产业链选股 | `ashare-industry-chain-mapping`、`bottleneck-*` |
| 量价形态（B1/B2/威科夫） | `b1-*`、`b2-*`、`wyckoff-*` |
| 个股深度报告 | `stock-individual-analysis` |

选股结果直接喂给择时（PowerShell）：

```powershell
$csv = 'E:/HERMES DOC/quant/skill_output/fundamental_screen/screen_20261013_quality_growth.csv'
(Import-Csv $csv | Select-Object -First 30).ts_code | Set-Content -Encoding UTF8 codes.txt
& 'E:/Deepseek Harness Doc/02-量化环境/.venv/Scripts/python.exe' `
  'C:/Users/24128/.dsh/skills/ashare-technical-timing/scripts/technical.py' `
  --batch codes.txt --days 250
```

## 已知局限

- 财务数据是**已公告**的报告期：VIP 快照会在新报告期覆盖≥3000 家时自动切换（当前 2026H1，
  Q3 披露高峰后切到 20260930）。历史复盘用 `--period` 固定报告期，避免前视。
- 行业分类用 Tushare `stock_basic.industry`（申万近似），一股多业时只取主行业。
- 银行/保险/券商用同一套质量与估值口径并不公平，负债率已豁免，但 ROE 与 PB 的解读仍需专业判断。
- Beneish M-score 在美股样本上校准，A 股只当「预警信号」，不能单独定罪；真要定性用 `ashare-fraud-minesweeper`。
- 打分是排序工具，不是收益预测；不构成投资建议。
- **分数是相对当前股票池的**：改了 `--industry`/`--min-mv`/`--include-bj` 后，行业百分位与绝对分都会变，
  不同股票池的分数不能直接横比（同一池内可以）。

# owso 看板插件

在 DSH 里直接看 owso 市场看板，不用切浏览器。面板读的是 `market-dashboard` 每日更新后写出的快照，**读数和完整看板完全同源**（同一个 payload，只是裁掉了浏览器用不上的长序列）。

> 兼容性：0.2.1 起要求 **DSH `^0.4.0-rc.1`**（`engines.dsh`）；Timer 服务键为 `std:timer`。

## 面板上有哪些东西

版式照抄 `market-dashboard\template.html` 那张深色看板（同一套配色、同一套 12 栏卡片栅格），图表用原生 SVG 重画，省掉 ECharts。

两张主图的时间轴都从 **2024-09-24**（924 行情起点）开始，与完整看板多年的长序列区分开——这一段是当前交易框架真正在用的区间。

| 区块 | 内容 |
| --- | --- |
| 状态头 | 状态机四档（进攻 / 均衡 / 防守 / 撤退）、仓位上限、状态分、数据日期与生成时间；今天该更新却没更新时挂「今日未更新」。整条吸顶，滚到哪儿都能刷新 |
| 读数条 | 看板顶部那几句人话结论（口径说明与脚注也照抄） |
| 估值与性价比 | 股债性价比与沪深300 估值分位两条标尺 |
| 风险水位 | 估值分位、两融余额分位、波动率分位、量能比，带分位条 |
| 两融余额走势 | 沪深两市融资融券余额的**日K蜡烛**（用「昨值→今值」当开盘收盘，红烛＝余额增加、绿烛＝减少）+ MA20 虚线，近 250 个交易日；顶部给出当前余额、日变化、20 日变化、20 日均、区间分位；下方小面板是**当日净变化额（亿元）**柱状，用来判断加/去杠杆的力度。两融 T+1 披露，最后一根是前一交易日 |
| 国家队宽基 ETF 放量 | 15 只国家队重仓宽基 ETF 的**合计成交额 ÷ 20 日均值**（放量倍数）近 90 日曲线，1.8× 为「明显放量」红线、1.2× 为「温和放量」橙线，≥1.8× 的日子打金点；下面按 沪深300 / 上证50 / 中证500 / 中证1000 / 创业板 / 科创板 六档分开列出当日成交额、放量倍数条（含 1.8× 刻度）、近 30 日倍数迷你曲线与近 5 日倍数。用于判断国家队是否在托底 |
| 核心读数 | 13 张 KPI 卡：0AMV、上证指数、深证成指、沪深300、创业板指、科创综指、科创50、全 A 中位涨幅、上涨/下跌家数、站上 MA20、成交额、涨停/跌停、两融余额，每张带次要行和脚注（指数卡次序可在宿主 `KPI_PICK` 里改） |
| 上证指数 | 日K 蜡烛图（红涨绿跌 + 上下影）+ MA20 虚线 + 下方成交额柱，横轴按「年/月」标注 |
| 上证指数 · 近 60 日 | 同上的放大版，只看最近 60 个交易日，横轴按「月/日」标注，方便看近期每根 K 线的实体与影线 |
| 0AMV 主图 | 指南针原版的**日K 蜡烛**形态：以昨收为开盘、今收为收盘，红烛＝当日活筹增加、绿烛＝减少；MA13 橙色虚线；全 A 等权指数走右轴（灰线）；单日 **≥+4%** 与 **≤−2%** 的日子在最高/最低点外加一个金色小三角，卡片脚注给出区间内次数与最近 4 次异动 |
| 0AMV · 近 60 日 | 0AMV 蜡烛的近 60 个交易日放大版，统计口径自动缩到这段区间（脚注里的「≥+4% / ≤−2% 各几次」按 60 日重算） |
| 市场广度 | 近 120 日「站上 MA20 占比」，叠加 55% / 35% 两条状态机分界线 |
| 涨跌分布 | 12 档涨跌幅个股分布柱状图，颜色跟着正负档位走 |
| 情绪温度 | 炸板率仪表盘（220° 三段弧），旁边给触及涨停 / 炸板只数 |
| 风格四象限 | 大盘 / 小盘 × 成长 / 价值四个点的 20 日 × 60 日相对强弱散布，下方四行图例带具体数值 |
| 大小盘 | 上证50 相对中证1000 的 160 日比值曲线，附 20 / 60 日差 |
| 申万强弱 | 31 个一级行业热力宫格（今日涨跌幅定色深），每格带 20 日涨幅与成交额占比 |
| 复盘 · 板块轮动 | 近 7 个交易日申万一级行业涨跌幅矩阵：31 个行业 × 7 天热力块，按 7 日累计涨幅排序，右侧给累计涨幅与 7 日涨停只数 |
| 复盘 · 板块资金流 | 同一批行业按 7 日累计主力净流入排序的对称条形图（右红左绿，亿元），一眼看出钱流向哪一端 |
| 复盘 · 题材热榜 | 按开盘啦的涨停原因归类（算力/机器人/光通信/AI应用…），近 7 日累计涨停数与今日新增，用来看主线还在不在、有没有换题材 |
| 复盘 · 每日热点 | 逐个交易日的涨停/跌停家数（全市场口径）、最高连板、领涨行业与当日龙头（连板最高或涨幅最大），7 行看完这一周的钱是怎么挪的 |
| 复盘 · 情绪周期 | 逐日的打板赚钱效应：涨停/跌停、封板率、1进2 率、连板晋级率、昨日涨停今日平均涨幅（昨停溢价）、一字板家数、10:00 前首封占比（早板）、涨停股成交额占全市场比重 |
| 涨停梯队 · 板块 × 连板 | 占满一整行的核心卡。顶部一行按连板天数铺开（5板/4板/3板… 各几只 + 代表个股，超过 6 只折成 `+N`）；下面按**申万一级行业**分块，块序即强度序：`强度 = 最高板×10 + 二板以上×4 + 涨停家数×3 − 平均炸板次数×2`，同分按平均首封时间早者优先。每块给出「N涨停 · 最高X板 · 二板M · 首封HH:MM」，块内个股按连板数→封板质量排序，色调分档：1板灰、2板橙、3–4板红、5板以上金。个股 chip 悬停可见细分行业（申万三级，如「计算机设」）、涨停统计（6/8＝8天6板）、炸板次数与当日成交额 |
| 复盘 · 涨停个股分布 | 近 7 日涨停只数按申万一级聚合的前 12 名（Tushare 涨停清单口径，不含 ST 与北交所），每行附 7 天的逐日数量，颜色越金说明当天该行业涨停越多 |
| 复盘 · 个股资金 | 当日主力净流入前 8 与净流出前 8（东财口径，亿元 + 净占比），补上板块资金看不到的个股层 |
| THS 短线情绪指数 | 同花顺特色指数 5 条：昨日涨停表现、昨日非ST涨停表现、昨日连板、同花顺热股、龙虎榜指数——当日涨跌 + 近 5 日柱形 |
| 涨停全览 · 同花顺涨停池 | THS 数据日全部涨停（含 ST）：连板 / 首封 / 封单 / 成交 / 换手 / 主力净额 / 涨停原因。封单与原因来自同花顺，成交、换手、主力净额由本地库同一天补齐 |
| 连板 · 梯队与晋级 | 连板梯队（3板/2板/1板… 名称全列）、连板核心（≥2 板，带原因 + 封单）、1进2 / 连板晋级 / 昨停溢价、近 5 日晋级表 |
| 强势概念 · 同花顺概念指数 | 按 5 日涨幅排序的概念 Top14：今日 / 5日 / 20日、涨停家数、龙头（几板）；下方另列涨停家数 Top 概念。成交额 ≥50 亿，涨停数剔 ST |
| 强势行业 · 同花顺行业指数 | 同上，行业指数 Top10，成交额 ≥20 亿 |
| 强势个股 · 同花顺人气榜 | 热榜 Top30（显示前 18）：名次变化 ▲▼ / 新进榜、今涨、5 日、换手、主力净额、连板数 |
| 龙虎榜 · 当日 | 上榜数 / 主榜净买 / 机构净买 / 净买家数；净买 Top10 表（涨跌、净买、净买占比、机构净买、上榜原因），下方 机构净买 Top / 机构净卖 Top / 净卖榜 Top / 活跃席位 Top |

「短线增强」是 2026-12-22 新增的一段，位置在 **涨停梯队** 之后、**个股** 分节之前。数据层是
`market-dashboard/short_term.py`，输出 `payload.short`；完整看板（`/owso/dashboard`）与 DSH 面板同一份。
同花顺数据与本地数据的日期可能不同（例如看板 12/21、THS 12/18）：分节条与每张卡右上角都标 as-of 日期，
滞后时写「滞后 N 日」。口径细节见 `market-dashboard/README.md` 的「短线增强」一节。


四个区块带自上而下：**宏观**（估值与性价比 / 风险水位 / 两融余额走势 / 国家队宽基 ETF 放量）→ **大盘**（读数条 / 核心读数 / 上证指数与 0AMV 图 / 市场广度 / 涨跌分布 / 情绪温度 / 风格四象限 / 大小盘相对强弱）→ **板块**（申万强弱 / 复盘 · 板块轮动 / 板块资金流 / 题材热榜 / 每日热点 / 情绪周期 / 涨停梯队 · 板块 × 连板）→ **短线增强 · 同花顺 × 本地**（THS 情绪指数 / 涨停全览 / 连板晋级 / 人气榜 / 强势概念 / 强势行业 / 龙虎榜）→ **个股**（复盘 · 涨停个股分布 / 个股资金）→ 口径脚注。
所有图形都是原生 SVG / CSS 画的（没有 ECharts，也不走 iframe），所以缩放、等宽数字都跟 DSH 一致。注意：配色固定按看板原始深色稿走（`#0a0c11` 底 + 红涨绿跌），**不跟随 DSH 的明暗主题**——这是为了和浏览器里那张完整看板一模一样。

右上角两个按钮：

- **刷新数据**：跑一次 `python auto_update.py --force`（补 K 线缺口 → 拉外部数据含龙虎榜 → 同花顺增量 → 重算指标 → 重写 `out/index.html` 和快照），一般 1–3 分钟（THS 上游不可达时多 ~25s），跑完自动重读。19:00 前 force 也只按上一交易日处理。
- **打开完整看板**：在新标签页打开 `/owso/dashboard`，就是那张 ECharts 单页看板。

## 数据从哪来

```
market-dashboard/
  out/snapshot_<YYYYMMDD>.json   ← build.py 每次重算都写（447KB，面板读它）
  out/index.html                 ← 同一份 payload 内嵌进模板（1.3MB，完整看板）
  logs/plugin_update_YYYYMM.log  ← 插件触发的更新日志（stdout/stderr 落这里）
```

插件按文件名取最大日期的快照，所以历史快照（`build.py --date 20260630` 生成的那种）不会干扰。缓存按 mtime 失效，`build.py` 一重算面板下次轮询就换新数据（面板每 2 分钟轮询一次）。

短线复盘用到的库表（都在 `market-dashboard/dashboard.db`）：

| 表 | 内容 | 更新节奏 |
| --- | --- | --- |
| `sw` | 申万一级行业日线（逐日 `sw_daily`，只留 31 个一级） | 收盘后 |
| `ind_flow` | 东财板块主力净流入（亿元） | 收盘后 |
| `limit_d` | 涨停清单（连板数 / 首封时间 / up_stat） | 收盘后 |
| `kpl` | 开盘啦涨停榜（涨停原因、题材、一字/换手、封单额、首封时间，含炸板） | 收盘后 |
| `mfdc` | 东财个股资金流（主力净额，单位万元，存全市场） | 收盘后 |
| `lhb` / `lhb_inst` | 龙虎榜每日统计单 + 机构/营业部席位明细（Tushare top_list / top_inst） | 收盘后 |

`fetch.py` 第 12 步每次滚动拉最近 12 个交易日的这五张表，所以复盘窗口最多 7 天、数据不够时会自动降级（缺哪个字段就显示 `—`）。

同花顺（只读，不改库）：

| 库 / 表 | 内容 |
| --- | --- |
| `E:\Quant\data\ths_extra.db` · `ths_limit_up_pool` | 涨停池：涨停原因 / 封单 / 首封 / 连板数（近一年） |
| `E:\Quant\data\ths_extra.db` · `ths_hot_rank_history` | 同花顺热榜 Top30 逐日（近一年） |
| `E:\Quant\data\ths_extra.db` · `ths_index_daily` / `ths_index_catalog` | 同花顺概念 / 行业 / 特色指数日线（848 个，2021-12 起） |
| `E:\Quant\data\ref.db` · `ths_member` | 同花顺概念 / 行业成分，用于算「概念涨停家数 + 龙头」 |

`short_term.py` 把这些和 `dashboard.db` 的 `limit_d` / `mfdc`、`local_kline.db`、`daily_basic.db` 合起来算
`payload.short`。THS 数据日 ≠ 看板日时按 THS 日期展示并标滞后天数。

日更：`auto_update.py` 在 `fetch.py` 后调用 `E:\Quant\scripts\ths_supplement_sync.py sync-daily --workers 4 --budget 100`
（只补新交易日；上游不可达就跳过，沿用已有 THS 数据；`--no-ths` / `OWSO_SKIP_THS=1` 可关）。
`--force` 即使看板已最新也会重跑 fetch + THS + build；但 19:00 前目标日仍是上一交易日（不把盘中快照当收盘）。

## 每日自动更新

插件自带定时：**周一至周五 19:40** 触发一次 `auto_update.py`（不带 `--force`，走它自己的 19:00 闸门）。DSH 开着就在跑。

为什么错开 10 分钟：Windows 计划任务 `owso-dashboard-daily` 是 19:30 跑的（带 StartWhenAvailable，机器休眠也会补跑），它才是主力；插件这一跑是**兜底**。任务正常跑完时，插件 19:40 这一跑只会输出「看板已是最新，无需更新」空转 1 秒；任务没跑（休眠错过、Tushare 当时抽风、任务被停用）时，插件就把当天的数据补上。两者错开也避免同一分钟两个进程同时写 `out/` 和 `dashboard.db`。

想反过来（插件主跑、任务兜底）就把 `time` 改成 `19:30`，并把计划任务挪到 19:45：

```powershell
$t = Get-ScheduledTask -TaskName 'owso-dashboard-daily'
Set-ScheduledTask -TaskName 'owso-dashboard-daily' -Trigger (New-ScheduledTaskTrigger -Weekly -DaysOfWeek Monday,Tuesday,Wednesday,Thursday,Friday -At '19:45')
```

## 配置

`cordis.patch.yml` 里 `config` 可覆盖（都在 `apply(ctx, config)` 里读）：

| 键 | 默认 | 说明 |
| --- | --- | --- |
| `dir` | 插件同级的 `../market-dashboard` | 看板工程目录 |
| `python` | 自动发现（见下） | 解释器路径，如 `E:\Deepseek Harness Doc\02-量化环境\.venv\Scripts\python.exe` |
| `time` | `19:40` | 自动更新时间，`HH:MM` |
| `weekdays` | `[1,2,3,4,5]` | 自动更新的星期（0=周日） |
| `schedule` | `true` | 置 `false` 关掉插件内定时，只留计划任务 |

解释器按这个顺序找，第一个能用的就用：

1. `config.python`
2. 环境变量 `OWSO_PYTHON`
3. `<dir>/../../02-量化环境/.venv/Scripts/python.exe`（计划任务用的就是它，tushare 装在这里）
4. `<dir>/../.venv/Scripts/python.exe`
5. PATH 里的第一个 `python.exe` / `python3.exe`

**别让第 5 条兜住**：PATH 上的 `python`（`D:\Python 3.14\python.exe`）没装 tushare，跑起来直接 `ModuleNotFoundError`。`/owso/api/health` 里的 `python` 字段就是实际用的那个，出问题时先看它。

## HTTP 接口

前缀 `/owso`，同源，仅本机 DSH 可见：

| 方法 | 路径 | 作用 |
| --- | --- | --- |
| GET | `/owso/api/summary` | 压缩后的面板摘要（约 130KB，含 2024-09-24 起的 0AMV 与上证日K两条序列、15 只国家队 ETF 的 90 日放量倍数、近 7 日短线复盘（含情绪周期 / 题材热榜 / 个股资金）、当日全部涨停股按板块 × 连板的归类；另有 `short` 约 30KB：`pool` / `ladder` / `sectors`（concepts, inds, lutop）/ `hot` / `special` / `lhb` 及 `d`、`thsD`、`lhbD`、`lag`。只读一次，按 mtime 失效） |
| POST | `/owso/api/refresh` | 触发更新；`?force=0` 走闸门。并发调用会返回 `busy` |
| GET | `/owso/api/health` | 目录、解释器、是否正在更新、下次自排程时间 `nextRun` |
| GET | `/owso/dashboard` | 完整单页看板（直出 `out/index.html`） |

## 对话里也能问

- `owso_status`：只读当前读数，返回上面那份摘要的可读版。
- `owso_refresh`：跑一次更新，返回 exit code、耗时和日志尾巴。

例如「看板现在什么状态」「仓位上限多少」「0AMV 站上均线了吗」「帮我把今天的行情补上」。
`owso_status` 的可读版也会多出一段「短线增强 · 同花顺」：涨停池家数 / 封单 / 最高板、连板晋级与昨停溢价、强势概念、
人气榜、龙虎榜净买与机构净买。

## 渲染兜底

面板是两级兜底，任何一块画不出来都不会变成空白页：

1. **单块兜底** `safe(label, fn)`：14 个区块（状态头、读数条、核心读数、0AMV 图、市场广度、涨跌分布、涨停梯队、情绪温度、风格四象限、申万强弱、风险水位、大小盘、估值与性价比、口径脚注）各自 try/catch，失败时只在那张卡上显示「⚠ xxx 渲染失败」和一个错误信息。
2. **整块错误边界** `Boundary`（`React.Component` 子类 + `getDerivedStateFromError`）：其它渲染期异常被接住，铺满面板显示「读不到看板数据」+ 错误信息 + 「重试」「打开完整看板」两个按钮。客户端如果拿不到 `React.Component`，这一层自动退化成直通组件，不影响上层兜底。

调试：在页面控制台执行 `globalThis.__OWSO_THROW__ = 1` 再切到看板，可直接验证错误边界是否生效（正常用完记得 `delete globalThis.__OWSO_THROW__`）。

## 开发自检

`scripts/` 下两个脚本都不参与运行时，改完面板跑一遍：

| 脚本 | 作用 |
| --- | --- |
| `node scripts/ssr-check.mjs` | 用 profile 里真正的 `react` + `react-dom/server` 渲染整块面板（`renderToStaticMarkup`），能抓到只有真 React 才会抛的错；顺带单元测错误边界两条分支。成功输出 `render ok … bytes` + `boundary ok` |
| `node scripts/preview.mjs` | 把面板渲染成 `_preview.html` 并用 CSS/HTML 序列化落盘，配合 `msedge --headless=new --screenshot` 出图核对观感；成品图在 `docs/panel-preview.png` |

`ssr-check.mjs` 里的 `createElement` 用的是真 React，`preview.mjs` 里的假 `createElement` 也刻意和真 React 同语义（单个子节点不包装成数组）——两者都要保持这个性质，否则会漏掉 `...(props.children)` 这类只在真 React 下炸的写法。

DSH 需要登录，脚本默认的 `OWSO_BASE` 可能取不到 `/owso/api/summary`。改 `lib/index.js` 后已把 `compact` 导出，
可离线生成摘要再喂给两个脚本：

```js
// ESM：读 out/snapshot_<date>.json → import { compact } from '…/lib/index.js' → 写 summary.json
// 然后：
//   $env:OWSO_SUMMARY_FILE='…\summary.json'; node scripts/ssr-check.mjs
//   $env:OWSO_SUMMARY_FILE='…\summary.json'; node scripts/preview.mjs
```

## 排错

- **DSH 升级后 owso 面板不见了 / `owso_status` unknown tool** → 看 `plugin_manager action=list_plugins` 的 `fiberPhase` 是否 `pending`。DSH 0.4.0-alpha.2 起 Timer 服务键迁到 `std:timer`，`lib/index.js` 的 `inject` 必须是 `['webServer','tools','std:timer']`（0.2.1 已修）；旧 `timer` 注入的插件不会激活。
- **`owso_status` 报 `value is not lossless JSON`** → DSH 0.4 的 tool output 校验拒绝 `-0`（Python `round(-0.001,2)` 会写出 `-0.0`）。0.2.1 在 `compact()` 输出前用 `lossless()` 把嵌套对象 / 数组里的 `-0` 统一归一为 `0`。
- **面板显示「还没有看板快照」** → `market-dashboard\out\` 里没有 `snapshot_*.json`，点「刷新数据」或手动 `update.bat`。
- **刷新报 `spawn EPERM`** → 子进程曾用管道接输出，受限沙箱下会失败；现在改成写日志文件 fd，不再依赖管道。
- **刷新 exit ≠ 0** → 面板上会显示日志尾巴；详细日志在 `market-dashboard\logs\plugin_update_年月.log`，和计划任务写的 `update_年月.log` 是两份。
- **状态一直是昨天** → 今天不是交易日，或还没到更新点；看板日期旁边的「今日未更新」只在交易日收盘后才亮。
- **报 `No module named 'tushare'`** → 用错解释器了，看 `/owso/api/health` 的 `python` 字段，按上面那张优先级表把它指到 `02-量化环境\.venv` 那个。

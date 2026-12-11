# 量化数据更新 · 设计说明

六个本地量化库的日更面板：自动更新、覆盖热力图、完整性核查、可编辑定时（受 Tushare 发布窗口约束）、手动刷新。

- **行情三库**（按交易日更新）：`local_kline.db`、`daily_basic.db`、`stk_limit.db`
- **扩展三库**（2026-11-27 新建，各有自己的节奏）：`finance.db`（财报，季度）、`event.db`（资金流/龙虎榜/涨跌停/两融/指数，每日）、`ref.db`（股票/指数/板块/基金/可转债清单，快照）

## 为什么需要它

工作区里已有的更新链路（`E:\Quant\scripts\daily_pipeline.ps1` + Windows 计划任务）能跑，但：

- **看不见**：跑到哪一步、哪个库落后几天、昨天是不是只补了一半，只能翻日志。
- **时间写死**：`register_daily_task.ps1` 的槽位是命令行参数，改一次要敲 PowerShell。
- **完整性靠记性**：`check_db_completeness.py` 要手动跑，且日历是硬编码的。
- **没有手动入口**：想马上补一天数据，得进终端。

这个插件把上面四件事收进一个面板和四个 Agent 工具。

## 数据源与"更新"的确切含义

| 库 | 路径 | 表 | Tushare 接口 | 发布窗口 / 节奏 |
| --- | --- | --- | --- | --- |
| local_kline.db | `E:\Quant\db\local_kline.db` | daily / adj_factor / etf_daily / fund_adj | daily、adj_factor、fund_daily、fund_adj | daily 16:00-17:00；adj_factor 次日 08:30-09:30；ETF 18:00 前后 |
| daily_basic.db | `E:\Quant\data\daily_basic.db` | daily_basic（+ `_fetched` 记账表） | daily_basic | 17:00-19:00 |
| stk_limit.db | `E:\Quant\data\stk_limit.db` | stk_limit（+ `_fetched`） | stk_limit | 19:00 前后（保守按 19:30） |
| finance.db | `E:\Quant\data\finance.db` | 12 张：三大报表、fina_indicator、fina_audit、forecast、express、dividend、top10_holders/floatholders、stk_holdernumber、stk_holdertrade | income_vip、balancesheet_vip、cashflow_vip、fina_indicator_vip、forecast_vip、express_vip、dividend、top10_holders、stk_holdernumber、stk_holdertrade… | 按报告期；公告后当日可抓 |
| event.db | `E:\Quant\data\event.db` | 20 张：moneyflow(_dc/_hsgt)、hsgt_top10、top_list、top_inst、limit_list_d、margin(_detail)、share_float、repurchase、pledge_stat、block_trade、index_daily(_basic)、index_weight、sw_daily、ci_daily、fund_nav、cyq_perf | 同名接口（index_weight 月频、pledge_stat 按代码） | 每交易日 18:00-20:00 |
| ref.db | `E:\Quant\data\ref.db` | 13 张：stock_basic、stock_company、namechange、hs_const、index_basic、index_classify、index_member_all、ths_index、ths_member、etf_basic、etf_index、fund_basic、cb_basic | 同名接口 | 快照，低频 |

路径可由环境变量覆盖：`QUANT_DB`（主库）、`QUANT_DB_BASIC`、`QUANT_DB_LIMIT`、`QUANT_DB_FIN`、`QUANT_DB_EVENT`、`QUANT_DB_REF`；`scripts/db_config.py` 里的定义优先。

"更新"不是全量重抓：流水线先算 `target`（当前应已发布的最近交易日），逐表比较 `MAX(trade_date)`，只补落后的交易日；主库涉及文件替换，走 `maintain_db.ps1`（拷出→写→换回），其余两库调 `fetch_by_date.py` 按 `trade_date` 增量写。扩展三库由 `scripts/fetch_new_dbs.py` 负责，它有自己的 `_fetched` 断点：只抓还没有标记的日期 / 报告期，`rows>0` 才算完成（0 行目标会撤销标记，避免"当天还没发布"被当成已完成）。

## 完整性怎么算

以 **Tushare `trade_cal`（SSE）** 为日历基准，而不是本地 `qlib_data\local_cn\calendars\day.txt`（后者停在 2026-11-06，已过期）。

对每张表：

- `expected` = 日历中落在 `[MIN(trade_date), MAX(trade_date)]` 内的交易日数
- `present` = 表里实际的 distinct `trade_date` 数
- `missing` = 差集，附按年直方图与前 60 个日期
- `coverage%` = present / expected
- 重复键：优先看是否存在 `UNIQUE(ts_code, trade_date)` 索引（三库都有）；没有才在最近 30 个交易日抽样 `GROUP BY ts_code, trade_date HAVING COUNT(*)>1`
- `thin` = 最近 30 日中行数低于中位数 60% 的日期（半截数据）

行数只在这里精确 `COUNT(*)`。面板轮询用 `probe.py`，只做索引上的 `MIN/MAX` 与近 30 日 `GROUP BY`，4-6 秒出结果并缓存 60 秒——`MAX(rowid)` 不能当行数（`daily_basic` 被重写过，两者差 500 万）。

## 定时：下限是发布时间，不是拍脑袋

槽位分两类，保存时校验时间必须落在窗口内：

- **早间 09:35-11:30**：接 `adj_factor`（次日 08:30-09:30 发布）。更早跑只会拿到昨天的复权因子。
- **夜间 19:35-23:30**：接 daily（16:00-17:00）、daily_basic（17:00-19:00）、stk_limit（19:00 前后）。19:35 之后才开始，三个库的当日数据都在。

默认 `09:40` + `19:40`，最多四个槽位，至少一个启用。

校验规则（保存前后端各跑一遍）：

- 时间格式 `HH:mm`，类型必填 `morning`/`evening`；
- **启用的槽位**必须落在对应窗口内：早于下限报"早于数据发布时间"，晚于上限报"超出允许范围"（两种文案分开，否则"23:50 早于发布时间"这种说法自相矛盾）；
- 停用的槽位只要时间能解析就允许保存——先停用一个越界槽位、之后再调，是正常操作；
- 两个启用槽位不得是同一时刻：重复会被拒绝（否则任务会注册两个同分钟触发器，第二个被 `IgnoreNew` 直接吞掉，而早间槽位还可能被整体覆盖）。

保存动作会：

1. 写入 `E:\Quant\.cache\quant_db_refresh_schedule.json`（唯一配置真源）；
2. 调 `lib\task.ps1` → `scripts\register_daily_task.ps1 -Times <启用槽位>`，重注册 Windows 计划任务 `Quant-DailyUpdate`（`-Force`，`StartWhenAvailable`，`MultipleInstances IgnoreNew`，超时 2 小时）；
3. 全部槽位停用时调 `-Uninstall` 卸载任务。

保存是**整体覆盖**：任务原有的其它时间点会被这次保存的槽位替换掉。反过来，如果任务是用命令行手工改过、或槽位早于发布时间才被改过，面板不会偷偷改回来 —— 它把差异摆出来（`taskDrift`），在"定时"页顶部提示"任务实际 A，面板设置 B"，旁边给一个「按当前设置重新注册任务」按钮，由人决定何时对齐。

本机首次接入时，任务原有槽位是 `09:40 / 18:20 / 19:05`：18:20 早于 `daily_basic`（17:00-19:00）与 `stk_limit`（19:00 前后）发布，19:05 也仍可能早于 stk_limit；按上面的下限改成 `09:40 / 19:40`。

另有一层**进程内兜底定时器**（`ctx.timeout`）：到点先看 `logs\daily_pipeline_status.json` 的 `at`，10 分钟内已有运行就跳过；再看 `logs\daily_pipeline.lock` 是否还新鲜（4 小时内，与流水线自己的 stale 判据一致）——计划任务和它同一分钟起跑时，状态文件还没写出来，只有锁能立刻说明"已经有人在干活"。全部槽位停用时定时器不会停摆，而是每 10 分钟重新看一次，否则重新启用槽位后要等进程重启才生效。

保存槽位时还会**立即重挂兜底定时器**：`armTimer` 维护一个代数（generation），重挂时先把旧定时器清掉再加新的，避免"面板改了时间、进程内仍按旧时刻触发"。`/api/state` 的 `timer.nextAt` 就是它当前的下一次触发时间，可以据此确认改动生效。

**同机其它量化任务**：`task.ps1` 的 status 顺带列出 `Quant-*` 里除 `Quant-DailyUpdate` 之外的任务（名称、状态、触发时刻、脚本名），面板"定时"页只读展示。本机现状有两个：`Quant-DailyUpdate-Early`（15:35，`wait_and_update.ps1`，Ready）和 `Quant-DBMaintain`（16:30，`maintain_db.ps1 -Optimize`，Disabled）。它们和本插件的时段一样会跑同一套流水线，改时间前值得先看一眼，别撞车。

## 手动刷新

`POST /quant-db/api/refresh` 起一次 `daily_pipeline.ps1 -MaxAttempts 1 -NoRetry`：

- 不重试、不等待发布 —— 补的是"该有但还没有"的最近几个交易日；
- 单飞：有运行在跑时返回 409，避免两个进程同时换主库文件；
- 退出码：`0` 全部到位、`10` 仍落后（数据还没发布，正常）、`2` 预检失败、`3` 已有实例、`1` 未捕获异常；
- 干跑（`dryRun`）只做预检与决策，不抓不写；
- `source` 只接受 `manual` / `tool` / `timer:<槽位id>`，其余一律记为 `manual`（运行历史是给人看的，不接受任意字符串）；
- 请求体不是合法 JSON 时回 400，而不是悄悄当成 `{}` —— 否则一个残缺的 body 会让"干跑"变成真跑。

结果追加到 `logs\quant_db_refresh_runs.jsonl`，面板"最近运行记录"读的就是它。

真跑成功（`exit 0` 且不是干跑）后会**删掉核查缓存** `E:\Quant\.cache\quant_db_audit.json` 与行数缓存 `quant_db_rows.json`：刚更新过的库，旧报告描述的是更新前的数据，宁可让面板显示"还没核查"也不显示过期的行数。干跑不动库，不失效。

## 扩展三库怎么更新

`finance.db` / `event.db` / `ref.db` 不走 `daily_pipeline.ps1`，而是流水线成功后在同一个刷新任务里接一段 `scripts\fetch_new_dbs.py`：

- `event.db` 每次刷新都跑（每日节奏）；
- `finance.db` 与 `ref.db` 只在"上次尝试超过 7 天"或"周日晚间"跑（季度 / 快照节奏）——上次尝试时间记在 `.cache\quant_db_extra_last.json`；
- 每段单独计时，结果记进运行历史的 `ext: [{db, code, durationS, error}]`，面板"更新中"会显示当前跑的是哪一段；
- 一段失败不会把已经成功的流水线判成失败（`extError` 单独记）；
- 三个库共用同一份 `fetch_new_dbs.py` 断点：已抓过的日期/报告期不会重抓，所以日常这一段的耗时通常是几秒到一两分钟。

新鲜度按各自节奏判断，不是一律比交易日：

| 节奏 | 判断方式 | 面板上的说法 |
| --- | --- | --- |
| 每日（event） | 比 `target` 交易日，落后的天数 | 落后 N 天 |
| 季度（finance） | 比最近一个已结束的报告期，落后的期数 | 落后期数 |
| 快照（ref） | 最后一次 `_fetched` 距今的小时数（>48 h 算旧） | 抓取距今 |

行情类表用 `trade_date`/`nav_date` 的最新值做基准；`repurchase.end_date` 这类"计划到期日"会把 `MAX` 拉到未来，所以不进基准。

### 覆盖深度：不只看"最新一天有没有"，还看"历史上有没有"

"最新日期对不对"只证明今天跑过，证明不了历史齐全。`probe.py` 因此从 `_fetched` 里按接口聚合出 `apis: [{api, total, done, unit, first, last}]`：

- `unit` 由断点键的形态判定——`range:` 前缀是区间、8 位数字是日期、其它是代码（`pledge_stat`/`fina_audit` 是代码，`index_weight` 是 `指数|日期` 也算代码）；
- `coverageDeepest` = 日期型接口里最深的那个 `done` 数；
- `thinApis` = `done * 10 < coverageDeepest` 的接口（最深 ≥ 50 才判），面板上以橙字列出"覆盖偏浅"。

这条规则**只对每日节奏的库（event）生效**。对 `finance.db` 会误报：六个 `_vip` 报表接口按报告期抓（87 期），而 `dividend` 按公告日抓（3,751 天），拿 3,751 去要求 87 显然不成立。`ref.db` 是快照，没有深度概念，一律不判。

抓取进程正在写库时，探针用 `immutable=1` 读会看到半截页，SQLite 报 `database disk image is malformed`。这不是损坏：`busy` 非空时 `entry.partialRead` 置 true，面板会写"正在写入，本次读取不完整"，不要据此判断库坏了。

### 抓取器的锁与退出码

同一个库同一时间只允许一个 `fetch_new_dbs.py` 进程写。`scripts\fetch_new_dbs.py` 用 `logs\fetch_<db>.lock`（内容 `pid=<进程号> at=<epoch> db=<键>`）做按库互斥：

- 进程号已死、或锁超过 6 小时 → 视为残留，自动接管；
- 否则直接退出，**退出码 3**，打印 `!! 另一个抓取进程正在跑 <db>（pid=N），本次跳过`。

退出码 3 不是失败：面板记成"已在跑（跳过）"，也不写"上次运行"（跳过不是一次尝试）。没有这层锁时，日常补齐和手动补抓撞在同一库上，会互相等 SQLite 写锁（`busy_timeout=30000` 之后报 locked），而且两边重抓同一批 target 纯属浪费。

Windows 上判活用 `OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION)` + `GetExitCodeProcess == 259`，**不能用 `os.kill(pid, 0)`**——Windows 上那个调用会走进 `TerminateProcess`，可能直接把对方杀掉。

### 长跑的抓取放哪里跑

`fetch_new_dbs.py` 全量补抓要几小时，宿主选择踩过三次坑，结论是**用 WMI 创建进程**：

| 宿主 | 结果 |
| --- | --- |
| `pwsh` 后台作业 | 作业对象关闭时整棵进程树被回收，插件自己 spawn 的子进程也一起死（一次真刷新因此留下 `ext: event code=1073807364`） |
| 一次性计划任务 | 运行中的实例会被干掉，`Last Result = 0xC000013A`（`STATUS_CONTROL_C_EXIT`），日志尾部一个 `^C` |
| `subprocess` + `DETACHED_PROCESS`/`BREAKAWAY_FROM_JOB` | 作业不允许 breakaway 时静默退化成普通子进程，工具调用结束就被杀 |
| `Invoke-CimMethod Win32_Process Create` | 父进程是 `WmiPrvSE`，不在工具调用的作业对象里，工具返回后继续跑 ✅ |

```powershell
Invoke-CimMethod -ClassName Win32_Process -MethodName Create `
  -Arguments @{ CommandLine = 'cmd /c E:\Quant\.tmp\event_backfill.cmd' }
```

日志写在 `E:\Quant\logs\event_backfill.log` / `fin_backfill.log`，`.cmd` 里固定 `PYTHONUTF8=1`、`PYTHONIOENCODING=utf-8`，否则中文进度在 GBK 控制台里是乱码。

## 延迟与缓存

`/api/state` 会跑探针读三个 GB 级文件，冷启动约 5 s。为了不让面板每 60 s 的轮询卡住：

- 快照过期时**先返回上一份快照**，后台单飞重读（stale-while-revalidate），响应里 `probeAgeS` 是快照年龄、`probeRefreshing` 说明后台是否在刷新；
- 只有 `?force=1`（以及面板上明确要求刷新的动作）才等真探测；
- 计划任务状态单独缓存 120 s（每次读都要 spawn 一次 PowerShell，约 1.2 s），保存槽位时主动失效。

行数统计是另一条独立路径，因为它是**精确 `COUNT(*)`**（六张千万行表，页缓存热时不到 1 s，冷时几十秒），不能挂在轮询上：

- 结果落在 `E:\Quant\.cache\quant_db_rows.json`，TTL 6 小时；缓存里必须恰好是六个库（`main/basic/limit/fin/event/ref`），旧版本写的三库快照会被判为过期并重算；
- `/api/state` 发现缓存过期就**后台起一次统计**（面板先显示上一份，标"已过期，后台重新统计中"），绝不阻塞请求；
- 面板上有"重新统计行数"按钮走 `POST /api/rows`；
- 真跑更新成功后会删掉这份缓存（行数已变），下次打开面板自动重算。

## HTTP 接口

| 方法 | 路径 | 说明 |
| --- | --- | --- |
| GET | `/quant-db/api/state[?force=1]` | 探针快照（`probe.dbs` 行情三库 + `probe.extra` 扩展三库）+ 流水线状态 + 定时 + 计划任务 + 最近运行 + `rows` + `probeAgeS`/`probeRefreshing`/`timer.nextAt` |
| POST | `/quant-db/api/refresh` | `{dryRun?:boolean}` 起一次更新（真跑会连扩展三库一起补） |
| GET | `/quant-db/api/audit` | 缓存的核查结果（`hasData`、`stale`、`error` 给出上次失败原因） |
| POST | `/quant-db/api/audit` | 重新核查（10-60 s） |
| GET | `/quant-db/api/rows` | 行数快照（`at`/`stale`/`running`/`totalRows`/`dbs`） |
| POST | `/quant-db/api/rows` | 重新统计行数（单表 `COUNT(*)`，冷启动可达数十秒） |
| GET/POST | `/quant-db/api/schedule` | 读 / 校验保存槽位并重注册任务 |
| GET | `/quant-db/api/log?lines=200` | 流水线日志尾部（行数夹在 20-2000） |
| GET | `/quant-db/api/task` | 计划任务状态 + 同机其它 `Quant-*` 任务（`siblings`） |
| GET | `/quant-db/api/jobs[?force=1]` | 本机全部更新任务：8 条任务的渠道、计划任务状态、面板时间、上次运行、是否正在跑；另带 `jobTasks`（面板记的时间/启停）与 `windows`（允许时间范围） |
| POST | `/quant-db/api/jobs/run` | `{key, dryRun?}` 立即跑一条任务（`pipeline` 委托刷新、`extras` 起抓取、`task`/`script` 直接起脚本），已有同名在跑时 409 |
| POST | `/quant-db/api/jobs/toggle` | `{key, enabled}` 启用 / 停用该任务的计划任务（`Enable-ScheduledTask` / `Disable-ScheduledTask`，不会删任务） |
| POST | `/quant-db/api/jobs/time` | `{key, time}` 改执行时间：先按该任务的允许窗口校验，再重注册 Windows 任务 |
| GET | `/quant-db/api/history?limit=30` | 运行历史（1-200，非法值回落 30） |

## 面板上"每个库有多少行、是什么数据"

- 三张库卡：`最新交易日 / 落后 / 总行数 / 文件大小 / 最后写入`，表内每行带 **总行数**、最新日行数、以及"这是什么表"的一句话（`daily`=A 股日线、`adj_factor`=复权因子……）；
- 「三个库分别是什么数据」卡片：每个库的用途一句话 + 表清单 + **真实字段名**（探针从 `PRAGMA table_info` 读，表结构改了面板自动跟着变）+ 时间范围 + Tushare 发布窗口；
- 「扩展库」卡片：`finance.db` / `event.db` / `ref.db` 各一张小卡，显示总行数、表数、最新数据（报告期 / 交易日 / 最后抓取）、落后程度、文件大小与更新节奏；覆盖偏浅时多一行橙字（`覆盖偏浅：fund_nav（3）、…，最深的接口已抓 343 天`），有进程正在写库时再多一行"本次读取不完整"；"完整性"页底部另有两张表——每库的 `_fetched` 完成标记数与最后抓取时间，以及每日库各接口的抓取深度（`接口 / 已完成 / 标记数 / 覆盖区间`，按完成天数升序，偏浅的染色）；
- 更新进行中会显示**当前阶段**（`更新行情三库` → `补扩展库 event.db` → `收尾`）和已经跑完的扩展库（`finance.db 11s · ref.db 6s`）；运行记录每条也带一行"扩展库：…"，超时或失败会单独标出，不影响该次流水线本身"成功"的判定；
- 行数与字段都来自探针/统计脚本，前端不硬编码任何表结构。

### 「更新任务」页签

面板现在是**本机全部数据更新任务的一个入口**，不再是"只管一个 Quant-DailyUpdate"。8 条任务按来源分四类：

| 渠道 | 任务 | 说明 |
| --- | --- | --- |
| 面板流水线 | 行情三库（`Quant-DailyUpdate`） | 就是"总览/定时"页管的那条：`daily_pipeline.ps1` 补三库，真跑还会连带扩展三库 |
| 计划任务 | 盘后发布即更新（`Quant-DailyUpdate-Early`） | 15:35 起每 3 分钟探一次 Tushare 发布状态，就绪立刻跑流水线，最多等 100 分钟；`wait_and_update.ps1` |
| 计划任务 | 库维护 / 收缩（`Quant-DBMaintain`） | `maintain_db.ps1 -Optimize`：拷出主库副本 → Python 改副本 → 指纹校验后原子换回；**它也是主库写入路径之一** |
| 面板附带 | `finance.db` / `event.db` / `ref.db` | `fetch_new_dbs.py --db <key>`，随面板刷新串行执行（`event` 每轮、`fin`/`ref` 7 天或周日） |
| 手动重建 | qlib 二进制 / gtja191 因子面板 | `build_qlib_bin.py`、`rebuild_gtja191_panel.py`，几分钟到几十分钟，必须二次确认 |

每张卡片显示：来源徽章、任务名、计划任务状态与槽位、更新内容、下次运行、面板时间、上次运行（时间 + 退出码 + 一句摘要）、允许时间窗口，以及按钮：

- **立即运行**（8 条都有；手动重建要点两次，第一次只是把按钮变成"确认运行"）；
- **干跑**（只有支持 `-DryRun` / `--dry-run` 的才有：面板流水线、库维护。`wait_and_update.ps1` 没有这个开关，所以不显示，避免"点了干跑却把真活儿干了"或"传了未知参数直接报错"）；
- **停用 / 启用**（计划任务类）：走 `Enable-ScheduledTask`/`Disable-ScheduledTask`，任务保留、时间保留，只是不起火；
- **改时间**：`input[type=time]` + 「改时间」按钮，服务端按该任务的窗口校验后重注册。

允许时间窗口（同样是"不早于 Tushare 发布"，并留出发布到落库的余量）：

| 任务 | 窗口 | 理由 |
| --- | --- | --- |
| 盘后发布即更新 | 15:00–20:00 | 它只轮询发布状态，数据没出来不写库，所以可以比流水线早 |
| 库维护 / 收缩 | 16:10–23:30 | 要等 `daily` 落库后再做清理/收缩 |

「上次运行」不对所有任务用同一种口径：面板流水线读 `daily_pipeline_status.json`；`early` 解析 `logs\wait_and_update.log` 尾部的 `pipeline finished rc=N` / `gave up after N probes`；`maintain` 解析 `logs\db_maintenance.log` 的 `done in Ns` 与最后一个 `[ERROR]`；三个扩展库读 `_fetched` 之外的 `quant_db_extra_last.json`；两个重建脚本用它自己日志文件的 mtime（并明确标注"未核对退出码"）。宁可不给退出码，也不把文件时间当成"跑成功了"。

## Agent 工具

- `quant_db_status` — 六库新鲜度、落后天数/期数、近 30 日行数、最近一次运行、定时与任务状态
- `quant_db_refresh` — 立即跑一次并等结果（`dryRun` 只预检）
- `quant_db_audit` — 行情三库的完整性核查（默认读 10 分钟缓存，`force` 重跑）
- `quant_db_schedule` — 读 / 改定时槽位（改动即重注册计划任务）
- `quant_db_jobs` — 本机 8 条更新任务的总入口：`list`（默认）/ `run`（`confirm=true` 才动手动重建）/ `toggle` / `time`

## 实现要点

- 子进程一律用**文件描述符**接管 stdout/stderr（`stdio: ['ignore', fd, fd]`），不用管道：DSH 的 Windows 沙箱下管道 stdio 会 `spawn EPERM`。临时日志在 `E:\Quant\.tmp\`，跑完删除；`spawn` 直接抛错时也删，不留垃圾。
- 超时用 `taskkill /PID <pid> /T /F` 杀整个进程树：真正写库的是 PowerShell 拉起的 python，只 kill 直接子进程会留下孤儿继续改库。
- 只用系统自带 **Windows PowerShell 5.1**（`System32\WindowsPowerShell\v1.0\powershell.exe`）：本机没有 pwsh 7。
- 所有 `.ps1` 保持纯 ASCII —— 本机按 GBK 读脚本，中文会乱码。
- SQLite 用 `immutable=1` 只读打开 + `mmap 2 GiB` + 256 MiB 页缓存；写库时流水线自己会放 `.maintlock`/`.new`，探针检测到这些标记就先不读表，标"维护中"。
- 读 `logs\daily_pipeline_status.json` 前先剥掉 UTF-8 BOM：PowerShell 5.1 的 `Out-File/Set-Content` 默认带 BOM，`JSON.parse` 会在第一个字符就抛错，表现成"状态文件明明有内容，面板却当成没有"。
- 面板文案走 `locale` 服务的当前语言，侧栏标签中英双语；样式全部限定在 `.qdb` 下，不污染宿主。
- 后台任务（刷新/核查）的 promise 都挂了一个空 `catch`：面板只轮询状态、没人 await 它，未处理的 rejection 会直接把宿主进程带下线。
- 刷新结束的清理全放在 `try/finally` 里，并且历史写入失败也不跳过 `running.refresh = null` —— 否则一次写盘异常会让面板永远显示"正在更新"。
- 计划任务"从未运行"时报 `1999-11-30` 占位时间，`task.ps1` 把它归一成 `null`，面板显示 `—` 而不是一个假的上次运行时间。

## 常见情况

- **"落后 0 天"但仍显示落后**：看"目标交易日"的注记——16:00 前按前一交易日算，属正常。
- **某张表近期行数骤降**：核查页"近期行数偏少"会把日期与行数列出来（本机现状：`etf_daily` 的 2026-10-16、10-19、10-20 各只有 302 行，而中位数约 2180，属于当天只抓到了一部分 ETF）。这类历史半截日不会被日更补上——日更只补"最新交易日"，回补要用 `scripts\maintain_local_db.py` 一类的按代码增量脚本。
- **任务注册失败**：面板"Windows 计划任务"卡片会显示 `exists:false` 或 `applied.message`；多半是当前用户无计划任务权限（principal 为 Interactive/Limited），改用手动刷新或启用兜底定时器。
- **主库正在换文件**：三张卡会显示"维护中"并列出锁文件名，等 1-7 分钟再刷新即可。
- **槽位改了但任务没跟着变**：看是否点的是"保存"（只有保存才会重注册）；`taskDrift.mismatch` 为真时页面顶部有提示。
- **配置文件被手工改坏**：设置文件解析不出来时面板会显示"配置文件无法解析，已临时回退到默认时段"，照常保存一次就覆盖修复（不会静默用默认值骗人）。
- **命令行工具报错而不是崩栈**：`probe.py --recent abc`、`audit.py --db nope` 都会输出 `{"ok":false,"error":"…"}` 并以退出码 2 结束；面板把它们当失败展示，保留上一次的成功结果。
- **同机还有别的更新任务**：它们现在都在面板的「更新任务」页签里 —— `Quant-DailyUpdate-Early`（15:35 起轮询）、`Quant-DBMaintain`（默认停用，16:30 维护），加上两个手动重建脚本。想少跑一遍就把它停用；`early` 提前跑过之后，19:40 那次会变成"已经是最新"，属正常。
- **扩展库显示"写入中"或更新卡在这一段**：`fetch_new_dbs.py` 在跑（首抓全市场财报/资金流要几十分钟）。它持写锁，同库的其它抓取会排队到 `busy_timeout`。看 `.tmp\qdb-*.log` 或任务管理器里的 `python.exe ... fetch_new_dbs.py` 确认；等它结束再手动刷新。
- **扩展库落后但不该落后**：先看"已完成标记"数（`_fetched`）。某接口标记为 0 说明它的目标日期全是 0 行——通常是当天数据还没发布；`rows>0` 才算完成，所以第二天会自动重试，不需要手工清标记。

## 验证方式（接入时实际跑过的）

- `GET /quant-db/api/state` 200；三库 `state=fresh`、`lagDays=0`、`maxDate=20261126`；未保存过时 `schedule.source=default`，保存后变为 `file`。
- `POST /quant-db/api/refresh {dryRun:true}` → 12 s 完成、`exit 0`、状态文件与运行历史各新增一条。
- 计划任务重注册后 `slots` 变为 `09:40/19:40`、`nextRun` 正确；2026-11-27 09:40 那一次由任务自身触发并 `exit 0`。
- `POST /quant-db/api/audit` → 8 s，三库 `coveragePct=100`、`missingCount=0`、`dupes=0`，`etf_daily` 有 3 个近期"偏少"日（见下）。
- 定时校验：提交 `evening 18:20` / `morning 09:00` 均 400，错误文案带窗口与发布时间说明；`23:50` 报"超出允许范围"；重复时刻 400；停用的越界槽位可保存。
- 请求体校验：`/api/refresh`、`/api/schedule` 收到非法 JSON 均 400；`/api/refresh` 里伪造的 `source` 被改写成 `manual`。
- 面板：用一个小型 React 运行时把 `client.js` 挂起来，对着真实 HTTP 接口渲染——侧栏图标、三页签、三张库卡、热力图、运行记录、日志尾、核查表、槽位编辑器全部正常出图，空数据/无任务时也不报错（21 项断言全过）。

第二轮（自查后）补测，共 44 项断言全过：

| 组 | 结果 |
| --- | --- |
| 接口回归 25 项 | 热态 `/api/state` 3 ms、`?force=1` 真探测 5.5 s、改时间后 `timer.nextAt` 立即跟着变（19:40→19:35→19:40）、8 个窗口边界、`enabled:"false"` 400、槽位 id 净化、`history?limit=` 生效、损坏配置给出 `corrupt+note`、干跑 200、恢复后 `taskDrift.mismatch=false` |
| 延迟与缓存 14 项 | 过期快照 10 ms 返回且 `probeAgeS=62`、`probeRefreshing=true`，后台刷新后年龄回落；真跑 10.9 s、`exit 0` 后核查缓存被删（`hasData=false, stale=true`），重跑核查恢复 |
| 面板 5 项 | 槽位页出现只读的"同一台机器上还有 2 个量化任务"（`Quant-DailyUpdate-Early 15:35 · wait_and_update.ps1`、`Quant-DBMaintain Disabled 16:30 · maintain_db.ps1`）；把保存响应改成 `applied.ok=false` 后，页面显示"时段已保存，但计划任务没有同步成功：boom: access denied"而不是假装成功 |
| 计划任务适配器 | 用一次性任务名 `Quant-QDB-Test` 验证 `apply`→Ready(19:40)、`status`→正确、"从未运行"的 `1999-11-30` 归一为 `null`、`disable`→任务消失，真任务未受影响 |

第三轮（行数与库说明）补测，共 34 项断言全过：

| 组 | 结果 |
| --- | --- |
| 接口 17 项 | `state.rows` 结构完整；`probe.dbs[].desc` 与 `tables[].note/columns` 下发；自动后台统计得到 `totalRows=66,547,055`（`local_kline.db` 34,282,044 / `daily_basic.db` 16,087,152 / `stk_limit.db` 16,177,859）；`POST /api/rows` 200；`_fetched` 辅助表计数 5224 |
| 面板 17 项 | 库卡出现 `总行数` 与 `34,282,044`、每表行数与一句话说明；「三个库分别是什么数据」卡片输出三段用途、真实字段（`ts_code · trade_date · open…`、`turnover_rate…`、`up_limit · down_limit`）、`万 行` 汇总与 `时间范围 2005-06-01 → 2026-11-26`；缺行数快照时降级显示`未统计`不报错 |

第四轮（接入扩展三库）补测：

| 项 | 结果 |
| --- | --- |
| 探针 | `python -B lib\probe.py --recent 5` → `probe.extra` 三库齐全：`fin fresh max=20260930 lagPeriods=0 tables=12/12`、`event fresh lagDays=0 tables=20/20`、`ref snapshot ageHours=0 tables=13/13`；行情三库仍 `fresh`；`elapsedMs≈5.2 s` |
| 行数 | 六库重算 `totalRows=69,274,203`（`fin 1,488,556` / `event 790,199` / `ref 448,393` 增量并入）；旧 3 库快照被 `ROWS_KEYS` 形状校验判过期，不会冒充 |
| 刷新链 | 干跑 `running.refresh.phase=pipeline`、`ext=[]`；真跑会依次给出 `extras:event` 等阶段，失败只记 `extError` 不改流水线结论 |
| 面板 | 「扩展库」卡片渲染 10 项断言全过（标题、三个库名、`1,488,556`/`790,199` 行数、`最新报告期`/`最后抓取`/`最新交易日` 三种 cadence 文案、`落后期数`）；`namechange` 补抓后 `ref.db` 14,280 行、标记 1 条 |
| 进度文案 | `phaseText`/`extText` 加 RunPanel/HistoryPanel 共 7 项断言全过：`extras:event` → 「补扩展库 event.db（fetch_new_dbs.py）」、运行中显示「已完成的扩展库：finance.db 11s · ref.db 6s」、历史行显示「扩展库：…」与「扩展库出错：…」；`_fetched` 标记数在完整性页用千分位 |

第五轮（把全部更新任务搬进面板）：

| 项 | 结果 |
| --- | --- |
| `task.ps1` 泛化 | `-Action status/apply/register/enable/disable/remove/list` 全通；`status` 返回主任务 `Ready @09:40/19:40` 与 `siblings` 两条；`register` 把 `Quant-DBMaintain` 改到 16:45 再改回 16:30；`disable`/`enable` 用 `Disable/Enable-ScheduledTask`（任务保留，不再 Unregister） |
| 计划任务原状还原 | 验证后 `Quant-DBMaintain` 回到 **Disabled + 16:30**，`Quant-DailyUpdate` 仍 `Ready 09:40/19:40`（未动） |
| `/api/jobs` | 8 条任务齐全、字段完整（渠道/计划任务状态/面板时间/上次运行/窗口/`supportsDryRun`）；`pipeline` 上次 `19:05:29 退出码 0`、`early` 上次 `16:21:36 退出码 0 — 流水线退出码 0`、`maintain` 上次 `16:20:16 — done in 531.1s`（无退出码就不编一个） |
| 改时间 | `maintain → 16:45` 成功（任务 `Ready`、`nextRun` 跟随）；`maintain → 09:00` 被拒：`09:00 不在允许范围 16:10-23:30（等 daily 发布后再清理/收缩）` |
| 启停 | `toggle enabled:false` → `Disabled`；`enabled:true` → `Ready`；`jobTasks` 同步记录 |
| 立即运行 | `POST /api/jobs/run {key:'ref'}` → `{ok:true,started:true}`，2 s 后 `/api/jobs` 里 `ref.running` 有 `startedAt`，42 s 后归 `null`，运行历史新增一条 `source:'job'` |
| 面板 | `JobsTab` 离线渲染 **19/19** 断言全过（标题、`共 8 条`、8 个任务名、四种渠道徽章、`上次：… 退出码 0`、无记录时`还没有运行记录`、`允许时间 15:00–20:00`、二次确认提示、无渲染错误） |
| 修掉的 4 个真问题 | ① `runJob` 里 `logFile` 未定义 → task/script 一跑就 ReferenceError；② 扩展库任务不设 `running.jobs[key]` → 面板永远看不到"正在跑"，且不更新 `lastRun`；③ 若干时间戳用 `toISOString()`（UTC）→ 面板显示早 8 小时；④ 工具返回 `started` 却被渲染成"没有登记任何更新任务" |
| 编码 | `task.ps1` 加 `[Console]::OutputEncoding = UTF8`：此前中文任务描述在 JSON 里是乱码（写进计划任务是好的，只是读回来解码错） |

第六轮（覆盖深度、按库锁、长跑宿主）：

| 项 | 结果 |
| --- | --- |
| 覆盖深度 | `probe.extra[].apis` 23 项接口聚合齐全；`event coverageDeepest=404`、`thinApis=[fund_nav 3, index_dailybasic 3, margin 3, margin_detail 3, block_trade 4, ci_daily 4]` 正是"日频接口只抓了最近 4 天"的指纹；`fin deepest=3751 thin=[]`（季报 87 期不参与比较）、`ref thin=[]` |
| 发现的真缺口 | `event.db` 15 个日频接口只有 `20261124–20261127` 四天（首抓时被 `--only` 限定过）；`finance.db` 的 `stk_holdernumber` 只有 400 个报告期、`stk_holdertrade` 只有 2,833 行（前者按报告期抓但接口忽略 `period`，后者按区间抓但服务端固定截断 3,000 行）→ 都已改成按 `ts_code` 抓，`by_code` 补 `start_date`/`end_date` |
| 按库锁 | 伪造活 pid 的锁 → `!! 另一个抓取进程正在跑 event（pid=…），本次跳过` + `exit=3`、锁文件保留；`pid=999999 at=1` → 判残留、接管并删除；面板把 3 记成「已在跑（跳过）」且**不写**"上次运行"（跳过不是一次尝试） |
| 长跑宿主 | 计划任务承载的补抓被 Ctrl+C 打死（`Last Result=0xC000013A`、日志尾部 `^C`）；`DETACHED_PROCESS` + `BREAKAWAY_FROM_JOB` 在作业不允许 breakaway 时退化成普通子进程，工具调用结束即被回收；改用 `Invoke-CimMethod Win32_Process Create` 后进程父级是 `WmiPrvSE`，跨工具调用持续运行（两个补抓均存活并各自持锁） |
| 读库假象 | 补抓写库期间 `probe` 报 `database disk image is malformed` + `busy=['finance.db-journal']` → `partialRead=true`，面板提示"正在写入，本次读取不完整"，不是库损坏 |
| 面板 | 渲染冒烟 8 个组件全过（`ExtraCards 30904`、`AuditTab 83992` 字符），橙字"覆盖偏浅"与"接口深度"表都出现；`/api/state?force=1` 六库 `state` 分别为 `fresh/fresh/fresh/fin busy/event fresh/ref snapshot` |

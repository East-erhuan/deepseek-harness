# dsh-quant-db-refresh

DSH 插件：六个本地量化库的更新面板——行情三库（`local_kline.db` / `daily_basic.db` / `stk_limit.db`）按交易日更新，扩展三库（`finance.db` / `event.db` / `ref.db`）按各自节奏更新。

- 侧栏「数据更新」面板：总览 / 更新任务 / 完整性 / 定时 四个页签
- 每个库有多少行、是什么数据：库卡显示总行数与每表行数，「三个库分别是什么数据」卡片列出用途、真实字段名、时间范围与发布窗口；「扩展库」卡片显示 `finance.db` / `event.db` / `ref.db` 的最新报告期 / 交易日 / 抓取时间
- 覆盖热力图：最近 30 个交易日 × 每张表，缺失与"半截"日期一目了然
- 完整性核查：行情三库按 Tushare `trade_cal` 逐表算缺失日期、覆盖率、重复键、行数异常；扩展三库按 `_fetched` 断点与各自节奏核对，并额外给出**每个接口的抓取深度**（"最新一天有没有"之外，还看"历史上有没有"，偏浅的会标出来）
- 定时：槽位必须晚于 Tushare 发布时间（早间 09:35-11:30、夜间 19:35-23:30），保存即重注册 Windows 计划任务
- 手动刷新：立即补缺失交易日并顺带补扩展库，支持干跑
- 更新任务总入口：本机 8 条数据更新（面板流水线 / 盘后发布即更新 / 库维护 / 三个扩展库 / qlib 与因子面板重建）都能在面板里看到上次、下次、运行中状态，并可立即运行、启停、改时间（时间按每条任务自己的发布窗口校验）
- Agent 工具：`quant_db_status` / `quant_db_refresh` / `quant_db_audit` / `quant_db_schedule` / `quant_db_jobs`

设计细节见 [docs/DETAIL.md](docs/DETAIL.md)。

## 目录

```
package.json          dsh.bundle / dsh.client 声明
cordis.patch.yml      插入 quant-db-refresh 条目
icon.svg              侧栏图标
locale/{zh,en}.json   插件管理器里的标题/描述
docs/DETAIL.md        详细设计说明（插件详情页）
lib/index.js          Host：HTTP 路由 + 五个工具 + 8 条任务的注册表 + 兜底定时器
lib/client.js         Client：侧栏图标 + 主面板（四页签，含「更新任务」）
lib/probe.py          快速探针（索引查询，60 秒缓存；行情三库 + 扩展三库）
lib/rows.py           精确行数统计（六库各表 COUNT(*)，缓存 6 小时）
lib/audit.py          完整性核查（精确 COUNT(*)）
lib/quantlib.py       共用：路径、日历、只读连接、六库清单与表说明
lib/task.ps1          计划任务适配器：status/apply/register/enable/disable/remove/list
```

## 依赖

- Python：`E:\Quant\.venv\Scripts\python.exe`（3.12，仅用标准库；可用 `QUANT_PY` 覆盖）
- PowerShell：系统自带 5.1（`System32\WindowsPowerShell\v1.0\powershell.exe`；可用 `QUANT_POWERSHELL` 覆盖）
- 已有脚本：`E:\Quant\scripts\daily_pipeline.ps1`、`register_daily_task.ps1`、`fetch_new_dbs.py`（扩展三库）
- Tushare token：`E:\Quant\.secrets\tushare_token.txt`（读交易日历；扩展库抓取由 `fetch_new_dbs.py` 自己读）

## 抓取器的按库锁

`fetch_new_dbs.py` 用 `E:\Quant\logs\fetch_<db>.lock` 保证同一个库只有一个进程在写：拿不到锁就打印 `!! 另一个抓取进程正在跑 <db>（pid=N），本次跳过` 并**退出码 3**。面板把退出码 3 显示成「已在跑（跳过）」，不算失败、也不更新"上次运行"。

长跑补抓（全量历史）要放在 `pwsh` 的作业对象之外，否则工具调用一返回就被连带杀掉：

```powershell
Invoke-CimMethod -ClassName Win32_Process -MethodName Create `
  -Arguments @{ CommandLine = 'cmd /c E:\Quant\.tmp\event_backfill.cmd' }
```

## 安装 / 更新

```
plugin_manager action=install_bundle target=E:\Quant\plugins\quant-db-refresh
```

改动 `lib/index.js` 后需要重新安装（Host 侧代码在加载时读取）；`lib/client.js` 改动会随客户端 bundle 重建生效。两者的验证入口：

```
GET http://127.0.0.1:8527/quant-db/api/state
```

## 卸载

```
plugin_manager action=remove_bundle target=dsh-quant-db-refresh
```

计划任务不会自动删除；如不再需要，在面板「定时」页把槽位全部停用后保存，或直接

```
powershell -NoProfile -ExecutionPolicy Bypass -File E:\Quant\scripts\register_daily_task.ps1 -Uninstall
```

## 状态文件

| 文件 | 用途 |
| --- | --- |
| `E:\Quant\.cache\quant_db_refresh_schedule.json` | 定时槽位（唯一真源） |
| `E:\Quant\.cache\quant_db_audit.json` | 最近一次核查结果（10 分钟缓存） |
| `E:\Quant\.cache\quant_db_rows.json` | 六库行数快照（6 小时缓存，必须恰好六个库） |
| `E:\Quant\.cache\quant_db_extra_last.json` | 扩展三库上次抓取尝试时间（决定 finance/ref 是否到期） |
| `E:\Quant\.cache\quant_db_job_tasks.json` | 面板为「盘后发布即更新」「库维护」两条计划任务记的时间与启停 |
| `E:\Quant\.cache\quant_calendar.json` | Tushare 交易日历（6 小时缓存） |
| `E:\Quant\logs\quant_db_refresh_runs.jsonl` | 每次运行的记录（含 `ext` 扩展库结果） |
| `E:\Quant\logs\daily_pipeline.log` | 流水线自己的日志（面板读尾部） |

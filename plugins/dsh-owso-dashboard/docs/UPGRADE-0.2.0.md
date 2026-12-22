# owso 看板短线增强升级记录（本地库 × 同花顺 API）

- 实施日期：2026-12-22
- 看板数据日：`20261221`（周一）
- 同花顺补充库数据日：`20261221`（`short.lag = 0`）——实施开始时 Fuyao 上游 `UPSTREAM_NETWORK_FAILURE`，先用库内 `20261218` 数据出图并标「滞后 1 日」；11:27 上游恢复，`sync-daily` 补到 `20261221`（涨停池 92、人气榜 30、指数 846/848 条），重新 build 后 `short.thsD=20261221`。
- 龙虎榜数据日：`20261221`
- 目标：把 `E:\Quant\data\ths_extra.db` 的同花顺涨停池 / 人气榜 / 概念行业指数，和本地 `dashboard.db` / `local_kline.db` / `daily_basic.db` / `ref.db` 合起来，补齐涨停板、强势板块、强势个股、连板、龙虎榜等短线模块

## 1. 新增的看板模块

DSH 面板（`owso-dashboard/lib/client.js`）和完整看板（`market-dashboard/template.html` → `out/index.html`）都加了
「短线增强 · 同花顺 × 本地」一整段，读同一份 `payload.short`（约 30KB）：

| 卡片 | 内容 | 用到的数据 |
|---|---|---|
| THS 短线情绪指数 | 昨日涨停表现 / 昨日非ST涨停表现 / 昨日连板 / 同花顺热股 / 龙虎榜指数：当日涨跌 + 近 5 日 | `ths_extra.ths_index_daily`（特色指数） |
| 涨停全览 · 同花顺涨停池 | 全部涨停（含 ST）：连板 / 首封 / 封单 / 成交 / 换手 / 主力净额 / 涨停原因 | `ths_limit_up_pool` + 本地 `daily` / `daily_basic` / `mfdc` / `limit_d` / `sw_member` |
| 连板 · 梯队与晋级 | 连板梯队全名单、连板核心（≥2 板 + 原因 + 封单）、1进2 / 连板晋级 / 昨停溢价、近 5 日晋级表 | THS `continue_day_cnt` 逐日比对 + `mfdc.pct_change` |
| 强势概念 / 强势行业 | 按 5 日涨幅排序的 THS 概念 Top14、行业 Top10：今日 / 5日 / 20日、涨停家数、龙头；另列涨停家数 Top 概念 | `ths_index_daily` + `ths_index_catalog` + `ref.ths_member` 成分匹配涨停池 |
| 强势个股 · 同花顺人气榜 | 热榜 Top30：名次变化 / 新进榜、今涨、5 日涨幅、换手、主力净额、连板数 | `ths_hot_rank_history` + 本地日线 / `daily_basic` / `mfdc` + 涨停池 |
| 龙虎榜 · 当日 | 上榜数 / 主榜净买 / 机构净买；净买 Top10 表（涨跌、净买、占比、机构净买、原因）；机构净买 Top、机构净卖 Top、净卖榜 Top、活跃席位 Top | `dashboard.db.lhb` / `lhb_inst`（Tushare `top_list` / `top_inst`） |

此外：`/owso/api/summary` 的 `compact()` 透传 `short`；`owso_status` 的可读文本新增「短线增强 · 同花顺」段；
`footer` 口径说明补了 THS / 龙虎榜来源。

## 2. 新增 / 改动文件

| 文件 | 改动 |
|---|---|
| `market-dashboard/short_term.py`（新） | 短线增强数据层：只读 THS 库 + 本地库，生成 `short` payload（pool / ladder / sectors / hot / special / lhb + as-of 日期）；任何一块失败只返回 None，不挡 build |
| `market-dashboard/build.py` | import `short_block`；payload 加 `short`；脚注加来源 |
| `market-dashboard/fetch.py` | `SCHEMA` 新增 `lhb` / `lhb_inst`；新增 `pull_lhb()`；`run()` 第 12 步顺带补近 12 个交易日；汇总打印新表 |
| `market-dashboard/auto_update.py` | 新增 `ths_stage()`：`fetch.py` 后调用 `ths_supplement_sync.py sync-daily`（预算 100s、子进程超时 180s，失败不影响 build）；`--force` 现在即使看板已最新也重跑 |
| `market-dashboard/template.html` | 新增短线增强段 CSS + 容器 + 渲染脚本（原生 DOM，与 DSH 面板同数据） |
| `market-dashboard/README.md` | 新增「短线增强」口径与同步说明、文件表 |
| `owso-dashboard/lib/index.js` | `compact()` 透传 `short`；`renderStatus` 打印短线增强；工具描述更新；`export { compact }` 供离线自检 |
| `owso-dashboard/lib/client.js` | 新增 CSS + 7 个短线组件（ShortSpecialCard / ShortPoolCard / ShortLadderCard / ShortSectorCard / ShortHotCard / ShortLhbCard 及辅助）并接进 Panel |
| `owso-dashboard/README.md`、`docs/DETAIL.md` | 更新模块/数据源/自检说明 |
| `owso-dashboard/package.json` | version 0.1.0 → 0.2.0，description 更新 |
| `owso-dashboard/scripts/ssr-check.mjs`、`preview.mjs` | 支持 `OWSO_SUMMARY_FILE` 离线喂摘要（DSH 401 时也能跑 SSR / 截图自检） |
| `E:\Quant\scripts\ths_supplement_sync.py` | 新增 `sync-daily` 任务：只补新交易日（hot / limit-up-pool 的 `> 已有最大日期`；index 从已有最大日前一天起取、只写新日期）；`--budget`；逐 chunk 探活，上游不可达即停 |

改前备份：`E:\Quant\.tmp\owso_upgrade\backup\`（build.py / fetch.py / auto_update.py / template.html / index.js / client.js / dashboard.before.db / snapshot_20261221.json）。

## 3. 关键口径（避免数据打架）

- **as-of 分别标注**：最终状态为看板 20261221、THS 20261221（`short.lag=0`）、龙虎榜 20261221。升级中途 THS 上游
  不可达时曾显示 THS 20261218（`lag=1`，分节条写 `THS 12/18 · 滞后 1 日 · LHB 12/21`），每张 THS 卡右上角也有日期；
  上游恢复补数后 `lag` 归 0。
- **THS 涨停池含 ST**：12-18 THS 57 只；本地 Tushare `limit_d` 50 只（非 ST）。THS 多出的 7 只全部 `is_st=1`，
  `THS ∩ local = 50`，所以 UI 的「涨停」用 THS 口径时标 `ST 7`，本地「涨停梯队」仍是 50 只非 ST。
- **连板 / 晋级**：`p1` = 昨日首板今日继续涨停数 / 昨日首板数（12-18：9/42 = 21.4%）；
  `pl` = 昨日 ≥2 板今日续板数 / 昨日 ≥2 板数（2/8 = 25.0%）；`yz` = 昨日涨停股今日平均涨跌幅（+1.97%），
  `red` = 其中今日收涨比例（58%）。含 ST。逐日表用 `mfdc.pct_change`。
- **强势板块**：按 5 日涨幅降序（今日 / 5日 / 20日 / 涨停家数 / 龙头）；概念成交额 ≥50 亿、行业 ≥20 亿；
  涨停家数与龙头用 `ref.ths_member` 的成分匹配当日 THS 涨停池并剔 ST（龙头 = 连板 → 封单 最大）；
  「涨停家数 Top」剔除了 `深股通 / 沪股通 / 融资融券 / 标普道琼斯A股 / 富时罗素 / MSCI / 机构重仓` 等泛口径。
- **强势个股**：同花顺热榜 Top30；`▲/▼ = 上一榜日名次 - 今日名次`（正 = 上升），`新` = 上一榜日未进 Top30。
  今日涨跌 / 5 日 / 换手 / 主力净额用同一 THS 数据日的本地数据补齐。
- **龙虎榜去重**：`top_list` 同一只票会有多个上榜理由（如「日涨幅偏离7%」+「3日涨幅偏离20%」），取 `l_amount`
  最大的一条为主榜行（并按 `ts_code + reason` 去重）。机构净买 = 该主榜理由下 `exalter='机构专用'` 的
  `net_buy` 合计（先按 `ts_code, exalter, side, reason, buy, sell, net_buy` 去重）；活跃席位剔除
  `中小投资者 / 自然人 / 机构投资者`。12-21：原始 82 条 / 69 只，主榜净买 +24.68 亿，机构净买 −0.65 亿，
  净买 38 只，机构净买为正的 19 只。
- **THS 特色指数** 取的 5 条：883900 昨日涨停表现、883986 昨日非ST涨停表现、883958 昨日连板、883910 同花顺热股、883913 龙虎榜指数。

## 4. 数据补齐与实测

- `fetch.py` 实跑：47.6s；`lhb` 无缺口；顺带补回 `kpl` 20261221（125 行 = 涨停 92 / 炸板 33），
  `review7.emo` 最新一天 `yi=12, early=49, late=4`，`theme` 最后一天不再为 0（机器人概念今日 17 家）。
- 首次落库：`lhb` 1213 行（15 个交易日）、`lhb_inst` 11106 行（去重后）。最新日 20261221：lhb 82 行 / 69 只，
  lhb_inst 756 行。
- build.py：约 10s（short_block 1.4s），snapshot 仍 `date=20261221`，新增 `short` 字段后
  `snapshot_20261221.json` 630,059 字节（JSON 406,449 字符），`short` 38,113 字符；`/owso/api/summary` 压缩摘要 138,218 字节。
- `short_block` 最新日（THS 12-21）关键读数：
  - pool：92 只（ST 6），封单合计 64.83 亿，最大封单 332.91 亿，竞价封板 5，10:00 前 45，最高 4 板；THS 92 = 本地非ST 86 + ST 6；
  - ladder：maxb 4、p1 10.9（5/46）、pl 54.5（6/11）、yz +3.09、red 73.7；hist 5 天齐全（12-15..12-21）；连板核心 11 只：国光电器 4板；海能达/太极股份/粤宏远A/海洋王/三星新材 3板；峨眉山A/凯撒旅业/百傲化学/*ST春兴/*ST利源 2板；
  - concepts Top5：电子身份证 r5 +6.56%（8 涨停）、DRG/DIP +6.37%、智能音箱 +6.35%、减速器 +5.36%、云办公 +5.33%；涨停家数 Top：人工智能 39、华为概念 34、DeepSeek概念 33；
  - inds Top3：横向通用软件 +10.11%、医疗研发外包 +7.08%、其他医疗服务 +6.46%；
  - hot：30 条，其中涨停 10，新进 7，Top1 二六三；
  - special：昨日涨停表现 +3.09%、昨日连板 +6.36%、同花顺热股 +2.76%、龙虎榜指数 +2.30%；
  - lhb：见上。
- 同花顺 `sync-daily` 实跑：
  - 11:16（上游不可达）：25s、`errors=3`（hot/limit/index probe 各失败 1 次）、`_sync_runs` 记 partial，THS 表未被破坏；
  - 11:27（上游恢复）：hot 30 / limit-up-pool 92 / index 12-21 行，846 个指数有当日 bar；缺的 2 个是特色指数
    `883422.TI 北交所昨日涨停表现`、`883999.TI 昨日非ST三板以上表现`（源端 12-21 就没有返回，前者最近是 12-18，
    后者从 12-18 直接跳到 12-22，不是同步漏写）；1 条 `pct_chg` 为 NULL（源端成交额为 0 的老问题，原样保留）；
  - 该次进程因父进程被超时杀掉时 stdout 关闭，`_sync_runs` 留了一条 `error: OSError(22)`，但三类数据都已在
    11:27:20~42 写入；随后空跑一次 `sync-daily` 得到 `hot=0 limit=0 index=0 errors=0` 的正常记录。不影响数据完整性。
  - 早期数据（THS 12-18 时）读数：pool 57（ST 7）封单 28.45 亿、p1 21.4（9/42）、pl 25.0（2/8）、yz +1.97、
    concepts 减速器 3.57% / 海南自贸区 3.05%（9 涨停）、hot 涨停 9 新进 7 —— 留着做口径对照。

## 5. 自检

- `node --check`：`lib/client.js`、`lib/index.js`、提取出来的 `out/index.html` 主脚本均通过。
- `OWSO_SUMMARY_FILE=summary.json node scripts/ssr-check.mjs` → `render ok 743779 bytes` + `boundary ok`。
- `OWSO_SUMMARY_FILE=summary.json node scripts/preview.mjs` → `_preview.html` 720KB；Edge headless
  1600×14000 截图核对：短线增强段（情绪指数 / 涨停全览 / 连板 / 人气榜 / 概念 / 行业 / 龙虎榜）排版正常。
- 完整看板 `out/index.html` 直接 Edge headless 1600×16000 截图核对：原有图表全部正常，新段落在
  「风险水位 / 大小盘」之后、「口径脚注」之前，样式与面板一致。
- 注：DSH Web（9861）的 `/owso/api/summary` 未登录会 401，所以 SSR / 预览用离线摘要文件，不依赖登录态。

## 6. 怎么用

- 面板右上角「刷新数据」→ `owso_refresh`（默认 force=true）→ `auto_update.py --force`
  （补 K 线 → fetch.py（含龙虎榜）→ 同花顺 sync-daily（最多等 ~4 分钟）→ build.py）。
- 只想补同花顺：`E:\Quant\.venv\Scripts\python.exe E:\Quant\scripts\ths_supplement_sync.py sync-daily --workers 4 --budget 100`。
- 不想让 auto_update 跑 THS：`--no-ths` 或环境变量 `OWSO_SKIP_THS=1`。
- 关掉后看板照常出图，`short.pool` 等沿用库内最近 THS 数据，并提示「滞后 N 日」。

## 7. 已知边界

- 同花顺 Fuyao 上游在实施开始时不可达（`UPSTREAM_NETWORK_FAILURE`）：当时用 `20261218` 数据出图并在界面标
  「滞后 1 日」；11:27 上游恢复后已由 `sync-daily` 补到 `20261221` 并重建。**从未用旧 THS 数据冒充当日**。
- 超时边界：一次盘中手动 `--force` 触发过 `20261222` 的 Tushare 未就绪 → 新浪盘中快照写入 `kline_fill` 的
  分支。已清理 `20261222` 的 `kline_fill / basic_fill / limit_fill / idx / idx_ohlc`（共 16,735 行）并重建
  `20261221` 快照；同时把 `auto_update.py` 的 19:00 前目标日逻辑改成与 `force` 无关（force 也不再拿盘中
  快照当收盘）。这是升级中发现的既有隐患，一并修掉。
- THS 涨停池包含 ST；与本地非 ST 的 `limit_d` 家数差 = ST 数，属口径差异不是丢数据。
- `ref.db.ths_member` 是 2026-12-15 附近的快照，成分可能有滞后；新概念可能不全。
- 龙虎榜的「机构专用」= Tushare 的 `exalter=='机构专用'`；不把 `沪股通专用/深股通专用` 算作机构。
- 本次未改 `review7` 的取数逻辑（只通过 fetch.py 重拉 kpl 把最新日补齐）；`review7` 仍只在 DSH 面板展示。

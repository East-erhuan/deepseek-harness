# 更新日志 · dsh-owso-dashboard

## 0.3.1 — 2026-12-30 · 全链路 bug 修复

### 后端 / 数据口径

- **状态机广度轴 300.0%**：`build_payload()` 里 `b`（站上 MA20 比例）被后面 `for b, g in du.groupby("times")` 的连板数覆盖，`state.breadth` 写成 3，KPI 的「站上 MA20」也被误判成红色。改用 `br`，循环变量改名 `tb`。20261230 恢复 `state.breadth=0.203`，`owso_status` 显示 20.3%。
- **0AMV 等权指数增量断点**：`compute()` 只载入最近 150 个交易日，`eq_index` 每次从窗口起点 `×1000` 重算后只写新行，导致每个增量批次出现台阶（库中 20261123 起 24 处）。改为用库中上一交易日的 `eq_index` 做锚点缩放；存量断点已用 `eq_ret` 从 20261120 之后回填修复，20261230 收 1192.0，连续。
- **涨跌分布漏股票**：直方图 bins 只到 ±11%，漏掉 20cm 创业板/科创板、30cm 北交所和新股；同时把 3 只停牌/无数据股票的旧 `pct` 计入。改为 `ret_ok` + `±∞` 边界，20261230 合计 **5574**，与 上涨 1363 + 下跌 4130 + 平 81 一致（修复前 5546）。
- **连板跨停牌误续**：`limit_by_day()` 的 `streak` 原先只在 `lu==0` 时清零，缺行/停牌后再涨停会沿用旧板数。改为按 `gap==1` 的真实连续交易日，停牌后从 1 板起算。
- **历史复盘窗口为空**：`review_block(upto)` 先取全表最新 7 天再按 `upto` 过滤，`build.py --date` 历史日期会得到空。改为 SQL 先 `WHERE trade_date<=?` 再 `LIMIT`，并把 kpl 查询限制到窗口末尾；昨日涨停/晋级率比较改用 `mkt` 的真实上一交易日。
- **短线增强 `nan` 文本**：涨停池 / 连板项的 `industry`、`up_stat`、原因字段用 `str(x or "")` 时，`float('nan')` 会变成字符串 `"nan"`（20261230 有 16 处）。新增 `_s()` 清洗，快照中 `nan` 字符串归零。
- **THS 强势板块样本不足**：`_sector_block()` 只校验 ≥6 天却直接取 `dts[-21]`、`dts[-11]`，不足 21 天时越界异常被吞、整块返回 `{}`；改为按可用天数逐周期计算，不足的 r10/r20 返回 `null`。另外 `_ladder_block()` 的昨日基期改用真实上一交易日。
- **两融补数可能删掉完整旧值**：`pull_margin()` 先 `DELETE trade_date>=start` 再写回，接口只返回单交易所（被丢弃）时会删掉原本完整的那天；改为只 upsert 出全的日期。
- **龙虎榜机构明细失败不重试**：`pull_lhb()` 只按 `lhb` 判断缺口，`top_inst` 失败后该日不再补。改为 `lhb` / `lhb_inst` 各自判断缺口。
- **auto_update 空数据多等 2 分钟**：`fill_kline()` 第 3 次仍为空时也 `sleep(120)`；且复权因子为空也继续写未复权价。改为只在有下一次重试时 sleep，日线或复权因子任一缺失即跳过。
- **快照 / HTML 非原子写**：`render()` 直接覆盖文件，插件轮询可能读到半截 JSON；改为同目录临时文件 + `os.replace`。

### 插件 / UI

- **ETF 折线 / 图例不可见**：`client.js` 的调色板 `C` 缺少 `up2`，`EtfCard` 的 `stroke: C.up2` 与 `NtaumCard` / `EtfCard` 的图例背景都是 `undefined`。补 `up2: '#ff6b60'`（与完整看板一致）。
- **涨停梯队卡口径自相矛盾**：`LadderCard` 用非ST的 `limit_list_d` / 开盘啦明细（41 只 / 炸板 18 / 封板率 70%），标签却写「全部涨停」，与上方含 ST 的 KPI（49 / 20 / 29%）冲突。改为「非ST涨停」、写明数据源，并加 note 指明与上方 KPI 的 ST 差额。
- **`owso_status` 广度字段**：缺失/非数值时显示 `—`，不再可能得到 `NaN%`。
- **`owso_refresh` 说明与实现不一致**：工具描述说 `--force` 跳过 19:00 时间闸门，实际 19:00 前仍只按上一交易日（防止盘中当收盘）。修正工具说明与 `force` 参数说明。
- **`timeoutSec` > 320 无效**：参数允许到 900 秒，但工具级 `timeoutMs` 只有 320 秒。外层提升到 920 秒并给参数加 `minimum: 30 / maximum: 900`。

### 验证

- `py_compile`（build / short_term / fetch / auto_update）与 `node --check`（index / client）通过。
- 重建 20261230 快照：`state.breadth=0.203`；`站上 MA20` KPI `20.3% / cls=grn`；涨跌分布合计 5574；`short.pool.items` 中 `nan` 字符串 0；`limit.ladder` 仍为 1板36 / 2板10 / 3板3。
- eq_index 断点检测：修复前 24 处，修复后 0 处；用 20261229 快照做「删掉最后一天再增量」测试，算出的 20261230 `eq_index=1191.9948` 与真实库完全一致。
- 历史复盘：`review_block('20261201')` 返回 20261123–20261201 的 7 天；`review_block('20261130')` 返回 20261120–20261130 的 7 天。
- 样本不足模拟：只给 8 个 THS 指数交易日，`_sector_block()` 正常返回概念/行业（r3/r5 有值，r10/r20 为 null）。
- 自动更新模拟：空日线第 3 次不再 sleep（sleep 记录 `[120, 120]`、合计 240s，而不是 360s）；龙虎榜已有 `lhb` 但无 `lhb_inst` 时只重试 `top_inst`；两融只有单交易所数据时保留库中原完整行。
- 离线 SSR：`render ok 748650 bytes`、`boundary ok`；`_ssr.html` 中 `#ff6b60`、`非ST涨停`、口径 note 均存在。
- DSH 热重载后 `owso_status` 正常返回 20261230（`广度轴 站上 MA20 20.3%`）。

## 0.3.0 — 2026-12-30 · 国家队宽基 ETF 申购 / 放量信号

### 新增

- DSH 面板新增 **NtaumCard「国家队宽基 ETF 申购」**，位置在「国家队宽基 ETF 放量」之前（`c-main`）：
  - KPI：最新净申赎、5 日累计、20 日累计、规模、5 日申购强度、`sig` 信号标签。
  - 近 90 日**净申赎柱状图**（红柱净申购 / 绿柱净赎回，零轴上下对称），份额 T+1，只画到最新已披露份额日。
  - `sig` / `judge` / `pct5` / `vol5` / 基准等完整口径写在卡内 note。
- `payload.ntaum` 新增：`ld`（最新份额日）、`lf`（最新日净申赎）、`base20`（前 20 个有效交易日日均 |净申赎|）、
  `vol5`（5 日申购强度）、`pct5`（5 日净申赎在全部有效历史中的分位）、`sig`（信号标签）。
- `summary.ntaum`（`compact()`，截近 120 日）透传，`owso_status` 可读文本新增「国家队宽基 ETF 申购」一行。
- 完整看板（`template.html`）原「国家队宽基 ETF 规模与净申赎」标题改为「申购 · 规模与净申赎」，note 补申购放量读数与规则。
- 文档新增 `docs/ntaum-preview.png` 与 `market-dashboard/README.md` 的「国家队宽基 ETF 申购 · 放量信号」一节。

### 口径（自定义辅助判读，不是官方口径）

- 数据：`dashboard.db.etf_share.fd_share`（15 只国家队重仓宽基 ETF，2023 起，份额 T+1）× `etf.close`；
  `净申赎_t = Σ(份额_t − 份额_{t−1}) × 收盘价_t / 1e4`（亿元）——按份额变动折算的**估算**净申赎，不是官方申购金额。
- `f5` / `f20` = 最近 5 / 20 个**已披露**净申赎交易日之和；`ld` 是最新份额日。
  （修复：此前 `fl.tail(N).sum()` 在 T+1 未披露日会把缺失当 0，少算最近一天；例如 20261230 旧 f5=433.9 → 新 561.3 亿。）
- `vol5`（5 日申购强度）= `f5 ÷ (前 20 个有效交易日日均 |净申赎| × 5)`；分母取绝对值。
  `≥1.8×` → 「明显放量申购（疑似护盘）」，`≥1.2×` → 「申购偏强」。
- `pct5` = `f5` 在全部有效历史 5 日滚动和中的分位；`≥90%` → 「净申购历史高位（疑似护盘）」，`≥75%` → 「净申购偏强」。
  其余正值为「常规净申购（未放量）」，`f5≤0` 为「净赎回，无申购放量」。
- 与下方「国家队宽基 ETF 放量（成交额）」同向（成交额放量 + 净申购放量）时，护盘信号更强；两者是独立数据，不互相替代。

### 实测（2026-12-30 快照）

- `etf_share` 覆盖 15 只宽基，`20230103..20261229`；`ntaum` 近 300 日 299 个有效净申赎日（最新 `ld=20261229`，12-30 未披露）。
- 20261230：最新净申赎 **+13.1 亿**；5 日 **+561 亿**；20 日 **+1,795 亿**；规模 **13,154 亿**；
  `base20=119.8 亿`；`vol5=0.94×`；`pct5=92.7%`；`sig=净申购历史高位（疑似护盘）`；`judge=持续净申购（疑似托底）`。
- 同日「国家队宽基 ETF 放量」：`cur_r=0.81×`（缩量，无托底迹象）→ 两个信号当前并不同向（申购绝对额高位、成交额缩量）。
- 自检：`node --check` 通过；离线 SSR `render ok 748471 bytes` + `boundary ok`；Edge 1600×14000 截图核对
  `NtaumCard` 紧挨在 `EtfCard` 之前；`compact()` 仍为 lossless JSON（0 个 `-0`/NaN）。
- `owso_status` 实测新增行：`国家队宽基 ETF 申购（份额 T+1，截至 12/29）：最新 +13.1 亿 · 5日 +561 亿 · 20日 +1,795 亿 ... · 5日申购强度 0.94× · 5日净申赎历史分位 92.7%（净申购历史高位（疑似护盘）） · 规模 13,154 亿`。

## 0.2.1 — 2026-12-29 · 适配 DSH 0.4.0-rc.1 热修

### 修复

- **插件在 DSH 0.4 里不激活**：DSH 0.4.0-alpha.2 把 Timer 服务键从 `timer` 迁到 `std:timer`。`lib/index.js` 的 `inject`
  由 `['webServer','tools','timer']` 改为 `['webServer','tools','std:timer']`；旧的 `timer` 注入会让 `fiberPhase`
  一直是 `pending`，表现为面板消失 / `owso_status` 报 unknown tool（快照文件本身没丢）。
- **`owso_status` 报 `value is not lossless JSON`**：DSH 0.4 的 tool output 校验拒绝 `-0`（JSON 往返会变成 `0`）。
  Python `round(-0.001, 2)` 写出的 `-0.0` 在 `review7.ind[*].f` 与 `short.pool.items[*].net` 出现过；`compact()`
  输出前新增 `lossless()` 深度归一（`-0` → `0`，保留嵌套数组 / 对象）。
- `package.json`：`0.2.0` → `0.2.1`，新增 `engines.dsh: "^0.4.0-rc.1"`。
- 同一 Timer 迁移也修好了 `dsh-quant-db-refresh`（同样 `timer` → `std:timer`），否则它的面板与 `quant_db_*` 工具也 pending。

### 验证（DSH 0.4.0-rc.1）

- `plugin_manager` 显示 `include:owso-dashboard` `enabled:true · fiberPhase:active`，`owso_status` / `owso_refresh` 工具重新可用。
- `owso_status` 正常返回 `20261228` 快照（生成 2026-12-28 19:31，状态机「撤退」、仓位上限 0–2 成）：
  涨停 54 / 跌停 61；同花顺涨停池 53 只（ST 9）、最高 3 连板、1进2 25%、连板晋级 22.2%、昨停溢价 +1.78%；
  龙虎榜 69 只、净买 +12.6 亿、机构 -0.54 亿、买一 神州信息 +2.49 亿。
- 离线 SSR：`render ok 733600 bytes` + `boundary ok`（12-28 的 `/owso/api/summary` 摘要）。
- DSH 0.4 升级说明所涉其他面（webServer / tools / sidebar.panellist / main slot / `__ModuleLoader__`）无破坏性变更。

## 0.2.0 — 2026-12-22 · 短线增强（同花顺 × 本地）

### 新增

- **短线增强 · 同花顺 × 本地** 整段，DSH 面板与完整看板（`/owso/dashboard`）同源读 `payload.short`：
  - **涨停全览 · 同花顺涨停池**：连板 / 首封 / 封单 / 成交 / 换手 / 主力净额 / 涨停原因（含 ST 标记）。
  - **连板 · 梯队与晋级**：连板梯队全名单、连板核心（≥2 板）、1进2、连板晋级率、昨停溢价、红盘率、近 5 日晋级表。
  - **强势概念 / 强势行业**：同花顺概念、行业指数按 5 日涨幅排序；今日 / 5日 / 20日、涨停家数、龙头；另列涨停家数 Top 概念。
  - **强势个股 · 同花顺人气榜**：热榜 Top30 的名次变化 / 新进榜、今涨、5 日涨幅、换手、主力净额、连板数。
  - **THS 短线情绪指数**：昨日涨停表现、昨日非ST涨停表现、昨日连板、同花顺热股、龙虎榜指数。
  - **龙虎榜 · 当日**：净买 Top10 表、机构净买 / 机构净卖、净卖榜、活跃席位。
- `/owso/api/summary` 增加 `short` 字段（约 38KB）；`owso_status` 的可读文本新增「短线增强 · 同花顺」段。
- 完整看板 `template.html` 同步渲染短线增强段（原生 DOM 表格，无新前端依赖）。
- `lib/index.js` 增加 `export { compact }`，`scripts/ssr-check.mjs` / `scripts/preview.mjs` 支持 `OWSO_SUMMARY_FILE` 离线喂摘要，DSH 需要登录时也能自检。

### 数据 / 口径

- 数据来源：`E:\Quant\data\ths_extra.db`（`ths_limit_up_pool` / `ths_hot_rank_history` / `ths_index_daily` / `ths_index_catalog`）+ `ref.db.ths_member` 成分 + 本地 `dashboard.db`（`limit_d` / `mfdc` / 新表 `lhb`、`lhb_inst`）、`local_kline.db`、`daily_basic.db`。
- **as-of 分开标注**：看板日期、THS 日期、龙虎榜日期分别展示；THS 落后时写「滞后 N 日」（`short.lag`），不拿旧 THS 数据冒充当日。
- THS 涨停池含 ST（12-21 92 只 = 本地非ST 86 + ST 6），本地 `limit_d` 为非 ST 口径。
- 龙虎榜：同一股票多个上榜理由取 `l_amount` 最大的一条为主榜；机构净买按 `(股票, 上榜理由)` 匹配 `exalter='机构专用'` 的 `net_buy`；活跃席位剔除 自然人 / 中小投资者 / 机构投资者。
- 强势板块涨停家数 / 龙头按 `ref.ths_member` 成分匹配当日 THS 涨停池（剔 ST；龙头按 连板 → 封单 最大）；「涨停家数 Top」剔除深股通 / 融资融券 / 标普道琼斯等泛口径。

### 配套后端（本仓库 `backend/` 有源码副本）

- `market-dashboard/short_term.py`（新）：只读合并 THS 与本地库，生成 `short` payload。
- `market-dashboard/build.py`：payload 加 `short`，脚注补来源。
- `market-dashboard/fetch.py`：新增 `lhb` / `lhb_inst` 表与 `pull_lhb()`，滚动补近 12 个交易日龙虎榜。
- `market-dashboard/auto_update.py`：`fetch.py` 后调用 `ths_supplement_sync.py sync-daily`（预算 100s、子进程上限 180s；失败不影响 build）；`--force` 忽略「已是最新」短路，但 19:00 前仍按上一交易日处理（不把盘中快照当收盘）。
- `market-dashboard/template.html`：完整看板加短线增强段。
- `quant-scripts/ths_supplement_sync.py`：新增 `sync-daily`，只补新交易日的涨停池 / 人气榜 / 指数；单 chunk 探活，上游不可达即跳过。

### 实测（2026-12-22）

- 看板 `20261221`：THS 涨停池 92（ST 6）、封单 64.83 亿、最高 4 板（国光电器）；1进2 10.9%（5/46）、连板晋级 54.5%（6/11）、昨停溢价 +3.09%。
- 强势概念 Top：电子身份证 +6.56%（8 涨停）、DRG/DIP +6.37%、智能音箱 +6.35%；涨停家数 Top：人工智能 39。
- 人气榜 Top3：二六三、电科网安、九阳股份；热榜涨停 10、新进 7。
- 龙虎榜 12-21：69 只上榜、主榜净买 +24.68 亿、机构净买 -0.65 亿、净买家数 38；买一 中国长城 +5.33 亿。
- 增量 build 约 10s；`owso_refresh --force` 端到端 60.7s 成功；真 React SSR `render ok 743779 bytes` + `boundary ok`。
- 同花顺 `sync-daily`：上游一开始 `UPSTREAM_NETWORK_FAILURE`（标滞后 1 日），11:27 恢复后补到 12-21（hot 30 / 涨停池 92 / 指数 846 条）；缺的 2 个特色指数为源端当日无数据。

### 兼容性

- 旧快照没有 `short` 字段时，新增卡片全部返回 null，不报错；`owso_status` 只显示原有段落。
- 只更新插件而不更新后端时，面板仍能显示旧内容；要看到短线增强需把 `backend/` 中对应文件放回 `market-dashboard` 与 `E:\Quant\scripts` 并重新 build。

完整口径、边界与实测见 [docs/UPGRADE-0.2.0.md](./docs/UPGRADE-0.2.0.md)。
预览图见 [docs/short-term-preview.png](./docs/short-term-preview.png)。

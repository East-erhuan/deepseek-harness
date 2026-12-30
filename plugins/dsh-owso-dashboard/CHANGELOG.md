# 更新日志 · dsh-owso-dashboard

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

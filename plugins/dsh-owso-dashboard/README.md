# owso 看板插件（dsh-owso-dashboard）

把 `market-dashboard` 的 owso 市场看板搬进 DSH：侧栏多一个「owso 看板」入口，中间面板按**宏观 → 大盘 → 板块 → 短线增强 → 个股**排布（宏观：估值与性价比 / 风险水位 / 两融余额 / 国家队宽基 ETF 申购（净申赎 + 申购放量信号）/ 国家队宽基 ETF 放量；大盘：状态机仓位、0AMV 活筹、指数与 0AMV 图、市场广度 / 涨跌分布 / 情绪温度 / 风格四象限 / 大小盘；板块：申万强弱、轮动与资金流、题材热榜、每日热点、情绪周期、涨停梯队（按板块 × 连板归类、最强板块置顶）；**短线增强（2026-12-22 新增）**：THS 短线情绪指数、同花顺涨停全览（封单 / 首封 / 原因）、连板梯队与晋级率、强势概念 / 行业（多周期涨幅 + 涨停家数 + 龙头）、同花顺人气榜（强势个股）、龙虎榜（净买榜 / 机构净买 / 活跃席位）；个股：涨停分布与主力资金），右上角可以一键刷新数据、一键打开完整看板。

面板读数直接读 `market-dashboard\out\snapshot_<日期>.json`，那是 `build.py` 每次重算同时写给完整看板的数据，所以两边永远一致，不需要在插件里重算任何指标。
短线增强（`payload.short`）由 `market-dashboard\short_term.py` 生成：本地库（`dashboard.db` 的 `limit_d` / `mfdc` / 新表 `lhb`、`lhb_inst`，`local_kline.db`、`daily_basic.db`）与同花顺增补库（`E:\Quant\data\ths_extra.db` 的涨停池 / 人气榜 / 概念行业指数，`ref.db` 的 `ths_member` 成分）合并。同花顺数据日可能落后于本地日线，卡片标题和分节条会标 THS 日期与「滞后 N 日」。

> 兼容性：0.2.1 起要求 DSH `^0.4.0-rc.1`（0.4.0-alpha.2 起 Timer 服务键迁到 `std:timer`）。

## 安装

已经用 `plugin_manager` 装进 desktop profile 的话，重启 DSH 或刷新页面就能在侧栏看到「owso 看板」。从零装一次：

```text
plugin_manager action=install_bundle target=E:\Deepseek Harness Doc\05-选股策略\owso-dashboard
```

## 依赖

- 同级目录 `..\market-dashboard\` 这只看板工程（`auto_update.py` / `build.py` / `out\`）。
- 同花顺增补库 `E:\Quant\data\ths_extra.db`（`E:\Quant\scripts\ths_supplement_sync.py` 维护；`auto_update.py` 会调 `sync-daily` 增量补新交易日，上游不可达时跳过）。
- 一个装了 tushare 的 Python：默认自动找 `..\..\02-量化环境\.venv\Scripts\python.exe`（计划任务用的那个），找不到才退回 PATH 上的 `python`。Tushare token 在 `C:\Users\24128\.dsh\secrets\tushare.token`，取不到时 `web_fallback.py` 会走新浪 / 东财。
- Node ≥ 22.19（DSH 自带）。

## 自动更新

- 主力：Windows 计划任务 `owso-dashboard-daily`，周一至周五 19:30，带 StartWhenAvailable（休眠也会补跑）。
- 兜底：插件内置定时，周一至周五 19:40（DSH 开着才跑）；计划任务已经跑过时它只空转 1 秒。错开 10 分钟是为了不让两个进程同时写 `out/`。

想反过来说明插件主跑，把 `config.time` 改成 `19:30`、计划任务挪到 19:45；不想让插件自排程，把 `config.schedule` 设成 `false`。

## 相关文件

```
owso-dashboard/
  package.json          # dsh.bundle.patch + dsh.client
  cordis.patch.yml      # 插入 owso-dashboard 这一行
  lib/index.js          # Host：/owso 路由、owso_status / owso_refresh 工具、19:40 定时
  lib/client.js         # Client：sidebar.panellist 图标 + main 面板（React 原生）
  locale/{zh,en}.json   # 插件列表里的标题与描述
  icon.svg
  docs/DETAIL.md        # 面板字段、数据来源、配置项、排错
```

完整看板（`/owso/dashboard`）的 `template.html` 也同步渲染了这段「短线增强」（`review7` 仍只在 DSH 面板）；
两者读同一份 snapshot。2026-12-22 起 `/owso/api/summary` 的 `short` 字段、`owso_status` 可读版都带上了
涨停池 / 连板晋级 / 强势概念 / 人气榜 / 龙虎榜。`lib/index.js` 额外 `export { compact }` 供离线 SSR 自检用
（`OWSO_SUMMARY_FILE` 喂摘要给 `scripts/ssr-check.mjs`、`scripts/preview.mjs`）。

改完 `lib/` 下的文件，`set_plugin` 关一次再开一次（entry id `include:owso-dashboard`）即可热重载；刷新页面看 Client 半边。

## 0.3.1 bug 修复（2026-12-30）

- **状态机广度**：`owso_status` 的「广度轴 站上 MA20」不再被连板循环变量覆盖（原显示 300.0%，现 20.3%）。
- **0AMV 等权指数**：增量更新后右轴指数不再从 1000 重算；以库中上一交易日为锚点，修复 20261123 起 24 处断点。
- **涨跌分布**：直方图覆盖 ±∞，不再漏掉 20cm/30cm/新股；只用 `ret_ok` 股票，20261230 合计 5574 与涨跌家数一致。
- **短线增强**：清洗 `nan` 文本；样本不足时强势板块不再整块丢失；龙虎榜机构明细失败可重试。
- **数据补数**：两融拉取不再整段删除旧值；auto_update 空数据时不再多睡 120 秒；快照/HTML 改为原子写。
- **DSH 面板**：补 `C.up2`（ETF 折线与图例不再不可见）；涨停梯队明确为「非ST」口径并标注与 KPI 的 ST 差额；`owso_refresh` 说明、超时与实现对齐。

完整清单 / 实测见 [CHANGELOG.md](./CHANGELOG.md) 的 0.3.1 段。

## 0.3.0 更新（2026-12-30）

- 新增 **国家队宽基 ETF 申购** 卡（`NtaumCard`，`c-main`），放在「国家队宽基 ETF 放量」之前。
  - 数据：`dashboard.db.etf_share`（15 只宽基份额，T+1，最新 20261229）+ `etf.close`；`net = Σ(份额变动 × 收盘价)/1e4` 亿。
  - 指标：最新净申赎、5日 / 20日累计、规模、近 90 日净申赎柱状图、5 日申购强度、5 日净申赎历史分位、`sig` 信号标签。
  - 放量规则（自定义）：`5日申购强度 = f5 ÷ (前20个有效交易日日均 |净申赎| × 5)`；≥1.8× 明显放量申购（疑似护盘），≥1.2× 偏强；
    另看 `pct5`（5日净申赎历史分位）≥90% 历史高位、≥75% 偏强。与成交额放量同向时信号更强。
  - 修复口径：`f5/f20` 改用最近 5/20 个**已披露**净申赎交易日（份额 T+1；此前 `tail(N).sum()` 会把未披露日当 0 少算）。
  - `payload.ntaum` 新增 `ld`（最新份额日）、`lf`、`base20`、`vol5`、`pct5`、`sig`；`summary.ntaum`（compact，近 120 日）在 `EtfCard` 之前渲染；`owso_status` 增加一行读数。
  - 20261230 实测：最新 +13.1 亿；5日 +561 亿；20日 +1,795 亿；规模 13,154 亿；5日强度 0.94×；历史分位 92.7%
    → `sig=净申购历史高位（疑似护盘）`；20日 `judge=持续净申购（疑似托底）`。
  - 详见 [CHANGELOG.md](./CHANGELOG.md) 0.3.0 段与 `docs/ntaum-preview.png`。

## 0.2.1 兼容修复（2026-12-29）

- 适配 **DSH 0.4.0-rc.1**：Timer 服务键 `timer` → `std:timer`（旧注入会让插件一直 `pending`，面板 / `owso_status` 不可用）。
- 修复 DSH 0.4 的 `value is not lossless JSON`：`compact()` 输出前把 Python `round` 产生的 `-0.0` 归一为 `0`。
- `package.json` 升 0.2.1 并声明 `engines.dsh: "^0.4.0-rc.1"`。同因停用的 `dsh-quant-db-refresh` 已一并修好。
- 详见 [CHANGELOG.md](./CHANGELOG.md) 的 0.2.1 段。

## 0.2.0 更新（2026-12-22）

- [CHANGELOG.md](./CHANGELOG.md) — 本次更新说明（新增模块 / 口径 / 实测 / 兼容性）
- [docs/UPGRADE-0.2.0.md](./docs/UPGRADE-0.2.0.md) — 完整升级记录与数据核对
- [docs/short-term-preview.png](./docs/short-term-preview.png) — 短线增强段预览
- [backend/](./backend/README.md) — 配套 `market-dashboard`（`short_term.py` / `build.py` / `fetch.py` / `auto_update.py` / `template.html`）与 `ths_supplement_sync.py` 源码副本；数据、数据库与密钥不在仓库里

从 GitHub 仓库安装时：`git clone https://github.com/East-erhuan/deepseek-harness.git`，把 `plugins/dsh-owso-dashboard` 装进 DSH profile，再把 `backend/market-dashboard/` 合并回看板工程（或直接用插件 config 的 `dir` 指向已有 `market-dashboard`），`backend/quant-scripts/ths_supplement_sync.py` 放到 `E:\Quant\scripts\`。

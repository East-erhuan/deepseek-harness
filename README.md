# DeepSeek Harness · 插件与技能合集

个人在 **DeepSeek Harness（DSH）** 上自建与调优的插件、技能工作台：**7 个插件 + 55 个技能**，覆盖 A 股选股与量化、保险信息披露、内容创作与研究工具。

> 仓库话题：[`dsh-plugin`](https://github.com/topics/dsh-plugin) · `deepseek-harness` · `dsh`
> 在 GitHub 搜索 `dsh-plugin` 话题可以发现更多 DSH 插件。

## 目录结构

```
.
├── plugins/                 # DSH 插件（每个目录都是一个可安装的 bundle）
│   ├── dsh-tdx-screen/
│   ├── dsh-wyckoff-count/
│   ├── dsh-owso-dashboard/
│   ├── dsh-quant-db-refresh/
│   ├── dsh-douyin-dashboard/
│   ├── dsh-douyin-panel/
│   └── dsh-voicestudio/
├── skills/                  # 55 个 DSH 技能（SKILL.md 入口）
│   └── README.md            # 分类目录
├── THIRD-PARTY.md           # 第三方技能清单（未收录）
├── LICENSE
└── README.md
```

## 插件

| 插件 | 版本 | 做什么 | 运行依赖 |
|---|---|---|---|
| [dsh-tdx-screen](./plugins/dsh-tdx-screen/) | 1.0.0 | 通达信选股策略整合：B1 四种口径、B2 强势回调、砖型图红柱，读本地 SQLite 全市场扫描，附 Web 面板与 CSV 导出 | 本地通达信行情库（SQLite） |
| [dsh-wyckoff-count](./plugins/dsh-wyckoff-count/) | 0.3.0 | 威科夫点数图计数法：自动选格、水平/垂直计数目标价、量价背离、周线共振，可导出 SVG | Tushare token（`WYCKOFF_TUSHARE_TOKEN`） |
| [dsh-owso-dashboard](./plugins/dsh-owso-dashboard/) | 0.3.1 | owso 市场看板的 DSH 原生面板：状态机仓位上限、0AMV 活筹、市场广度、涨停梯队、风险水位；新增**同花顺 × 本地短线增强**（涨停池 / 连板晋级 / 强势板块 / 人气榜 / 龙虎榜） | owso daily 快照（`payload.short` / `ntaum`）+ 本地库 / 同花顺增补库 |
| [dsh-quant-db-refresh](./plugins/dsh-quant-db-refresh/) | 0.1.0 | 量化数据库日更面板：三个行情库自动更新、覆盖热力图、完整性核查、可编辑定时任务 | 本地行情库 + Tushare |
| [dsh-douyin-dashboard](./plugins/dsh-douyin-dashboard/) | 0.1.0 | 抖音内容复盘看板：作品、互动、粉丝、内容线与投资线，每日自动刷新 | 抖音数据目录 |
| [dsh-voicestudio](./plugins/dsh-voicestudio/) | 1.0.0 | 用 MCP 接入本机 VoiceStudio：语音合成、声音克隆与设计、音频转录、视频配音 | 本机 VoiceStudio（`127.0.0.1:3900`） |
| [dsh-douyin-panel](./plugins/dsh-douyin-panel/) | 0.1.0 | 早期抖音面板版本，保留作存档（后继为 `dsh-douyin-dashboard`） | — |

每个插件都是标准的 DSH bundle：`package.json` + `cordis.patch.yml` + `lib/`，安装后由 DSH 的插件加载器挂载，面板类插件会出现在右侧栏。

### 最近更新

- **2026-12-30 · `dsh-owso-dashboard` 0.3.1 全链路修复** —— 修掉状态机广度轴 300.0%、0AMV 等权指数增量断点、涨跌分布漏 ±11% 外股票、短线增强 `nan` 文本、历史复盘窗口为空；DSH 侧补 `C.up2`、明确非ST涨停口径、修正刷新说明与超时。详见 [CHANGELOG](./plugins/dsh-owso-dashboard/CHANGELOG.md)。

- **2026-12-30 · `dsh-owso-dashboard` 0.3.0** —— 新增「国家队宽基 ETF 申购」模块（排在宽基放量之前）：份额变动 × 收盘价 → 净申赎，5 日申购强度 / 历史分位 → 放量信号；修复 T+1 未披露日把缺失当 0 的口径。详见 [CHANGELOG](./plugins/dsh-owso-dashboard/CHANGELOG.md)。

- **2026-12-29 · `dsh-owso-dashboard` 0.2.1 兼容修复** —— 适配 DSH 0.4.0-rc.1：Timer 服务键 `timer` → `std:timer`（修复插件 pending / 面板无数据 / `owso_status` unknown tool）；修复 `value is not lossless JSON`（`-0.0` 归一）；`dsh-quant-db-refresh` 同因问题一并修好。详见 [CHANGELOG](./plugins/dsh-owso-dashboard/CHANGELOG.md)。

- **2026-12-22 · `dsh-owso-dashboard` 0.2.0** —— 新增「短线增强 · 同花顺 × 本地」：同花顺涨停池（封单 / 首封 / 原因）、连板梯队与晋级率、强势概念 / 行业、人气榜、龙虎榜；配套 `market-dashboard` 与 THS 增量同步源码放在插件 [`backend/`](./plugins/dsh-owso-dashboard/backend/README.md)，详细见 [CHANGELOG](./plugins/dsh-owso-dashboard/CHANGELOG.md) 与 [预览图](./plugins/dsh-owso-dashboard/docs/short-term-preview.png)。

## 安装

### 插件

推荐用 DSH 桌面端的插件面板安装：**插件 → 安装 → 选择本地目录**，指向 `plugins/<插件名>`。

命令行安装（`dsh plugin` 会把参数转发给 profile 目录的 pnpm）：

```bash
git clone https://github.com/East-erhuan/deepseek-harness.git
cd deepseek-harness

dsh plugin --profile desktop add ./plugins/dsh-tdx-screen
```

安装后在插件面板里确认已启用；带右侧栏的插件（owso / 抖音 / 量化库 / 选股）会出现在面板列表中。

### 技能

把需要的技能目录复制到 DSH 的 skills 目录：

```powershell
# Windows
Copy-Item .\skills\ashare-fundamental-screening "$env:USERPROFILE\.dsh\skills\" -Recurse -Force
```

```bash
# macOS / Linux
cp -r ./skills/ashare-fundamental-screening ~/.dsh/skills/
```

完整分类见 [skills/README.md](./skills/README.md)。

## 环境变量与密钥

仓库里**不包含任何 API key / token**。需要凭据的插件通过环境变量读取：

| 变量 | 用于 | 说明 |
|---|---|---|
| `WYCKOFF_TUSHARE_TOKEN` | `dsh-wyckoff-count` | Tushare Pro token；未设置时插件会给出明确报错 |

## 说明

- 插件按「现状」提供，主要面向个人工作流，接口与数据路径按本地环境设计，移植时请先读各插件 README。
- 仓库只收录本人原创或主导编写的技能与插件；第三方技能未随仓库分发，仅在本文件列出出处，便于追溯。
- 本仓库采用 MIT 许可。

## License

[MIT](./LICENSE) © 2026 East-erhuan

# 技能目录 · Skills

本目录收录 55 个 DeepSeek Harness 技能，每个子目录都是一个可直接使用的 skill。

## 安装

把需要的技能目录复制到 DSH 的 skills 目录即可：

```powershell
# Windows（默认位置）
Copy-Item .\skills\ashare-fundamental-screening "$env:USERPROFILE\.dsh\skills\" -Recurse -Force
```

```bash
# macOS / Linux
cp -r ./skills/ashare-fundamental-screening ~/.dsh/skills/
```

DSH 会在下次启动时加载技能；技能以 `SKILL.md` 为入口，触发词写在 frontmatter 的 `description` 里。

## 目录

### A股与量化（32）

| 技能 | 用途 |
|---|---|
| [ai-supply-chain-bottleneck-hunter](./ai-supply-chain-bottleneck-hunter/) | Use when the user wants a repeatable AI/photonics/semiconductor … |
| [ashare-fundamental-screening](./ashare-fundamental-screening/) | A股基本面选股：全市场 5000+ 只按「质量×成长×估值×安全垫」四维打分排名，内置质量成长、深度价值、GARP、红利四套预设… |
| [ashare-industry-chain-mapping](./ashare-industry-chain-mapping/) | Map A-share industry chains (semiconductor, computing power, new… |
| [b1-loose-screening](./b1-loose-screening/) | 宽松版B1量价选股策略：放量≥2x（原3x），位阶≤80%（原65%），波段涨幅≤150%（原100%）。适用于单边上涨市。 |
| [b1-screening-workflow](./b1-screening-workflow/) | B1 stock screening end-to-end workflow: get stock list → pre-fil… |
| [b2-pullback-screening](./b2-pullback-screening/) | B2 强势回调选股策略：在上升趋势股票中筛选缩量回调至均线支撑的标的，适用于强势牛市。参数：趋势确认(MA20>MA60)、回调… |
| [b2-strong-pullback-screening](./b2-strong-pullback-screening/) | B2 强势回调选股策略：在牛市中寻找上升趋势股的回调买点。趋势确认→回调识别→支撑企稳→综合评分。与 B1（底部反转）互补。 |
| [bottleneck-atlas](./bottleneck-atlas/) | 瓶颈图谱·Serenity投资框架 — 贝叶斯哲学+十步研究法+瓶颈三问+需求信号法+毛利率验证。从物理约束到投资标的的全链条分… |
| [bottleneck-investing](./bottleneck-investing/) | Serenity-style bottleneck investment research — start from physi… |
| [data-driven-claim-verification](./data-driven-claim-verification/) | 用公开数据验证投资论断/卖方报告中的观点。将报告拆解为可验证的断言，逐条用Tushare数据对照，区分已验证/部分验证/无法验证… |
| [eastmoney-stock-data](./eastmoney-stock-data/) | 通过东方财富API获取A股实时行情、日K线历史数据、概念板块成分股、公司基本信息、公告批量下载。 |
| [etf-rotation](./etf-rotation/) | A股ETF轮动策略开发——FLRT金流轮动(资金流向)、动量轮动、风格轮动。ETF池筛选、回测框架、参数优化、模拟交易。 |
| [investment-data-verification](./investment-data-verification/) | 投资分析数据验证方法论：多源交叉验证、Web搜索降级策略、估值分析框架、常见分析误区。当需要验证卖方研报观点、独立验证产业趋势、… |
| [kronos-financial-model](./kronos-financial-model/) | Kronos金融K线基础模型 — GPU环境配置、模型选择(small/mini/base)、A股预测、批量对比、适用性评估。 |
| [kronos-kline-model](./kronos-kline-model/) | Set up and use Kronos (K-line foundation model) for A-share pric… |
| [kronos-model](./kronos-model/) | Use Kronos financial K-line foundation model (mini/small/base) f… |
| [kronos-prediction](./kronos-prediction/) | Set up and use Kronos financial K-line prediction models (mini/s… |
| [market-briefing](./market-briefing/) | Generate daily market briefings in Chinese — A-share and US mark… |
| [multi-sector-bottleneck-ranking](./multi-sector-bottleneck-ranking/) | Multi-sector AI/semiconductor supply-chain analysis — identify b… |
| [national-team-etf-monitor](./national-team-etf-monitor/) | 通过宽基ETF份额变化监测国家队（中央汇金）入场迹象。用于每日盘后自动监控或手动查询。 |
| [quant-backtest-workflow](./quant-backtest-workflow/) | End-to-end quantitative strategy backtesting: signal constructio… |
| [quant-model-development](./quant-model-development/) | 在 QA191 量化底座上新增 ML/DL 模型或组合优化方法——从探索到编码到对比评估的完整工作流。 |
| [quant-strategy-optimization](./quant-strategy-optimization/) | 量化策略优化的强制验证协议：四道 Gate（数据体检 → 负对照 → 截止点审查 → 滚动验证+purge/embargo+多种… |
| [quant-tool-discovery](./quant-tool-discovery/) | 在 GitHub 上发现、评估、筛选量化工具/库/框架，判断是否能填补现有底座缺口。用于搜索外部项目来完善量化交易体系。 |
| [research-report-analysis](./research-report-analysis/) | 券商研报深度分析：多主题拆解、瓶颈投资框架、产业链映射、伪受益过滤、A股标的推荐。当用户要求分析券商研报、挖掘投资机会、梳理受益… |
| [stock-individual-analysis](./stock-individual-analysis/) | Individual stock deep-dive for thematic investing — verify conce… |
| [stock-screening-b1](./stock-screening-b1/) | Use when the user asks to screen A-stock stocks with the B1 volu… |
| [strategy-evaluation](./strategy-evaluation/) | 评估/对比量化策略时用: 25+指标完整指标卡, 含体制分段与周期口径。 |
| [tdx-quant-platform](./tdx-quant-platform/) | TDX/TdxQuant 通达信量化平台 API 参考与使用指南。当用户需要编写通达信量化策略、调用 TdxQuant API、… |
| [wyckoff-screen](./wyckoff-screen/) | 全市场威科夫阶段选股。读本地SQLite数据库(前复权价)，排除ST/退市/北交所/市值<10亿/股价<2元，按威科夫四阶段分类… |
| [wyckoff-stage-classifier](./wyckoff-stage-classifier/) | 给一批A股股票代码按威科夫阶段（吸筹/拉升/派发/下跌及子阶段）自动分类标注。输入代码列表，输出每只票的阶段标签、关键事件证据、… |
| [wyckoff-vpa](./wyckoff-vpa/) | Use when analyzing Chinese A-shares by stock name or code, judgi… |

### 保险与披露（8）

| 技能 | 用途 |
|---|---|
| [chinese-corporate-disclosure](./chinese-corporate-disclosure/) | Systematically retrieve public regulatory disclosure documents (… |
| [corporate-website-disclosure-crawling](./corporate-website-disclosure-crawling/) | 批量爬取中国公司官网"公开信息披露/年度信息"栏目的披露文件PDF（保险、上市公司、金融机构）。覆盖传统HTML、Vue/Rea… |
| [feasibility-report](./feasibility-report/) | Write structured feasibility reports for product/project proposa… |
| [insurance-disclosure-company-patterns](./insurance-disclosure-company-patterns/) | 已知保险公司官网披露路径速查表 — 2025年度信息披露报告PDF抓取时各公司的URL模式、域名陷阱和可用性状态。与 insur… |
| [insurance-disclosure-crawler](./insurance-disclosure-crawler/) | 批量抓取中国保险公司官网"公开信息披露-年度信息"栏目的年度信息披露报告PDF。覆盖大型财险公司（人保/平安/国寿/太保等）和中… |
| [insurance-disclosure-download](./insurance-disclosure-download/) | Download annual disclosure reports (年度信息披露报告) from Chinese prope… |
| [insurance-sales-analytics](./insurance-sales-analytics/) | Analyze insurance sales team performance data from Excel files —… |
| [social-insurance-calculation](./social-insurance-calculation/) | Calculate 五险一金 (social insurance + housing fund) contributions f… |

### 内容创作（6）

| 技能 | 用途 |
|---|---|
| [product-launch-briefing](./product-launch-briefing/) | Create internal product launch documents, speeches, and PPT outl… |
| [social-media-investment-writing](./social-media-investment-writing/) | 公众号投资类爆款写作：九条法则覆盖从内容到传播的全链条。跨域焊接、降维翻译、三层递进、自嘲幽默、政策套利、信息密度曲线、标题决定… |
| [vault-assisted-writing](./vault-assisted-writing/) | 写作前自动搜索Obsidian知识库，将已有分析结论注入文章上下文。适用于投资分析、产业链研究、哲学类公众号文章。触发：用户要求… |
| [wechat-article-extraction](./wechat-article-extraction/) | Extract and archive content from WeChat Official Account (微信公众号)… |
| [wechat-batch-fetch](./wechat-batch-fetch/) | Batch download articles from WeChat Official Accounts for learni… |
| [wechat-document-delivery](./wechat-document-delivery/) | Send documents and reports to the user on WeChat. Covers file fo… |

### 研究与日常（2）

| 技能 | 用途 |
|---|---|
| [competitive-market-research](./competitive-market-research/) | Structured competitive market research for product development —… |
| [report-logic-audit](./report-logic-audit/) | 审查方案/可研报告的前后逻辑矛盾（尤其方案中途转向导致的残留），系统梳理问题并产出修正版+精简版。触发：报告前后数据矛盾、成本/… |

### 工具与环境（7）

| 技能 | 用途 |
|---|---|
| [china-dev-network](./china-dev-network/) | GitHub/PyPI 在国内网络环境下的镜像和加速方案。触发：git clone 超时、pip install 慢、GitHu… |
| [gateway-troubleshooting](./gateway-troubleshooting/) | Diagnose and fix Hermes Gateway issues, especially WeChat (weixi… |
| [hermes-auxiliary-vision-config](./hermes-auxiliary-vision-config/) | Use when configuring Hermes vision models (Kimi/moonshot). |
| [hermes-cron-administration](./hermes-cron-administration/) | Use when changing Hermes cron job models or schedules. |
| [sherlock](./sherlock/) | 用 Sherlock（sherlock-project 0.16.2）按用户名在 481 个社交/技术站点批量排查该账号是否注册… |
| [voicestudio](./voicestudio/) | 用本机 VoiceStudio（127.0.0.1:3900）做本地语音合成、声音克隆与声音设计、音频转录、视频配音。用户说"把… |
| [yuanbao](./yuanbao/) | Yuanbao (元宝) groups: @mention users, query info/members. |

## 说明

本目录只收录本人原创或主导编写的技能；第三方技能（AIHOT、卡兹克系列、Ben Barclay 等）未随仓库分发，如需使用请从上游获取。

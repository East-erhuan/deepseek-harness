# 技能目录 · Skills

本目录收录 72 个 DeepSeek Harness 技能，每个子目录都是一个可直接使用的 skill。

## 安装

把需要的技能目录复制到 DSH 的 skills 目录即可：

```powershell
# Windows（默认位置）
Copy-Item .\skills\ashare-technical-timing "$env:USERPROFILE\.dsh\skills\" -Recurse -Force
```

```bash
# macOS / Linux
cp -r ./skills/ashare-technical-timing ~/.dsh/skills/
```

DSH 会在下次启动时加载技能；技能以 `SKILL.md` 为入口，触发词写在 frontmatter 的 `description` 里。

## 目录

### A股与量化（36）

| 技能 | 用途 |
|---|---|
| [ai-supply-chain-bottleneck-hunter](./ai-supply-chain-bottleneck-hunter/) | Use when the user wants a repeatable AI/photonics/semiconductor … |
| [ashare-fraud-minesweeper](./ashare-fraud-minesweeper/) | A股财报排雷与财务造假识别：按唐朝《手把手教你读财报》方法做近 30 条规则、7 层检查，输入股票代码或公司名称，自动拉取 Tu… |
| [ashare-fundamental-screening](./ashare-fundamental-screening/) | A股基本面选股：全市场 5000+ 只按「质量×成长×估值×安全垫」四维打分排名，内置质量成长、深度价值、GARP、红利四套预设… |
| [ashare-industry-chain-mapping](./ashare-industry-chain-mapping/) | Map A-share industry chains (semiconductor, computing power, new… |
| [ashare-technical-timing](./ashare-technical-timing/) | A股技术指标分析与择时：日线+周线多周期共振，覆盖均线/MACD/KDJ/RSI/BOLL/ATR/OBV/量比/K线形态/支撑… |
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
| [quant-data-integrity-check](./quant-data-integrity-check/) | 量化数据库完整性诊断工作流。用于检查本地 SQLite 行情数据库是否完整，识别同步中断、数据缺口、配置变更等异常。触发：用户担… |
| [quant-model-development](./quant-model-development/) | 在 QA191 量化底座上新增 ML/DL 模型或组合优化方法——从探索到编码到对比评估的完整工作流。 |
| [quant-strategy-optimization](./quant-strategy-optimization/) | 量化策略优化的强制验证协议：四道 Gate（数据体检 → 负对照 → 截止点审查 → 滚动验证+purge/embargo+多种… |
| [quant-tool-discovery](./quant-tool-discovery/) | 在 GitHub 上发现、评估、筛选量化工具/库/框架，判断是否能填补现有底座缺口。用于搜索外部项目来完善量化交易体系。 |
| [research-report-analysis](./research-report-analysis/) | 券商研报深度分析：多主题拆解、瓶颈投资框架、产业链映射、伪受益过滤、A股标的推荐。当用户要求分析券商研报、挖掘投资机会、梳理受益… |
| [stock-individual-analysis](./stock-individual-analysis/) | Individual stock deep-dive for thematic investing — verify conce… |
| [stock-screening-b1](./stock-screening-b1/) | Use when the user asks to screen A-stock stocks with the B1 volu… |
| [strategy-evaluation](./strategy-evaluation/) | 评估/对比量化策略时用: 25+指标完整指标卡, 含体制分段与周期口径。 |
| [tdx-quant-platform](./tdx-quant-platform/) | TDX/TdxQuant 通达信量化平台 API 参考与使用指南。当用户需要编写通达信量化策略、调用 TdxQuant API、… |
| [tushare-data](./tushare-data/) | 面向中文自然语言的 Tushare 数据研究技能。用于把“看看这只股票最近怎么样”“帮我查财报趋势”“最近哪个板块最强”“北向资… |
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

### 内容创作（12）

| 技能 | 用途 |
|---|---|
| [douyin-open-cli](./douyin-open-cli/) | 使用 douyin-open-cli 完成抖音开放平台扫码授权、作品列表与文本查询、收藏作品查询，以及 CLI 帮助和版本管理；… |
| [html-doc](./html-doc/) | Generates self-contained, browser-ready HTML files from Markdown… |
| [human-writing](./human-writing/) | 通用中文创作与改稿 Skill。用于知乎回答、论坛长帖、公众号文章、博客、评论、人物故事、历史叙事、新闻与行业解读、科普、教程、… |
| [hv-analysis](./hv-analysis/) | 横纵分析法（Horizontal-Vertical Analysis）深度研究Skill。由数字生命卡兹克提出，融合了索绪尔的历… |
| [khazix-writer](./khazix-writer/) | 数字生命卡兹克（Khazix）的公众号长文写作skill。当用户需要撰写公众号文章、写稿子、续写文章、根据素材产出长文时使用。触… |
| [product-launch-briefing](./product-launch-briefing/) | Create internal product launch documents, speeches, and PPT outl… |
| [social-media-investment-writing](./social-media-investment-writing/) | 公众号投资类爆款写作：九条法则覆盖从内容到传播的全链条。跨域焊接、降维翻译、三层递进、自嘲幽默、政策套利、信息密度曲线、标题决定… |
| [sun-style-writing](./sun-style-writing/) | 用"孙学"风格写作：极度克制的白描叙事，短句节奏，数字锚定，物件承载情感， 沉默即高潮。适用于第一人称非虚构叙事、个人经历长文、… |
| [vault-assisted-writing](./vault-assisted-writing/) | 写作前自动搜索Obsidian知识库，将已有分析结论注入文章上下文。适用于投资分析、产业链研究、哲学类公众号文章。触发：用户要求… |
| [wechat-article-extraction](./wechat-article-extraction/) | Extract and archive content from WeChat Official Account (微信公众号)… |
| [wechat-batch-fetch](./wechat-batch-fetch/) | Batch download articles from WeChat Official Accounts for learni… |
| [wechat-document-delivery](./wechat-document-delivery/) | Send documents and reports to the user on WeChat. Covers file fo… |

### 研究与日常（7）

| 技能 | 用途 |
|---|---|
| [competitive-market-research](./competitive-market-research/) | Structured competitive market research for product development —… |
| [competitor-news-monitor](./competitor-news-monitor/) | Watch named companies for material news; cited digests. |
| [deeptutor](./deeptutor/) | Combine DeepTutor personal knowledge bases (RAG) with authoritat… |
| [leader](./leader/) | 把一句话的想法拆成 AI agent 能独立跑完的目标任务书。用户说「帮我给 agent 写个目标」「帮我详细拆一下这个目标」「… |
| [neat-freak](./neat-freak/) | Knowledge and governance closeout: reconcile project docs, rule … |
| [product-price-monitor](./product-price-monitor/) | Watch product, flight, or listing prices; alert on target. |
| [report-logic-audit](./report-logic-audit/) | 审查方案/可研报告的前后逻辑矛盾（尤其方案中途转向导致的残留），系统梳理问题并产出修正版+精简版。触发：报告前后数据矛盾、成本/… |

### 工具与环境（9）

| 技能 | 用途 |
|---|---|
| [aihot](./aihot/) | 查询 AIHOT 的中文 AI 资讯、精选、当前热点和日报。用户询问今天或最近的 AI 新闻、AI 圈动态、大模型或产品发布、O… |
| [china-dev-network](./china-dev-network/) | GitHub/PyPI 在国内网络环境下的镜像和加速方案。触发：git clone 超时、pip install 慢、GitHu… |
| [gateway-troubleshooting](./gateway-troubleshooting/) | Diagnose and fix Hermes Gateway issues, especially WeChat (weixi… |
| [hermes-auxiliary-vision-config](./hermes-auxiliary-vision-config/) | Use when configuring Hermes vision models (Kimi/moonshot). |
| [hermes-cron-administration](./hermes-cron-administration/) | Use when changing Hermes cron job models or schedules. |
| [sherlock](./sherlock/) | 用 Sherlock（sherlock-project 0.16.2）按用户名在 481 个社交/技术站点批量排查该账号是否注册… |
| [storage-analyzer](./storage-analyzer/) | macOS / Windows 只读存储分析助手（自动识别系统）。扫描整机磁盘占用，找出 占空间大户，把每一项分成 🟢可自动清… |
| [voicestudio](./voicestudio/) | 用本机 VoiceStudio（127.0.0.1:3900）做本地语音合成、声音克隆与声音设计、音频转录、视频配音。用户说"把… |
| [yuanbao](./yuanbao/) | Yuanbao (元宝) groups: @mention users, query info/members. |

## 第三方来源

部分技能改编自公开项目或由他人编写，授权与出处见仓库根目录的 [THIRD-PARTY.md](../THIRD-PARTY.md)。

---
name: ashare-industry-chain-mapping
description: Map A-share industry chains (semiconductor, computing power, new energy, etc.) to listed companies. Use when the user asks to find/compare stocks in a specific industry chain, supply chain, or concept theme. Covers tushare concepts, cross-verification of competitive positioning, and tiered recommendations.
---

# A-share Industry Chain Stock Mapping

## When to use
- User asks "梳理XX产业链相关标的" or "XX行业有哪些A股标的"
- User wants supply chain breakdown for a specific theme (e.g., 长鑫科技, 算力网, CPO)
- User asks to compare/rank companies within a concept
- User asks about tech architecture transition beneficiaries ("Rubin受益标的", "iPhone新机供应链", "新车型平台利好哪些")
- User questions a missing component in your supply chain analysis (may be a pseudo-beneficiary you correctly excluded)

- User asks about research report analysis: "分析这份研报" or drops DOCX research reports for investment research
- User asks about MLCC, passive components, ceramic capacitors supply chain mapping
- User asks about PTFE, 聚四氟乙烯, 氟化工, 电子级氢氟酸, 氦气, or 电子特气 supply chain mapping

### Standard industry chain mapping workflow

### Step 1: Gather industry context
- Use browser to read recent news/articles about the industry (财联社, 华尔街见闻)
- **Alternatively: extract content from DOCX research reports** — the user often drops 研报 files on Desktop. Use `markitdown` to convert DOCX to markdown, then analyze. See `references/research-report-workflow.md` for the full pipeline.
- Identify the industry chain structure (upstream/midstream/downstream)
- Note key catalysts (policy, earnings, geopolitics)

### Step 2: Map tushare concepts to stocks
- Search concept list via `concept(src='ts')` to find relevant concept IDs
- Fetch stock lists via `concept_detail(id='TSxxx')` for each concept
- Key concepts for common themes:
  - MLCC/被动元件: TS43 (陶瓷电容), TS30 (靶材), TS274 (电阻), TS65 (铝电解电容)
  - 战略金属: TS78 (钛), TS88 (金属锑), TS227 (稀有金属), TS85 (金属镍)
  - 存储芯片: TS572
  - 内存/DRAM: TS711
  - 数据中心: TS488
  - GPU: TS870
  - AI芯片: TS876
  - 光刻胶: TS730
  - 边缘计算: TS106
  - 光纤: TS729
  - 国家大基金持股: TS620
  - 华为海思: TS666
  - 集成电路: TS35
  - 氟化工: TS49 (东财 BK0612)
  - 氦气概念: (东财板块，无独立Tushare概念ID)
  - 电子特气: TS749
  - 固态电池: TS858 (东财 BK0968)

### Step 3: Cross-verify competitive positioning (CRITICAL)
**DO NOT treat concept membership as capability validation.** Companies in the same concept can have vastly different competitive positions.

Verification steps:
1. For each candidate, check actual business segment/revenue via browser research or financial data
2. Identify the TRUE tier ranking within each sub-segment
3. Pay special attention to: technology maturity, revenue scale, ecosystem compatibility, customer base
4. **Apply pseudo-beneficiary filter** (load `references/pseudo-beneficiary-filter.md`): for tech architecture transitions, run the four-dimension check (BOM占比/代际变化/技术壁垒/可验证性) on each candidate. Mark pseudo-beneficiaries for exclusion or separate warning section.

### Step 4: Organize by supply chain tier
- Group stocks by supply chain position (封测, 设备, 材料, 设计, etc.)
- Add "关联逻辑" column explaining WHY each stock is in this group
- Bold-face the core/most-direct beneficiaries

### Step 5: Add risk warnings
- Valuation risks, geopolitical risks, industry cycle risks

## PITFALLS

### Pitfall 1: Concept membership != capability
- A stock in the "GPU" concept (景嘉微 300474) may focus on military/embedded display GPUs with negligible AI compute capability
- A stock in "AI芯片" (寒武纪 688256) or "CPU/DCU" (海光信息 688041) may be the actual AI chip leader
- **Always verify what the company ACTUALLY does**, not just what concept it belongs to

### Pitfall 2: Unlisted leaders are often stronger
- In semiconductor/AI chip space, companies like 摩尔线程, 壁仞科技, 燧原科技 have stronger technology but are not listed
- Note this explicitly so the user understands the gap between "best companies" and "best investable stocks"

### Pitfall 3: State-owned vs private dynamics matter
- 国家大基金持股 is a signal of policy support but doesn't guarantee commercial success
- Cross-check with actual revenue growth and market share data

### Pitfall 4: Browser/web search unreliable for Chinese financial data
- Browser-based search on CLS (财联社), WallstreetCN (华尔街见闻) and similar Chinese financial sites often fails — search pages load but don't execute, or results sit behind login/paywalls
- **Prefer**: concept map reference lookup + domain knowledge + Tushare MCP for stock/financial data. Use browser/web search only as a last-resort supplement when other sources are insufficient

### Pitfall 5: Tushare MCP may go unreachable
- Tushare MCP can become unreachable with consecutive failures during a session
- When down, fall back to concept-map.md and semiconductor-supply-chain.md reference data + domain knowledge
- Do NOT retry the same MCP tool 5+ times in a row — switch approach after 2-3 failures

### Pitfall 6: Concept hype ≠ real beneficiary (伪受益识别)
- When a new tech product launches (Rubin GPU, iPhone 18, BYD new platform), the market will hype many "theme stocks" that have negligible real demand linkage
- **Always apply the pseudo-beneficiary filter** (see `references/pseudo-beneficiary-filter.md`) before finalizing the stock map
- Four checks: (1) BOM占比 — is the component material to the product cost? (2) 代际变化 — does the new architecture drive a step-change in demand? (3) 技术壁垒 — can the company's product actually meet the spec? (4) 可验证性 — is there supply chain evidence or just "imagination space"?
- Classic pseudo-beneficiary patterns: generic passives (MLCC, inductors), products being obsoleted (air cooling in liquid-cooled era), name-similar but spec-different products (standard racks vs liquid-cooled racks)
- When the user questions a missing component in your analysis, check if it was excluded by the filter — explain honestly whether it was omission or intentional exclusion

## Verified domain knowledge

### AI芯片/GPU 已上市标的真实排序
```
海光信息 688041 -- 深算DCU, 兼容ROCm生态, 百亿营收
寒武纪   688256 -- 思元系列, AI训练/推理全覆盖
景嘉微   300474 -- 军用嵌入式GPU, AI能力薄弱 (NOT an AI chip play)
```
摩尔线程、壁仞科技、燧原科技 -- 技术更强但未上市。

## Reference files
- `references/concept-map.md` -- Tushare concept ID cheat sheet and verified competitive positioning data (stock tiers, DRAM/CPO/AI chip rankings)
- `references/semiconductor-supply-chain.md` -- **Semiconductor supply chain reference (absorbed from `semiconductor-supply-chain-research`).** Full segment breakdown: bottleneck severity rubric (🔴🔴🔴🔴🔴→🟢), localization rates per segment, A-share stock mapping by tier, HBM chain, advanced packaging leaders, investment priority tiers (S级/A级/B级/C级), and strategic entry logic. Load this when the user asks for semiconductor industry chain analysis, 卡脖子 bottlenecks, or semiconductor supply-demand contradiction research. The structured research workflow (Phases 1-3) and severity classification rubric are embedded in the reference file itself.
- `references/pseudo-beneficiary-filter.md` -- **伪受益环节识别框架：四维检验标准（BOM占比/代际变化/技术壁垒/可验证性）、四种常见伪受益类型、MLCC 案例研究。** When analyzing supply chain beneficiaries of a tech architecture transition (new GPU platform, phone SoC, vehicle platform), always apply this filter to exclude concept-hype stocks that have no real incremental demand. Load this reference whenever the user asks "XX受益标的有哪些" or when building supply chain stock maps for new product launches.
- `references/mlcc-passive-components.md` -- **MLCC与被动元件产业链A股映射。** MLCC 15年周期位置分析、容量乘数效应、BB Ratio/产能利用率监控指标、A股标的分级（博迁新材/风华高科/三环集团/国瓷材料等）、伪受益警示。Load when user asks about MLCC, passive components, ceramic capacitors, or when analyzing MLCC-related research reports.
- `references/strategic-metals.md` -- **新质生产力战略金属A股映射（锡/锑/铀/铼/钛/铍/钽）。** 七种战略金属的AI/半导体关联度排序、供给瓶颈分析、A股标的映射、投资优先级（S/A/B/C级）。Load when user asks about 战略金属, 稀有金属, or 新质生产力金属元素, or when analyzing metal-related research reports.
- `references/ptfe-fluorine-chemicals.md` -- **PTFE电子级材料+电子级氢氟酸+氦气A股映射。** PTFE在服务器高频背板/PCB的应用（Rubin Ultra平台）、电子级氢氟酸半导体清洗需求、氦气全球供给结构。A股标的分级（生益科技/巨化股份/昊华科技/多氟多/华特气体等）。Load when user asks about PTFE材料, 氟化工, 电子级氢氟酸, 氦气涨价, or when analyzing chemical new materials research reports.

## Absorbed Skills

### `semiconductor-supply-chain-research` (archived)
This standalone skill was merged into the `references/semiconductor-supply-chain.md` reference file. Its unique contributions — severity classification rubric, S/A/B/C investment strategy tiers, and structured Phase 1-3 workflow — have been added to the reference file. The core domain data (equipment/materials tables, HBM chain, investment mapping) already existed in the reference. When the user asks for semiconductor chain research, load this skill and its semiconductor reference file.

## Output format
- Markdown document saved to the user's default document path
- Chat summary with key framework and core tickers
- Include stock codes (6-digit + exchange suffix)

## Auto-generating import files for trading software

After generating a stock screening report, automatically offer to generate import files for 通达信 and 同花顺. The user should never need to manually type stock codes into their trading software.

### Formats

**通达信 (.blk)**: One file per theme, placed in `T0002/blocknew/`. Format: `市场代码|股票代码`, one per line, GBK encoding. Market codes: `0` = Shenzhen (00/30/002/003) and BJ (8/92), `1` = Shanghai (60/68).

**同花顺 (.txt)**: ⚠️ TXT format, NOT XML. Pure 6-digit code, one per line. 同花顺 does NOT import XML — it expects a simple text file via 工具→自选股导入.

**通用 (.txt)**: Pure code, one per line, as fallback.

### Pitfall: BJ stock market codes
Stocks like 920808 (曙光数创) are BJ (北交所) listed. In 通达信: use market code `0`. In 同花顺: use market `BJ`. Do NOT tag them as Shanghai (`1` / `SH`).

### Reusable script
The script `generate_import_files.py` in the user's document directory can parse the markdown report and regenerate all import files. Point the user to it whenever they update the report.

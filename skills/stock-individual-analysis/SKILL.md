---
name: stock-individual-analysis
description: Individual stock deep-dive for thematic investing — verify concept membership, analyze multi-year financials, compare peers, distinguish "true beneficiaries" from "concept riders", and produce tiered trading recommendations with specific price levels. Use this when the user asks "研究一下这个股票", "分析一下我的持仓", "是否是真正的受益企业", "帮我看看这只票".
---

# Individual Stock Deep-Dive Analysis

## When to Use

Use this skill when the user:
- Asks to research an individual stock ("研究一下XX", "帮我分析一下XX")
- Wants to verify whether a stock is a genuine beneficiary of a thematic concept ("是否是真正的受益企业")
- Wants to compare holdings with sector peers
- Asks for trading strategy with specific entry/exit levels
- Has a portfolio of stocks they want reviewed for thematic coherence

**Not for**: large-scale screening (use `stock-screening-b1`), industry chain mapping (use `ashare-industry-chain-mapping`), or quick data queries (use `tushare` directly).

**Two analysis modes**: Thematic stocks (robotics, AI chips, new energy) need concept verification + supply chain analysis. Non-thematic stocks (consumer goods, financials, traditional industries) skip concept verification and emphasize macro context + peer comparison + technical analysis instead. The user will typically request "宏观+微观+技术面都要有" for the latter.

## Core Methodology: Thematic Authenticity Verification

The key differentiator of a stock deep-dive is answering: **"Is this company a real beneficiary of the theme, or just a concept rider?"**

### Step 1: Concept Membership Verification (MANDATORY)

Do NOT trust surface-level concept labels. Always cross-verify:

```
1. Check Tushare concept_detail (TS tags)
2. Check EastMoney concept membership (dc_member for BK*.DC codes)
3. Check if the stock appears in specific thematic indices (人形机器人 BK1184, 创新药 BK1106, etc.)
```

**Red flag pattern**: A stock bought as a "robotics play" that doesn't appear in any robotics concept index → it's a halo effect from adjacent themes (e.g., Tesla supplier ≠ robot supplier).

### Step 2: Multi-Year Financial History

Pull financial data spanning multiple years, not just the latest quarter:

- `fina_indicator` with `start_date` going back 3-4 years
- Key fields: eps, roe, netprofit_margin, or_yoy, netprofit_yoy, bps, debt_to_assets, gross_margin
- Look for cyclical patterns (R&D investment → profit harvest cycles in pharma; capacity expansion → margin pressure in manufacturing)

**The multi-year view reveals whether performance is sustainable or one-time surges (e.g., from asset sales or license deals rather than core operations).**

**Red flag pattern**: Revenue growth < 5% but net profit growth > 500% → almost certainly one-time gains. The 153% net margin test: any margin > 100% means non-operating income dominates.

### Step 3: Peer Comparison on Uniform Metrics

Compare the target stock against 5-8 sector peers using the same Q1 metrics:

| Dimension | Key Fields |
|-----------|------------|
| Profitability | eps, roe, netprofit_margin |
| Growth | or_yoy, netprofit_yoy |
| Balance sheet | debt_to_assets, bps |
| Valuation | PB (compute from current price / bps) |

**The peer table reveals outliers**: a stock with all red metrics among all-green peers is a sector laggard, not a recovery play.

### Step 4: Thematic Authenticity Judgment

Classify each stock into one of four tiers:

| Tier | Label | Criteria |
|------|-------|----------|
| 🟢 TRUE beneficiary | Core supply chain | In concept index + revenue from theme + competitive moat |
| 🟡 HALO beneficiary | Adjacent beneficiary | Tesla/customer overlap but no direct theme revenue |
| 🟠 WEAK concept | Thin connection | In concept index but declining fundamentals + weak competitive position |
| 🔴 ZERO relevance | Unrelated | Not in any theme concept index; wrong sector entirely |

### Step 5: Strategy Recommendation with Specific Levels

For each stock, give:
- Action (hold / add / reduce / exit)
- Specific price levels for action triggers
- Risk scenarios and stop conditions
- Position sizing relative to portfolio

## Data Gathering Checklist

### ⚠️ STEP 0: VERIFY THE CURRENT DATE (MANDATORY — DO NOT SKIP)

**Before issuing a single Tushare API call**, confirm the current year. The system date, conversation context, and user profile may disagree. Key checks:

1. Look at the latest available daily data for ANY stock — what `trade_date` does it return? That tells you the real date.
2. If the user says "价格数据有误" or corrects any date, **the FIRST hypothesis is wrong YEAR, not wrong day/month**. Re-pull with the correct year before doing anything else.
3. After correcting the year, re-pull ALL data types: daily, weekly, fina_indicator, income, daily_basic, stk_factor, fina_mainbz. Do NOT reuse any data from pre-correction calls — the numbers will be completely different.
4. File names must use the correct YYYYMMDD: `投资分析_XXX_20260705.md`, not `20250705.md`.

A wrong-year analysis is not just inaccurate — it's **actively misleading**. Triple-check before writing.

---

**Core (all stocks):**
```
[ ] stock_basic — company name, industry, listed date, enterprise type
[ ] stock_company — business description, employees, main business
[ ] fina_indicator (multi-year, 3-4 years back) — eps, roe, margins, growth, bps, debt
[ ] daily (recent 12 months) — price trend, volatility, volume patterns
[ ] daily_basic (recent month) — PE, PB, turnover rate, volume ratio
[ ] stk_factor (recent month) — MACD, KDJ, RSI, BOLL, CCI
[ ] research_report (recent 3 months) — analyst coverage and catalysts
     如果Tushare无权限(40203)，引导用户提供目标券商公众号文章链接
     参考 references/wechat-brokerage-research.md 的curl提取方案
```

**Thematic stocks add:**
```
[ ] concept_detail — Tushare concept tags
[ ] dc_member (for theme BK codes) — EastMoney concept membership
```

**Non-thematic stocks add (especially consumer/financial):**
```
[ ] cn_cpi — recent CPI trend for macro context
[ ] cn_pmi — manufacturing & consumer PMI sub-indices
```

**For the sector/peers:**
```
[ ] fina_indicator for 5-8 peer stocks, same period (same quarterly end_date)
[ ] dc_index or sw_daily for the sector concept board
```

**When Tushare MCP is unavailable** (most common scenario in WSL environment): skip the above checklist entirely and spawn a `delegate_task` subagent with `toolsets=["browser","web"]`. The subagent will navigate eastmoney/sina/10jqka financial pages and return a comprehensive data summary in ~5 minutes. This is documented in detail in Pitfall #11. Do NOT spend parent-agent turns on individual browser calls — delegate immediately.

## Output Format

**For thematic stocks** (concept verification needed), structure the analysis in this order:

```
1. Quick-look table: all stocks with price/cost/P&L/concept status/key metrics
2. Per-stock deep dive:
   a. Why it's (or isn't) in the theme
   b. Financial trajectory with data evidence
   c. Peer positioning
   d. Thematic authenticity judgment with tier
3. Portfolio diagnosis: what % is true theme vs. halo vs. unrelated
4. Strategy: per-stock action with specific levels
5. Optional: suggested replacements if user wants to rebalance
```

**For non-thematic stocks** (consumer, financial, traditional industries), use this structure:

```
1. 公司概况 — brief company profile table
2. 宏观环境 — sector-relevant macro (CPI/PMI for consumer, policy for financial)
3. 微观财务分析 — multi-year financial table + key findings + peer comparison table
4. 技术分析 — long-term trend (weekly), current indicators table, key price levels
5. 机构观点汇总 — recent analyst reports summary
6. 核心逻辑与风险 — bull/bear case
7. 投资策略建议 — entry/add/stop levels with specific prices
```

**Delivery:** Save the full markdown report to `E:\HERMES DOC\` (WSL path: `E:/HERMES DOC/`) with a descriptive filename pattern: `投资分析_{主题}_{日期}.md`. Send a compact preview summary to WeChat (key numbers + verdict + technical signal) so the user can scan the gist quickly and read the full report later.

**File naming convention**: `投资分析_{主题描述}_{YYYYMMDD}.md` — e.g., `投资分析_机器人板块25只标的完整分析_20260530.md`, `投资分析_华勤技术603296深度分析_20260601.md`.

## Pitfalls

1. **Trusting labels blindly**: Tushare `concept_detail` tags are incomplete. Always cross-verify with EastMoney `dc_member` for the specific theme concept board. A stock can have "industrial 4.0" in Tushare but not appear in "人形机器人" on EastMoney → it's not a robotics play.

2. **Single-quarter myopia**: One quarter of explosive growth (e.g., +2338% net profit) often means a one-time licensing deal, not operational improvement. Always check multi-year history to distinguish structural vs. event-driven profit.

3. **Ignoring revenue when margin explodes**: Net margin > 100% in any quarter means non-operating income is the driver. Combined with flat revenue growth, this is a massive red flag for earnings quality.

4. **Stock code errors**: Users sometimes provide wrong codes (e.g., 300600 for 300660). If a stock's company profile makes no sense for the claimed theme (shipbuilding company in "robotics"?), flag it and ask the user to verify the code — don't force-fit an analysis.

5. **Missing the peer table**: Analysis without peer comparison is just a company profile, not investment research. Always include at least 5 peers on the same metrics.

6. **Vague recommendations**: "Buy on dips" is useless. Say "accumulate at 85-92 range, stop-loss below 78, target 110-120 in 6 months."

7. **Insurance companies need `comp_type="3"`**: When querying insurance stocks (601319, 601318, 601601, 601628) on Tushare `fina_indicator` or `income`, always pass `comp_type="3"` (保险). Without it, field names map to general-industry columns and `prem_income`/insurance-specific fields will be missing or wrong. Note that insurance income statements have null `prem_income` in Tushare — the premium breakdown is only in subsidiary solvency reports, not in any structured database. For detailed insurance data research methodology, load `feasibility-report` skill and its `references/insurance-data-research.md` (canonical source — the duplicate `references/insurance-data-sources.md` previously in this skill has been removed).

8. **WeChat file delivery quirks**: Two issues have been observed when sending report files to WeChat via `send_message`:
   - **Spaces in paths** cause "No such file or directory" errors (e.g., `E:/HERMES DOC/`). Always `cp` to `/tmp/` first, then send from there.
   - **`.md` extension does NOT deliver on WeChat** — The user sees the file path as text, not an attachment. Future sessions: **never use `.md` as MEDIA attachment. Always `cp report.md /tmp/report.txt` and send the `.txt` file on the first attempt.** 
   - **WeChat rate limiting on rapid file sends**: Sending two files within seconds triggers `iLink sendmessage rate limited: ret=-2` on the second send. The rate limit persists for ~60 seconds. **Strategy**: either (a) consolidate everything into ONE file, or (b) send files ≥60 seconds apart. If the second send fails with ret=-2, wait 60 seconds and retry — it will work. Do NOT keep retrying with shorter waits.

9. **Quarterly data can mask full-year trends**: When analyzing consumer/industrial stocks, quarterly reports can be misleading if you don't check the full-year data. Example: 百润股份 Q1 2026 showed +8.5% revenue growth, giving a "turnaround" impression, but 2025 full-year was actually -3.4% revenue and -11.4% net profit decline. Always pull the most recent full-year (年报) data alongside the latest quarter to see the complete picture before declaring a "turnaround."

10. **Bing search is DEGRADED — do NOT use for any Chinese financial research**: cn.bing.com has become actively broken. Observed behavior as of June 2026: queries for Chinese stock data (e.g., "龙旗科技 603341 财报") return completely irrelevant results — pizza restaurants in Paris, Spanish bank account articles, etc. The search engine appears to be CORS-routing through non-Chinese servers and misinterpreting Chinese keywords. **Skip Bing entirely** for any research task. Go straight to `delegate_task` subagent with `toolsets=["browser","web"]` instead. The subagent will navigate directly to eastmoney/sina/10jqka financial pages without relying on search engines.

11. **When Tushare MCP is unavailable — data access fallback ladder**: If Tushare MCP tools are unreachable or Tushare isn't installed in the sandbox, use this fallback priority:
   1. **delegate_task subagent with browser tools** (🆕 RECOMMENDED) — THIS IS THE MOST EFFECTIVE APPROACH. Spawn a subagent with `toolsets=["browser","web"]` and a detailed prompt specifying what data to collect (financial tables, shareholder data, recent catalysts, peer comparison). The subagent will make 30-40 browser calls to navigate multiple financial sites (eastmoney, sina, 10jqka) and assemble a comprehensive data summary. Took ~5 minutes in practice. This is MUCH faster than the parent agent trying individual browser calls. Use this FIRST when Tushare is down.
   2. **Browser → Bing search** for theme research and news (works for trending topics like AI PC, robot concept — but returns garbage for niche company-specific queries)
   3. **Browser → eastmoney stock quote page** (`quote.eastmoney.com/sh603296.html`) for price/valuation — but note that quote pages show "-" when market is closed
   4. **Browser → Sina finance** (`vip.stock.finance.sina.com.cn`) for financial summary tables
   5. **Do NOT** retry curl/wget from WSL terminal to Chinese financial sites — they time out due to WSL network restrictions
   6. **Do NOT** try to extract data from eastmoney F10 iframe pages — the data is inside iframes that browser snapshots cannot capture
   7. **Do NOT** spend more than 3 turns trying individual browser navigation calls. If data isn't coming through, spawn a delegate_task subagent immediately.

12. **Insurance P&C solvency report data does not exist in any structured database**: Subsidiary P&C insurer solvency reports (偿付能力报告) with line-of-business signed premium data (车险签单保费) are only available as PDF documents on each insurer's website. Tushare only has parent-company consolidated financials where `prem_income` is null. NFRA.gov.cn uses JS rendering that curl cannot extract. Do not spend iterations trying to find this data programmatically — tell the user to download the PDFs and offer to extract data from them.

13. **`fina_indicator.gross_margin` RETURNS ABSOLUTE VALUES, NOT PERCENTAGES**: Despite the field name "gross_margin" (销售毛利率), the Tushare `fina_indicator` API returns gross profit in yuan (absolute value), not a margin percentage. Verified: 天岳先进 2025FY returned 191,227,604.05 (1.91亿 gross profit), not 13.05%. **Always compute gross margin manually**: `(total_revenue - oper_cost) / total_revenue` using the `income` API, or `bz_profit / bz_sales` from `fina_mainbz`. Never use the `gross_margin` field directly as a percentage — it will produce nonsensical results (e.g., showing "gross margin of 1.9亿%").

14. **Date parameter MUST match the current real-world date — verify year before pulling**: The date embedded in conversation context (system prompt, user profile) may not reflect the actual present date. Before issuing ANY Tushare data API calls, confirm the current year. If the user corrects a date or says "数据有误" / "价格数据有误", the FIRST thing to check is whether you used the wrong YEAR — don't just re-pull the same timeframe with different month/day parameters. After correcting the date, re-pull ALL data types (daily, weekly, fina_indicator, income, daily_basic, stk_factor, fina_mainbz) with the corrected date range. Do NOT reuse stale data from earlier calls in the same session. A wrong-year analysis is actively harmful.

15. **券商研报访问渠道分级（微信公众号 > 东方财富 > 搜狗/百度）**：
   三大头部券商研究所（中信证券研究、中信建投证券研究、中金点睛）的核心策略报告主要通过微信公众号发布。访问渠道实效如下：
   - ✅ **用户提供微信文章链接 + curl提取**（最可靠）：用户复制链接发来，用移动端UA curl即可获取完整HTML，正文在 `content_noencode` JS变量中。详见 `references/wechat-brokerage-research.md`。
   - ⚠️ **东方财富研报中心浏览器访问**：能看行业/个股研报列表，但三大券商报告不在前几页，翻页困难。可作补充但不可依赖。
   - ❌ **搜狗微信搜索**：浏览器和curl均被反爬拦截（验证码无法自动化），完全不可用。
   - ❌ **百度搜索**：浏览器验证码拦截。
   - ❌ **Tushare `research_report` 接口**：需付费权限(40203)。
   
   主动推送策略：当用户说"想研究XX券商的观点"时，告诉用户"把微信公众号文章链接发给我，我3秒提取全文分析"。不要花超过3轮尝试自动化搜索。

16. **创始人/管理层背景必须从权威来源核实——不要凭记忆编**：这是低级但致命的错误。写任何企业家/创始人学历、履历、专利来源之前，至少搜索交叉验证一次。一个错误的人物信息会让整份分析报告的可信度瞬间坍塌。不确定就模糊处理（"毕业于某高校"而不是"某大学博士"）或不写。典型案例：天岳先进创始人被误写为"山东大学材料学博士"，实际为齐鲁工业大学毕业、核心技术专利从山东大学购买。

17. **禁止编造任何价格/涨跌幅/财务数字（2026-07-13事故）**：这是分析报告的最高级别事故——比逻辑错误更严重。任何时候写"从X元回调至Y元"或"跌了-Z%"，X、Y、Z三个数必须是从实际API返回数据中提取的，不能凭记忆写。如果数据没拉到（比如输出被截断到临时文件），必须 `read_file` 去读那个文件，或重新拉取。"输出太大已保存到文件"不是跳过核实的理由。编造一个数字会让整个分析的可信度归零。不确定的数字宁可模糊处理（"大幅回调"而非"-20%"）。

    **子规则：当API返回"输出太大，已保存到 /tmp/hermes-results/call_XX_*.txt"时**，这表示数据已成功返回但未进入上下文窗口。必须立即用 `read_file` 读取该临时文件提取实际数字。绝不能用"看起来大概"的数据替代。此条不可跳过。

18. **上交所公告浏览器爬取（anns_d 40203 备用方案）**：当Tushare `anns_d`返回40203权限不足时，使用浏览器直接访问上交所公告页面：
   1. `browser_navigate` → `https://www.sse.com.cn/assortment/stock/list/info/announcement/index.shtml?productId={code}`
   2. `browser_type` 填入代码+日期范围
   3. `browser_click` 查询按钮
   4. `browser_snapshot` 提取公告列表（标题、日期、可点击链接）
   5. 点击具体公告可查看PDF内容（嵌入iframe），用 `browser_console` 提取文本
   此方案同样适用于深交所公告页面。公告列表可完整呈现——包括监管问询函、年报更正、大股东减持等关键风险信号。8120积分下Tushare `anns_d`和`irm_qa`仍需更高权限。: When Tushare `anns_d` returns 40203 (no access permission), use this ladder to get announcement text:
   1. Search East Money for the stock's announcements: navigate to `data.eastmoney.com/notices/`, type the stock code, click 查询
   2. In search results, find the target announcement and extract its AN ID from the URL (e.g., `AN202606251823856829` from `/detail/688234/AN202606251823856829.html`)
   3. Direct-download the PDF: `https://pdf.dfcfw.com/pdf/H2_AN{ann_id}_1.pdf` — this bypasses East Money's JS-rendered pagination
   4. Extract text with `pdfplumber` or similar tool. Note: the Hermes sandbox may not have PDF libs pre-installed; install with `pip install --break-system-packages pdfplumber` (may need sudo or uv). As fallback, dispatch a `delegate_task` subagent with browser tools to paginate through the notice detail page and extract text.
   5. If the PDF is WPS-generated (FlateDecode streams with CID fonts), extraction may be unreliable — prefer the browser subagent approach in that case. The PDF pattern is most reliable for announcements from standard PDF generators.

## Reference Files

- `references/robot-sector-classification.md` — Pre-built classification of 61 A-share robotics stocks by supply chain position (核心本体/核心零部件/感知AI/系统集成/消费机器人/泛自动化), with Japanese counterpart mapping. Use this when the user asks about robot/AI sector stocks to quickly categorize and filter without re-discovering the layers each time.
- `references/daily-market-report-format.md` — Standard format for daily A-share market reports (日报). Template for what data to collect (indices, breadth, sectors, user holdings, news) and how to deliver. Load this when the user asks for "日报" or "今天行情".
- `references/institutional-survey-lookup.md` — Complete workflow for finding and analyzing institutional survey records (机构调研). Covers: East Money announcement search → API-based PDF extraction → institution list parsing → quality assessment (which institutions are top-tier). Use when the user asks "XX公司有哪些机构调研了" or "这次调研有没有大机构".
- `references/wechat-brokerage-research.md` — How to extract full-text articles from WeChat public accounts of top brokerages (中信证券/中信建投/中金). Covers: curl with mobile UA → decode `content_noencode` variable → extract text. Also documents which channels are blocked (Sogou, Baidu, browser direct access). Use when the user wants to read brokerage research or Any WeChat article content.
- `references/announcement-risk-signals.md` — 🆕 公告风险信号速查。基于绿的谐波和天岳先进两份深度分析提炼的公告风险检查清单：大股东减持、监管问询、年报更正、募投延期等信号的分级解读。分析任何个股公告时先过一遍这个清单。

## Relationship to Other Skills

- `tushare`: Provides the data access layer. Load it if the user's request starts from raw data needs.
- `stock-screening-b1`: For broad screening; use `stock-individual-analysis` for the deep dive on screening results.
- `ashare-industry-chain-mapping`: For mapping entire supply chains; use this skill when drilling into specific stocks within that map.

# Insurance Industry Data Research Methodology

> Absorbed from the standalone `insurance-data-research` skill. When gathering insurance company financials, solvency data, or industry statistics for a feasibility report or insurance stock analysis, use this reference.

## When to Use

- You need insurance company premium data (车险保费, 签单保费, 原保费收入) for a feasibility report
- You're analyzing insurance stocks and need solvency report data
- You need industry-wide insurance statistics
- You want to compare P&C (财产险) or life (寿险) insurers

## Data Sources — What's Available and What's Not

### ✅ Tushare: Listed Insurance Group Financials

Tushare has income statements (`income`, `fina_indicator`) for listed insurance groups:
- 601319.SH (中国人保 — PICC Group)
- 601318.SH (中国平安 — Ping An Group)
- 601601.SH (中国太保 — CPIC Group)
- 601628.SH (中国人寿 — China Life Group)

**IMPORTANT:** Use `comp_type="3"` (保险) when querying insurance companies. The default `comp_type="1"` (一般工商业) returns wrong field mappings.

Key fields available at GROUP level:
- `total_revenue` / `revenue` — total operating revenue
- `prem_earned` — earned premiums (often null in Tushare)
- `n_income` / `n_income_attr_p` — net profit
- `operate_profit` — operating profit

### ❌ Tushare: What's NOT Available

- **Subsidiary-level P&C data** — PICC P&C (人保财险), Ping An P&C (平安财险), CPIC P&C (太保财险) are subsidiaries of listed groups. Their standalone financials are NOT in Tushare.
- **Line-of-business premium breakdowns** — auto insurance (车险) vs non-auto signed premiums are only in solvency reports, not in any structured database.
- **签单保费 (signed premium)** — The `prem_income` field in Tushare income statements is typically null for insurance companies. This metric is reported in subsidiary solvency reports only.

### Where Solvency Reports Live

Each P&C insurer publishes quarterly solvency reports (PDF) on their own website:
- Public disclosure section → 偿付能力信息 → 季度偿付能力报告
- These contain: signed premium by line of business, solvency ratio, risk management data

**Top 5 P&C insurer solvency report locations:**

| Company | Website |
|---------|---------|
| PICC P&C | property.picc.com |
| Ping An P&C | property.pingan.com |
| CPIC P&C | property.cpic.com.cn |
| China Life P&C | chinalife-p.com.cn |
| China United P&C | property.cic.cn |
| Dadi P&C | ccic-net.com.cn |

### Industry Aggregate Data

- NFRA (国家金融监督管理总局) publishes quarterly insurance statistics: https://www.nfra.gov.cn/
- NFRA website is JS-rendered — curl cannot extract content; requires browser
- Industry summary articles appear on eastmoney, sina finance, 13j.cn around late April (Q1), late July (Q2), late October (Q3)

## Workflow

1. **Try Tushare first** — for listed group-level financials, use `income` with `comp_type="3"`
2. **Try web search** — bing.com (cn.bing.com) for news articles summarizing insurer Q1/Q2/Q3 performance. Baidu/sogou have captcha issues from WSL.
3. **Acknowledge limits honestly** — if solvency-report-level detail (signed premium by line) is needed and cannot be found online, tell the user directly. This data lives in PDFs on company websites and is not aggregated anywhere.
4. **Offer to process PDFs** — if the user can provide the solvency report PDFs, Hermes can extract and tabulate the data.

## Pitfalls

1. **Don't confuse group and subsidiary data.** 中国人保 (601319) consolidated revenue includes PICC Life + PICC Health + PICC P&C + reinsurance. P&C auto premium is a fraction of this.
2. **comp_type is required.** Always pass `comp_type="3"` for insurance companies when calling `income` or `balancesheet` on Tushare. Without it, the field names map to general-industry columns and won't make sense.
3. **prem_income is often null.** Even with correct comp_type, Tushare's insurance income statement may have `prem_income: null`. The revenue fields capture total operating revenue (which for insurers is mostly premiums + investment income), but the pure premium breakdown is not in Tushare.
4. **NFRA site requires browser.** The NFRA statistics pages are Angular/JS apps — `curl` returns only the page shell. Use `browser_navigate` if you need to interact with them.
5. **Search engine quality varies.** cn.bing.com often returns irrelevant results for specialized Chinese financial queries. If searching for insurance data, try multiple phrasings and be prepared to fall through to direct company website access.

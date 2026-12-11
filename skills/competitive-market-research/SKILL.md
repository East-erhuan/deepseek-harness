---
name: competitive-market-research
description: Structured competitive market research for product development — multi-source data collection (app stores, web, regulations), comparative analysis, and executive-ready report generation with methodology transparency.
---

# Competitive Market Research & Executive Report

## When to Use

Use this skill when the user needs:
- Competitive landscape analysis for product development
- Market research across app stores, web, and regulatory sources
- An executive-facing report with comparative data and strategic recommendations
- To understand competitors' products, ratings, features, compliance posture, and user sentiment
- Pre-product-launch external research for informed decision-making

**Trigger phrases**: "竞品调研", "市场调研报告", "competitive analysis", "market landscape", "外部调研", "竞品分析", "product research report", "行业分析报告"

## Methodology: Multi-Phase Parallel Research

### Phase 1: Landscape Discovery (delegate_task)
Delegate broad landscape discovery to subagents in parallel:
- Subagent A: Search for industry reports, competitor names, general market overview
- Subagent B: Search app stores (App Store API, app galleries) for competitor products
- Gather 15-25 competitor names across direct and adjacent categories

### Phase 2: Deep Data Collection (parallel)
Run these in parallel using both direct tools and subagents:
1. **App Store data**: Use Apple App Store API via `terminal` with `curl` to get exact ratings, review counts, descriptions. Format: `curl "https://itunes.apple.com/cn/search?term=APPNAME&country=cn&entity=software"`
2. **Android market data**: Use `browser` to navigate app galleries (Huawei, etc.). Note that most Chinese app stores lack public APIs — mark speculative data clearly.
3. **Compliance/regulatory**: Delegate a subagent to research relevant regulations, compliance requirements, and store review policies.
4. **User sentiment**: Delegate a subagent to research user reviews, pain points, and evaluation sentiment.

### Phase 3: Synthesis & Report Writing
Combine all findings into a structured report. See Report Template below.

## Key Data Sources

| Source | Method | Data Quality |
|--------|--------|-------------|
| Apple App Store API | `terminal` curl + jq | ★★★★★ exact |
| Huawei AppGallery | `browser` page browsing | ★★★ partial |
| Qimai (七麦) / analytics | May need JS rendering | ★★★ |
| Web search | `delegate_task` with web/search tools | ★★★★ |
| **Bing cn.bing.com (Chinese corp. intel)** | `browser_navigate` + pagination | ★★★★ |
| Regulatory knowledge | LLM knowledge base + web search | ★★★★ |

**For Chinese corporate partnership/intelligence research**, use Bing's China search engine (cn.bing.com) via `browser_navigate` with URL-encoded Chinese queries and pagination (`&first=11`, `&first=21`). Works without CAPTCHA (unlike Baidu). See `references/bing-chinese-search.md` for full methodology including query patterns, stop conditions, and signal detection.

**For product positioning analysis (产品定位分析)**, use the focused 4-question framework (who/what pain/how/not what) — avoid multi-module sprawl. See `references/product-positioning-analysis.md` for the anti-patterns and output format.

## Common Pitfalls

1. **App Store geo-restrictions**: Apple's web search redirects non-China IPs. Use the API endpoint directly (`itunes.apple.com/cn/search`) — it works without geo issues.
2. **JS-rendered pages**: Qimai, Zhihu, and many Chinese analytics sites require JS. Use `delegate_task` with browser tools if needed.
3. **App naming mismatches**: Many Chinese insurance sales apps don't have the exact name you'd expect. Search by company name and browse results.
4. **Consumer vs. agent apps**: Be clear about which apps are consumer-facing vs. agent/sales-tool. Note the distinction explicitly in the report.
5. **Huawei AppGallery limits**: No public API. Install counts are often hidden. Always mark Android market data with confidence levels.

## Report Template

Structure reports with these sections:

```
1. Background & Methodology (data sources, quality tiers, date)
2. Market Landscape Map (all competitors, categorized)
3. Core Data Comparison (ratings, reviews, installs — tabular)
4. Deep Dives (3-5 most important competitors, 5-8 dimensions each)
5. Feature Comparison Matrix (tabular, feature rows × competitor columns)
6. Compliance Analysis (regulations, risks, best practices)
7. User Sentiment & Pain Points (high-frequency keywords, severity ratings)
8. Industry Trends (3-6 trends with evidence)
9. International References (if applicable; can omit for China-only focus)
10. Strategic Recommendations
    - 10.0 Core Research Findings (synthesized executive TL;DR with data+analysis+action per finding)
    - 10.1+ Actionable subsections
Appendix: Source references, verification channels
```

### Report Quality Standards
- **Data quality tiering**: Explicitly label each data point's reliability (exact API data vs. inferred vs. speculation)
- **Methodology transparency**: State exactly how each number was obtained
- **Comparative matrices**: Use tables with ◆/●/○ symbols for quick scanning
- **Actionable recommendations**: End with concrete, prioritized suggestions tied to research findings
- **Humanization pass (MANDATORY for Chinese reports)**: Chinese-language business reports read by humans are easily identifiable as AI-generated if not humanized. Before delivering any report in Chinese:
  1. Load the `humanizer` skill: `skill_view(name='humanizer')`
  2. Apply all 29 anti-AI patterns: remove copula avoidance (serves as/stands as), -ing tail phrases (highlighting/underscoring), filler hedging, boldface headers, em dashes, promotional language (crucial/pivotal/groundbreaking), vague attributions, collaborative artifacts (I hope this helps/Let me know if), generic positive conclusions
  3. Replace data-dump lists with flowing paragraphs that include judgment and analysis — executives need interpretation, not just facts
  4. Vary sentence length naturally; avoid the "all sentences are the same length" pattern
  5. Read the report aloud mentally — if it sounds like a Wikipedia article or press release, rewrite it with more voice
  6. Add occasional first-person perspective where appropriate ("我们注意到", "在我们看来", "值得留意的是" rather than "这说明/这表明/值得关注的是")
- **AI writing patterns to STRICTLY avoid in Chinese reports**: 此外/另外 (overused connectors), 不仅...而且 (negative parallelism), 这表明/这说明 (repetitive signposting), bold-faced key terms in lists, three-item parallel structures, excessive hyphenated compounds

## Report Iteration & Editing

After delivering the initial report, expect iteration requests from the user. Common patterns:

### "Add key findings" pattern
Executives benefit from a synthesized "key findings" subsection at the top of strategic recommendations. Each finding should include:
- Data evidence (table or specific numbers)
- Root cause analysis (why this matters)
- Actionable conclusion (what we should do about it)

Insert it as `### 11.0 核心调研发现` before the detailed recommendation subsections.

### "Remove/restructure section" pattern
When removing sections (e.g., "International References"):
1. Remove the heading + content block
2. Fix the table of contents (TOC) to remove the entry
3. Re-check numbering of subsequent sections
4. Verify section transitions (separator `---` placement)

### "Cross-category comparison" pattern (adjacent market analysis)
When the research domain has a more mature adjacent market (e.g., life insurance apps vs. property insurance apps):
1. Delegate a focused subagent to research the adjacent market specifically — search for specific products, their features, user data, and industry analysis articles
2. Structure the chapter around specific dimensions of difference (training, content marketing, customer operations, data analytics, recruitment, ecosystem)
3. Include a "gap table" showing current state vs. leading state for each dimension
4. Classify learnings into three tiers: directly adoptable, needs adaptation, not feasible now
5. Identify forward-looking directions that the adjacent market is exploring but the target market hasn't touched

### "Add substantial new chapter" pattern
When inserting a large new section:
1. Update TOC first with `patch` (small change, easy)
2. For the body insertion, if `patch` fails due to multiple `---` matches, use `write_file` with the complete updated file content — don't fight the tool
3. After insertion, verify with `grep -n "^## "` to confirm all chapter headings and numbering are correct

### Safe file editing
- **Avoid `write_file`/`execute_code` combo for edits**: The `read_file` output includes embedded line numbers that can corrupt the file if re-written. Use `patch` or terminal `sed` instead.
- **Patch tool**: When `old_string` has many matches (common with `---` separators), provide more surrounding context. If still failing, fall back to terminal `sed -i`.
- **Terminal sed**: Use `sed -i 's/^old$/new/' file` for exact line matches. Verify with `sed -n 'start,endp' file`.
- **Full rewrite when needed**: For large inserts (100+ lines), using `write_file` with the complete updated content is often more reliable than fighting patch/sed for 15 minutes. Read the full file first with `read_file`, construct the new content in your thinking, then write once.

## User Context Awareness

If the user has a known industry/role (check memory), tailor:
- Regulatory references to their industry
- Competitor selection to their market segment
- Strategic recommendations to their organization type
- Communication style to their preference (executive vs. technical)

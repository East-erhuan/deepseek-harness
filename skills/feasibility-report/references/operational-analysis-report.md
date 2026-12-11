# Internal Operational Analysis Report Pattern

For backward-looking diagnostic reports — risk rating issue analyses, personnel turnover
post-mortems, compliance gap assessments, etc. The audience is senior executives who need
to understand "what happened, why it matters, and what we do about it."

## When to Use This Pattern

- Risk comprehensive rating (风险综合评级) indicator analysis and remediation reports
- Personnel / operational metrics deep-dives (turnover, receivables, claims ratios)
- Internal audit findings and corrective action plans
- Any "diagnose a problem → recommend fixes" report for C-suite

**Trigger phrases**: "问题分析报告", "整改报告", "风险综合评级", "向高管汇报", "写一份分析"

## Core Structure (5 parts, ~15% each + heavy middle)

```
Part 1: Situation Overview (评级结果概述) — 10%
  - Current score, ranking vs peers, gap to target
  - One-line summary table so the executive gets the full picture in 30 seconds

Part 2: Deep-Dive Dimension A (维度A深度分析) — 35%
  - Data breakdown by sub-dimensions (e.g., tenure, channel, region, product line)
  - Data table for each sub-dimension
  - 3-5 root cause hypotheses, each with a logical chain
  - Root cause determination backed by data

Part 3: Deep-Dive Dimension B (维度B深度分析) — 35%
  - Same structure as Part 2

Part 4: Remediation Plan (整改方案) — 15%
  - Root cause → action table (责任部门, 时间节点, 可量化目标)
  - Safeguard mechanisms (governance, tracking, accountability)

Part 5: Expected Impact (预期效果) — 5%
  - Target rankings after remediation
  - Self-assessment of implementation risks
```

## Key Principles for Insurance Executive Audiences

### 1. Every claim needs a numbered finding (发现一、发现二...)
Each "发现" must be: one sentence, backed by data, and answer "so what?"
Bad: "离职人员中代理合同占72.3%" (just a stat)
Good: "发现八：代理合同人员是离职绝对主体，占72.3%。但代理合同离职门槛极低是行业常态——问题不在比例高，而在管理模式是否帮他们挣到钱。"

### 2. Cross-analysis is where the real insight lives
Single-dimension stats are table stakes. Cross-tabulations reveal structural problems:
- Contract type × Education → reveals "high-input high-churn" populations
- Contract type × Age → reveals different retention dynamics per cohort
- Region × Time → reveals whether a spike is isolated or systemic

### 3. The "three judgments for executives" pattern
After all the data, distill to 3-4 top-level judgments that answer:
- Is this a structural problem or a cyclical one?
- Which population is most at risk?
- Where should we act first?

Phrase them as declarative judgments, not observations.
"判断一：代理合同人员离职率高是佣金竞争力问题，不是管理问题。"

### 4. Data tables first, charts second, prose third
The executive reads in this order: table → chart title → key finding → prose.
Make each layer self-sufficient so they can stop at any level and still get the message.

### 5. Root cause chains, not root cause bullets
Don't just list causes. Show the chain:
"前端考核只盯保费 → 销售人员以保费换账期 → 核保未做信用审查 → 应收在源头失控 → 催收无闭环"
This shows systemic thinking vs. blame allocation.

## Insurance-Specific Dimensions to Always Check

When analyzing personnel, operational, or compliance data:
- **Contract type** (代理合同 vs 劳动合同): fundamentally different incentive structures
- **Region/province concentration**: Shandong is Taishan's home market — anomalies there are existential
- **Education × contract type**: reveals whether the company is losing "cheap" or "expensive" people
- **Time trends within the period**: Q4 spikes often signal bonus-then-quit or year-end-clearout
- **Peer ranking position**: risk rating indicators are zero-sum — going up means someone else goes down

## Pitfalls

1. **Don't bury the data in prose.** Each dimension gets its own data table. Executives scan tables; they don't parse paragraphs for numbers.
2. **Don't propose actions without owners and dates.** "加强管理" is toxic. "人力资源部在2026Q1调整合同制人员佣金结构" is actionable.
3. **Don't confuse correlation with root cause.** "Q4 spike correlates with year-end review" is correlation. "Year-end review results triggered resignation" needs evidence.
4. **Don't skip the "why now" question.** Every finding should implicitly answer: did this just start, or has it been building? The time-trend chart is your best friend here.

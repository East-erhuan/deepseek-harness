---
name: feasibility-report
description: Write structured feasibility reports for product/project proposals — combining internal research, external market data, and industry benchmarks into executive-ready business cases. Tailored for insurance/fintech but adaptable to any domain.
---

# Feasibility Report Writing

## When to Use

Use this skill when the user needs:
- A feasibility study /可行性研究报告 for a product or project proposal
- A structured business case combining internal research, external market data, and industry benchmarks
- A pre-project decision document for executive review
- To answer "should we build this?" with data-driven analysis

**Trigger phrases**: "可行性报告", "可行性分析", "feasibility study", "项目可行性", "立项报告", "business case", "能不能做"

## Report Structure

The standard structure is nine sections. Adapt the weight of each section based on the project's nature (a compliance-heavy insurance project emphasizes Section 5; a pure software tool emphasizes Section 3).

```
1. Project Overview (项目概述)
   - Background, objectives, scope, MVP vs. future phases
2. Market Feasibility (市场可行性)
   - Industry landscape, user demand, competitive analysis, differentiation
3. Technical Feasibility (技术可行性)
   - Architecture, key tech choices, system integration, security
4. Economic Feasibility (经济可行性)
   - Investment estimate, operating costs, benefit forecast, ROI
5. Legal & Regulatory Feasibility (法律与合规可行性)
   - Regulatory framework, compliance requirements, legal risks
6. Organizational & Operational Feasibility (组织与运营可行性)
   - Team structure, rollout strategy, maintenance capability
7. Schedule Feasibility (进度可行性)
   - Phases, milestones, critical path, resource constraints
8. Risk Assessment (风险评估)
   - Risk matrix, mitigation strategies, monitoring mechanisms
9. Conclusions & Recommendations (综合结论与建议)
   - Summary matrix, go/no-go, prioritized next steps
```

## Data-Gathering Workflow

Feasibility reports must be data-driven. The workflow:

### Phase 1: Harvest Existing Materials
1. Check memory and session_search for prior research, reports, and analysis on the topic
2. Search the user's filesystem for relevant documents (.docx, .xlsx, .md)
3. Convert any .docx/.xlsx with markitdown for reading: `~/.hermes-docx-venv/bin/markitdown "path/to/file.docx"`
4. Read all gathered materials to extract data points

### Phase 2: Fill Data Gaps
For each section that lacks data, gather in parallel:
- **Market data**: delegate_task with web/search toolsets for industry reports, market size, trends
- **Regulatory data**: web_search for latest regulations, delegate_task for compliance analysis
- **Technical data**: research technology maturity, development cost benchmarks
- **Competitive data**: load competitive-market-research skill if competitive analysis is needed

### Phase 3: Write & Deliver
1. Write the full report in markdown to the user's default document path
2. After markdown is approved, generate a DOCX version for formal sharing
3. Use python-docx in `~/.hermes-docx-venv/` for DOCX generation

## Critical Principles

### Data Integrity
- **Every number must be traceable to a source.** Cite the source (survey N=1040, industry report name, App Store API date) alongside data points.
- **Distinguish exact data from estimates.** API data = exact; industry benchmarks = estimate; expert judgment = marked as such.
- **When data is unavailable, say so.** "基于行业基准的合理估算" is honest. Made-up numbers are not.

### Scenario Analysis for Financials
Always use three scenarios for economic analysis:
- Conservative (悲观): worst reasonable case
- Baseline (基准): most likely
- Optimistic (乐观): best reasonable case

Include a sensitivity analysis identifying which variable swings the outcome most.

### Executive-Friendly Formatting
- Lead each section with a one-sentence conclusion in bold
- Use comparison tables over prose for competitive/regulatory data
- End with a summary matrix (all dimensions in one table)
- Put the conclusion first: executives may only read sections 1 and 9

### Report Tone
- Authoritative but not promotional
- "可行" means conditions are met; "有条件可行" means conditions must be verified first
- Never oversell — call out uncertainties explicitly

**When recommending the lower-cost option over a more feature-rich alternative (排除法论证):**
- Structure the argument as "方案A投入大、风险高 → 方案B是务实之选" rather than "方案B功能最强"
- The core argument chain: existing user base → zero switching cost → lower dev cost → shorter timeline → faster payback → compliance path simpler → conclusion
- Address the "users want A but we chose B" contradiction head-on: users really want the outcome (unified entry, fast quoting, simple operation), not the specific platform
- Use a numbered comparison table with concrete savings (60% cost, 55% time, 5x ROI speed) rather than qualitative claims
- End with a phased commitment: "B first, reassess A later" — this de-escalates resistance without closing the door permanently

## Pitfalls

1. **Missing the internal data**: Users often have existing research (.docx surveys, .xlsx data) that they forget to mention. Always search the filesystem before asking.
2. **Generating fake data**: When industry data is unavailable via web_search, mark it as "需内部确认" rather than inventing numbers. The report's credibility depends on it.
3. **Over-indexing on one source**: Internal surveys tell you what users want; external market data tells you what's possible. Both are needed for a balanced assessment.
4. **Skipping the compliance section**: For regulated industries (insurance, finance, healthcare), the compliance section is not optional — it's often the section that decides go/no-go.
5. **Single-scenario ROI**: Presenting only one ROI number looks like cherry-picking. Always use three scenarios.
6. **File path drift**: Research reports may have moved from their original paths. Search broadly with search_files before assuming a file is lost. The user's default document path (check memory: `E:\HERMES DOC\` equivalent) is the most common location.

## Deliverable Checklist

After completing a feasibility report, confirm:
- [ ] All nine sections present (or explicitly scoped out with reason)
- [ ] Every quantitative claim has a cited source
- [ ] Economic analysis uses three scenarios + sensitivity
- [ ] Compliance section references specific regulations (not generic "we need to comply")
- [ ] Risk matrix includes project-specific risks (not just template risks)
- [ ] Conclusions section has a one-table summary
- [ ] Both .md and .docx versions saved to user's default path

## Insurance-Specific Notes

For insurance industry feasibility reports — **load `references/insurance-data-research.md`** when you need to research insurance company financials, solvency data, or industry statistics. This reference covers the complete insurance data research methodology: Tushare insurance queries (comp_type="3"), solvency report locations, NFRA access, and common pitfalls.

For insurance industry feasibility reports:
- The compliance section should reference specific regulations: 《互联网保险业务监管办法》, 《保险销售行为管理办法》, 《个人信息保护法》, 《数据安全法》
- Contract-based agents (合同制代理人) have unique needs: client data ownership anxiety, commission transparency, departure rules — these should be explicitly addressed
- Application store review requirements (金融许可证, ICP备案, 安全检测报告) are a real hurdle that should appear in the schedule and risk sections
- Internal survey data is gold: insurance sales teams are large enough for statistically significant surveys (N>500 yields Cronbach's α>0.9), and survey data is more persuasive to executives than consultant reports

### Insurance Product Clause Development

When the task involves insurance product clause development (条款开发), load `references/insurance-clause-research.md` for the full methodology. In brief:
1. Identify the legal basis (上位法) for each defined term
2. Search the China Insurance Association website (www.iachina.cn) for model clauses and peer product terms
3. Verify regulatory standards (JR/T 0083-2013 for disability assessment, etc.) with full citation details
4. Cross-reference the current standard vs. legacy standards — some in-force policies still use superseded standards
5. Provide three versions of clause text: standard, strict (with full exclusion list), and simplified (for marketing materials)

## Related Patterns

For **turning an approved 可研报告 into a 开发方案 (development plan) for leadership reporting**, load `references/dev-plan-from-feasibility.md`. Key rules: the dev plan answers "怎么做/多久/谁来做/怎么验收" (not "要不要做"); use the 9-section structure 目标→技术方案→功能模块→实施计划→组织→质量验收→预算→风险→请示事项; reuse the 可研's verified numbers verbatim (no new cost figures).

### Budget Estimation for Non-Technical Users

When the user is a business/insurance manager without IT dev experience, **do not just echo their cost numbers — build an independent bottom-up estimate and present the reasoning.** This user explicitly trusts a well-founded calculation over their own guess ("我更愿意相信你"). Core method:

1. **Two calibers, always separated**: 现金支出 (cash, each line item has a unit price) vs 资源投入 (resource, includes own-team labor opportunity cost). Leadership approves cash; resource range is reference context.
2. **Labor cost formula**: 人数 × 工期 × 全成本月薪. 全成本月薪 ≈ 到手工资 × 1.3–1.5 (social insurance + housing fund). Show the 精简3人 vs 标准5人 math so the range is explainable.
3. **Cash items must have unit prices**: 认证费、扩容费、存档费 per-seat fees — leadership will ask "这钱怎么算的".
4. **Sensitivity floors the argument**: even if benefits fall to 1/3 of forecast, low cash cost keeps ROI positive (e.g. 900万/10万 = 90x) — this survives the "效益不及预期" attack.
5. **Reporting strategy**: lead with the cash number (e.g. 10万/年, fully priceable); the resource range (e.g. 50–80万) is presented as reference whose elasticity comes from team sizing, not budget risk.
6. Deliver a separate 测算备忘 (calc memo) with per-line algorithms + anticipated leadership Q&A (领导追问应对).

For **auditing an existing feasibility report** — especially one whose recommended solution changed mid-draft (e.g. APP → 企业微信), which leaves contradictory schedule/payback/budget numbers and stale platform wording — load `references/report-logic-audit.md`. It contains the 6-class contradiction checklist (工期/回收期/预算残留/合规口径/平台名词/重复段落), the two-tier cost principle (现金预算 vs 资源总投入, with the user-confirmed 企微 10万/年 cash budget case), and the review deliverable format (P0/P1/P2 分级问题清单 → 用户确认口径 → 文字稿确认后再重写).

For backward-looking diagnostic reports (risk rating issues, personnel analysis, compliance gap assessments), see `references/operational-analysis-report.md` — a complementary pattern focused on "diagnose → remediate" rather than feasibility's "assess → decide."

For 调研报告 → 改进举措方案 (survey/diagnostic → improvement-measures proposal, e.g. sales back-office workload reduction), see `references/improvement-measures-plan.md` — the 明职责/强工具/优流程/配权限 four-dimension framework, MVP boundary discipline, quantified 触发线, and the "no scattered measures" rule.

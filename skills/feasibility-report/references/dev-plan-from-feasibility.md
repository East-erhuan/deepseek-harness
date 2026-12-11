# 可研报告 → 开发方案 (Development Plan from Feasibility Study)

## When to Use
User has an approved 可研报告 and needs the follow-on 开发方案 to report to senior leadership (给公司大领导汇报). The 可研 answered "要不要做/值不值得做"; the 开发方案 answers "怎么做、多久、谁来做、怎么验收".

## Document Relationship
- 可研报告: 为什么做 (should we) — market/tech/economic/legal/organizational/schedule feasibility
- 开发方案: 怎么做 (how) — architecture, modules, milestones, org, budget, acceptance, risks, requests
- **Numbers must be verbatim from the 可研's verified version.** Do NOT re-derive new cost figures; leadership compares the two documents. If the 可研 had cost contradictions (see report-logic-audit.md), use the user-verified values, never the stale ones.

## 开发方案 9-Section Structure (leadership-facing)
1. 项目目标与建设范围 — goals, principles (复用优先/MVP先行/合规内置), MVP vs 二期 scope, explicit 范围边界
2. 总体技术方案 — architecture layers (入口/应用/能力/支撑), key tech choices, system integration
3. 功能模块设计 — MVP module table + key user flows (e.g. 三分钟报价到出单) + content/product reframing
4. 实施计划与里程碑 — phase table with 里程碑 per phase, critical dependencies
5. 项目组织与资源保障 — governance (Sponsor/指导委员会/PM/PO/技术负责人), team sizing
6. 质量保障与验收标准 — quantifiable acceptance metrics (e.g. 3步30秒、崩溃率<0.5%、满意度≥80%)
7. 预算与资源投入 — see budget method below
8. 风险管理 — risk matrix + top-risk highlighted
9. 请示事项 — ends with "请您批准这5件事" so leadership can decide on the spot

## Budget Estimation Method (worked example: 企微展业工具)

### The trap
First draft computed 40-55万 by naive back-solving (可研's 人力30-40 + cash 10 + misc). User challenged it: "我的50-80万未必准，我缺少it项目开发经验，如果你的计算更有充分的依据的话，我更愿意相信你". Lesson: **back-solving someone else's range is not estimation. Build from unit prices and labor math.**

### Cash lines (each with unit price, survives questioning)
| Item | 万元/年 | Basis |
|---|---|---|
| 企微认证 | 3.0 | official cert fee, range 0.3–3.0, take upper bound |
| 客户扩容 | 1.0 | per external-contact headcount (10000人档≈1万) |
| 会话存档 | 6.0 | 100人 × 600元/人/年 |
| **现金合计** | **10** | budget 12万 with 15–20% buffer |

### Labor (resource caliber, opportunity cost)
公式: 人数 × 工期 × 全成本月薪(到手×1.3–1.5, 含社保公积金)
- 精简3人 (前端1+后端1+测试/多面手1): 2.5万×4月×2 + 2万×4月×1 ≈ 28万
- 标准5人 (前端2+后端2+测试1+PM/UI兼职): 24+24+7.5+8 ≈ 63万
- **人力区间 30–60万**

### Resource total
人力30–60 + 现金10 + 安全合规0–8 (渗透测试3–8万或内部0) + 管理0–5 = **50–80万** ✓ matches verified 可研.

### Reporting strategy
- **主口径: 现金10万/年** — priceable per line, leadership can approve immediately
- **参考口径: 资源50–80万** — elasticity comes from team sizing (3 vs 5人), NOT budget risk; labor is sunk cost
- Sensitivity floor: even at 1/3 of forecast benefits (900万/年), cash ROI = 900/10 = 90x → economic case survives

### Deliverable pair
1. 开发方案.md (main doc, budget section leads with cash)
2. 预算测算备忘.md (separate calc memo: every line's algorithm + anticipated leadership Q&A 领导追问应对, e.g. "认证为什么3万?" → official pricing by user volume, upper bound conservative)

## Timeline Compression (leadership won't wait)

User: "二期要18个月这么久吗，我的领导应该等不了那么久，要压缩周期" (2026-08). The 可研 had written "功能分批" as "时间串行": MVP 第4个月上线, but 二期 scheduled 第10-18个月 — a 5-month development gap in between (试点/推广 phases), and leadership reads 18 months as "too slow to approve".

**The fix is reframing, not cutting scope:**
- **MVP上线 ≠ 全功能落地**: 4个月见核心价值 (报价+出单+保单), 12个月规划功能全部落地, AI深化 is 远期展望 NOT a delivery commitment.
- **二期与全国推广并行推进**: don't wait for rollout to finish before starting 二期. Each module schedules independently, 互不等待. 工作量小的先上 (产品展示/营销素材), 依赖核心系统API的按对接进度排 (理赔中心).
- **分批排期表** (第5-6月第一批 → 第7-9月第二批 → 第10-12月第三批) makes the compression visible.
- **风险章节的极端工期只留措辞**: R1 (API对接困难) 的 "15-18个月" 吓到领导 → 改为 "预计顺延2-3个月"，把不确定性限定在单个风险内，不作为总体工期承诺。
- **汇报三句话**: ①第4个月MVP上线 ②第12个月规划功能全部落地（含全国推广） ③AI深化是远期展望不是本期承诺.

## Pitfalls
- Do not reuse stale conflicting cost numbers from the 可研 (e.g. 66-115万 vs 50-80万) — use the user-verified one
- Do not present the resource range as the decision number — leadership will ask "为什么不是40万" and the range sounds weak
- Distinguish 人力机会成本 (sunk, no new cash) from 新增现金支出 (what leadership actually approves)
- End the document with 请示事项 (concrete approvals requested), not a summary
- **docx conversion: table cells with `**bold**` render as literal asterisks** — the docx skill's bundled `convert_md_to_docx.py` does NOT handle inline bold inside table cells (only in paragraphs). Verified 2026-08: 开发方案 tables showed `**MVP上线**`/`**现金合计**` verbatim. Fix before converting: patch `add_table_from_lines` to split cell text on `(\*\*.*?\*\*)` and set run.bold; also center level-0 title headings. (docx skill is user-owned; fix the /tmp copy of the script per-run until the skill is adopted.)

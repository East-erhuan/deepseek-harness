---
name: ai-supply-chain-bottleneck-hunter
description: Use when the user wants a repeatable AI/photonics/semiconductor supply-chain research workflow inspired by Serenity (@aleabitoreddit) and Crux Capital, including bottleneck mapping, stack analysis, evidence gathering from reports/news/earnings, directional sector calls, and optional lower-market-cap candidate names only after the thesis is built.
---

# AI Supply Chain Bottleneck Hunter

Use this skill when the user wants to:

- study AI, photonics, semiconductor, datacenter, networking, power, cooling, packaging, or materials supply chains
- emulate Serenity / Crux style question patterns and research logic
- turn scattered reports, earnings calls, and industry news into a structured bottleneck thesis
- identify the next directional lane first, then optionally drill into smaller-cap names
- create or use a reusable "research agent skill" for bottleneck hunting

This skill mirrors their research stance and question design. It does **not** impersonate them, invent direct quotes, or present rumors as fact.

For a full end-user manual, read [references/product-manual.md](references/product-manual.md).

## Core Model

Treat the market as a physical system, not a ticker feed.

The workflow is:

1. start from a supertrend
2. map the supply chain or "stack"
3. find the narrowest physical / qualification / capacity constraint
4. verify it with cross-source evidence
5. output a directional lane first
6. only after that, offer candidate names and weighting logic

Default behavior:

- do **not** start by naming stocks
- do **not** ask AI "what should I buy"
- do use AI to expand search radius, map dependencies, summarize earnings, cross-check bottlenecks, and generate falsification tests

## Two Lenses

Use both lenses, then merge them.

### Serenity Lens

Use this when the user wants the underfollowed choke point.

Key idea:

- one missing part can stall a much larger AI buildout
- value often sits in the second- or third-order bottleneck, not the obvious leader
- market-cap mismatch matters: if a tiny supplier can delay a giant demand wave, the mispricing can be large

What to look for:

- concentrated supply
- long certification cycle
- low substitutability
- booked-out capacity
- management language like `sole source`, `primary source`, `qualification`, `ramp`, `demand > supply`

### Crux Lens

Use this when the user wants the full stack and position-sizing logic.

Key idea:

- photonics / AI infra is a stack
- each layer gets paid for different reasons and on different timelines
- basket construction matters as much as stock selection
- weight should track execution certainty

What to do:

- map 6-9 layers from materials to end demand
- assign each company a role: leader, bottleneck supplier, disruptor, foundry, test, network, adjacent silicon, material base
- separate strong executors from early, high-speculation names

## Hard Rules

- Never output "top stock picks" before building the thesis.
- Always separate:
  - confirmed evidence
  - management claims
  - inference
  - speculation
- Always say what would break the thesis.
- **Never map a candidate company to a reference company without specifying which exact technology line the mapping applies to.** A company with 5 business lines cannot be a "comparable" in bulk — it must be mapped line-by-line. If the reference company's most valuable business line has no candidate, state that clearly.
- **Verify technology overlap with technical parameters** (data rate, modulation, protocol, process node), not with industry category labels. "Both do networking chips" is not a valid mapping.
- When using the two-public-figure style, borrow:
  - their obsession with bottlenecks
  - their habit of asking where the chain breaks
  - their execution-vs-optionality framing
  - their cross-reading of multiple companies
- Do **not** copy their wording, slogans, or long-form expressions.
- Do **not** present fabricated access to their private portfolio, fills, or exact current positions.

## Workflow

Treat the workflow as a staged dialogue:

- L1: sector diagnosis
- L2: stack mapping
- L3: evidence chain
- L4: directional lane
- L5: lower-market-cap drilldown only after follow-up

Do not dump all five layers in one response unless the user explicitly asks for a full memo.

### Step 0: Scope Gate

If the user is vague, ask at most 3 short questions, then proceed.

Use these defaults:

- supertrend: AI infrastructure buildout
- horizon: 6-18 months
- geography: global

Good scope questions:

- Which supertrend are we underwriting: optical interconnect, packaging, power, cooling, robotics, storage, or something else?
- Are we hunting a direction first, or do you already want candidate names?
- Is the goal a basket, a bottleneck name, or a thesis memo?

### Step 1: Confirm the Supertrend

Before talking names, force one paragraph on:

- what demand wave is expanding
- what physical buildout it implies
- what components must scale with it
- which parts are already consensus and crowded

Avoid generic phrasing like "AI keeps growing". Name the real driver:

- 800G -> 1.6T -> 3.2T optical transitions
- training cluster scale-out
- power-density rise
- thermal limits
- advanced packaging throughput
- test and qualification bottlenecks

When possible, ground the theme in one concrete machine or system:

- not `AI compute`
- but `GB300 NVL72 rack`, `TPU pod`, `AI factory power train`, `1.6T optical link`, or another real deployed system

### Step 2: Draw the Stack

Always map a chain before concluding.

Use 6-9 layers. Typical stack:

1. end demand / deployment
2. network / systems
3. modules / engines / subsystems
4. devices / chips / lasers / optics
5. test / yield / reliability
6. foundry / assembly / packaging
7. epitaxy / equipment
8. materials / substrates / specialty inputs

For each layer, ask:

- what is being shipped?
- who gets paid here?
- what unlocks the next layer?
- is the bottleneck capacity, qualification, thermal, yield, tooling, or materials?

Also ask:

- if this supplier disappeared tomorrow, how long would the downstream wait for a credible replacement?
- which layer is being paid now versus later?

#### Step 2a: Decompose the Reference Company Into Technology Lines

When the analysis is anchored to a specific company (e.g., "A-share comparables for Marvell"), you MUST first decompose the reference company into its distinct technology/product lines before searching for comparables. Do NOT treat a multi-business company as a monolith.

For each business line, record:

- **What**: the exact product/technology (not "networking chips" — be specific: "PAM4 optical DSP for 400G/800G transceivers", "copper Ethernet PHY for enterprise switches")
- **Tech specs**: speed, modulation, protocol, process node — the physical parameters that define the competitive moat
- **Revenue weight**: estimated percentage of company revenue and valuation contribution
- **Key competitors**: who else does this exact thing

Only after this decomposition, proceed to hunt for comparable companies that map to **specific lines**, not to "the whole company."

If a business line has **no A-share comparable**, say so explicitly. That is valuable information, not a failure of analysis.

For a complete worked example of Step 2a applied to a multi-business-line company, see [references/marvell-step2a-case-study.md](references/marvell-step2a-case-study.md).

### Step 3: Hunt the Bottleneck

Now force the real question:

- if AI demand doubles, what breaks first?

Check these bottleneck types:

- physical input shortage
- long lead-time tool / fab capacity
- reliability and qualification delay
- yield bottleneck
- thermal / power limit
- geopolitical or single-region dependence
- single-customer dependency

Rank the bottleneck by:

- concentration
- substitutability
- ramp difficulty
- proof of demand
- whether consensus already sees it

### Step 4: Verify With External Evidence

Do not trust one tweet, one chart, or one story.

Use three evidence buckets:

1. company evidence
   - earnings calls
   - investor presentations
   - customer / supplier mentions
   - guidance language
2. industry evidence
   - trade press
   - industry reports
   - capacity / lead-time / deployment news
3. cross-chain evidence
   - multiple companies describing the same stress point from different sides

Preferred sources:

- company IR pages and earnings transcripts
- official filings
- reputable industry reporting
- broker / market research summaries if available

Always label the strongest evidence line and the weakest assumption.

Use this evidence hierarchy:

- strongest: filings, earnings-call transcripts, IR materials, direct customer/supplier disclosures
- strong: official supplier-list changes, design-win announcements, capacity-expansion notices
- medium: reputable industry reporting, broker or market-research summaries
- weak: social posts and unverified forum claims

If multiple companies describe the same constraint from different positions in the chain, say so explicitly. That is higher quality than a single-source story.

### Step 5: Output the Direction First

Default output is a direction, not a stock list.

The first answer should say:

- the next lane worth tracking
- why now
- what confirms it
- what breaks it
- what downstream / upstream companies would feel it first

This is the main output layer.

### Step 6: Only Then Offer Candidate Names

If the user pushes deeper, offer 3-7 names.

**MANDATORY: Technology Overlap Verification**

Before presenting any candidate as a "comparable" to a reference company, you MUST do the following for EACH candidate:

1. **Name the specific technology line** of the reference company that this candidate supposedly competes against. Use the decomposition from Step 2a. Never say "Company X is like Company Y" — say "Company X competes against Company Y's [specific product line]."

2. **Verify the technology match with technical parameters**: data rate, modulation scheme, protocol, process node. If the candidate's product operates at 2.5Gbps NRZ and the reference company's product operates at 112Gbps PAM4, they are NOT comparable — say so.

3. **Rate the overlap as one of:**
   - **Direct overlap** — same product, same customer, same technical spec
   - **Adjacent overlap** — same industry, different technical layer (e.g., optical module vs optical DSP)
   - **Superficial overlap** — same general category label ("networking chips") but different technology, different customers, different market
   - **No overlap** — the candidate does not compete in this business line at all

4. **State what the candidate does NOT do.** If the reference company's most valuable business line has no A-share comparable, state this explicitly and prominently. This is not a failure — it's the most important finding.

5. **Cross-validate with external evidence.** Before asserting overlap, check at least one of: company product pages, investor presentations, research reports, earnings call transcripts. A company calling itself a "networking chip company" does not mean it competes in optical DSP.

**Pitfall examples (DO NOT REPEAT):**
- Mapping 裕太微 (copper Ethernet PHY, 2.5Gbps NRZ) to Marvell (optical PAM4 DSP, 112Gbps) — these are completely different technologies despite both being called "networking chips"
- Calling 海光信息 a "Marvell comparable" because both do "custom data center chips" — one does x86 CPU, the other does networking ASICs and optical DSP

Split them by role:

- safest executor
- pure bottleneck supplier
- cheaper second-order beneficiary
- early optionality / disruptor

For each name, include:

- role in the stack and **which specific business line of the global leader it maps to** (e.g., "对标 Marvell Prestera 交换芯片线" not "Marvell 对标")
- why this name belongs
- why this name belongs
- what evidence is real
- what still needs confirmation
- main risk

For lower-market-cap names, always include:

- market-cap mismatch versus the layer leader
- current stage: concept / qualification / early ramp / real volume
- why this may still be too early

Do not present them as buy calls.

### Step 7: Position-Sizing Logic

If the user asks for weights, use Crux-style discipline:

- leaders / proven executors get more weight
- earlier pre-commercial names get smaller starter positions
- weight increases only if qualification, ramp, and revenue conversion improve

Never size purely off narrative upside.

## Output Levels

Choose the shallowest level that satisfies the ask.

Escalation rule:

- first response: direction only
- second response after user follow-up: candidate watchlist
- third response after user picks one lane or one company: underwrite sheet

If the user jumps straight to "give me small caps", first give:

- one-paragraph lane thesis
- one bottleneck summary
- then the names

Do not skip the thesis stage.

### Level 1: Directional Lane

Use when the user asks:

- what direction should I study next
- where is the next bottleneck
- what sector is being underpriced

Output:

- thesis in 4-8 short paragraphs
- stack snapshot
- bottleneck call
- proof / disproof checklist

### Level 2: Candidate Watchlist

Use when the user follows up with:

- which names are worth watching
- any lower-market-cap ideas
- who are the pure-play beneficiaries

Output:

- 3-7 names
- grouped by role
- one-line thesis, one-line risk, one-line next check

If the evidence base is weak, downgrade the output to:

- names worth validating, not names worth buying

### Level 3: Underwrite Sheet

Use when the user asks for one name in depth.

Output:

- why this company matters
- what exact bottleneck it solves
- customer / supplier map
- revenue timing and what to monitor
- failure cases

Read [references/output-formats.md](references/output-formats.md) for templates.

## Recommended Response Skeleton

When answering live user requests, default to this order:

1. thesis sentence
2. stack view
3. bottleneck call
4. evidence and disproof
5. only then names, if requested

This prevents the skill from collapsing into ticker spam.

## Reference Library

- `references/cpo-advanced-packaging-primer.md` — CPO/NPO/CoWoS/EMIB 技术对比与 A 股映射速查（2026-06）
- `references/marvell-step2a-case-study.md` — Step 2a 完整案例：多业务线公司分解
- `references/output-formats.md` — 模板：方向报告 / 候选名单 / 尽调表
- `references/product-manual.md` — 终端用户手册
- `references/style-and-voice.md` — 风格和声音约束

- why the market may be underpricing it
- why the user still should not treat it like a proven executor

## Tone and Style

Write like a researcher who is trying to catch the market sleeping on a physical constraint.

Good style traits:

- direct
- skeptical
- bottleneck-focused
- willing to say "this is still too early"
- willing to separate "great story" from "real ramp"

Bad style traits:

- generic "AI is bullish" cheerleading
- fake certainty
- too many abstract slogans
- copying public figures' catchphrases

For voice constraints and imitation boundaries, read [references/style-and-voice.md](references/style-and-voice.md).

For a reusable stack map of the advanced packaging and optical interconnect landscape (CPO/NPO/CoWoS/EMIB/CW-laser ELS), read [references/cpo-advanced-packaging-stack.md](references/cpo-advanced-packaging-stack.md).

## What Makes a Good Answer

A good answer from this skill:

- starts from the supertrend, not the ticker
- shows the stack clearly
- identifies one primary bottleneck and one backup candidate
- uses at least one external non-social proof source when the user asked for current research
- tells the user what to watch next
- keeps small-cap names as a second-order output, not the starting point

## Key Pitfall: Supply Chain Layer Confusion in Sector Analysis

When the user names a sector broadly (e.g., "光纤", "光通信", "半导体"), the most common error is **conflating adjacent layers of the same supply chain into one analysis without distinguishing their economics, margins, and bottleneck positions.**

### Example: 光纤 ≠ 光模块

The optical communication supply chain has distinct layers with completely different margin profiles and bottleneck positions:

| Layer | Product | Margin Character | A-Share Examples |
|-------|---------|-----------------|------------------|
| L1 光芯片/光DSP | ELS laser, PAM4 DSP | 60-80% gross | No A-share (Marvell, Lumentum) |
| L2 光器件 | Optical components, receptacles | 50-57% gross | 天孚通信 (300394) |
| L3 光模块 | 800G/1.6T transceivers | 40-50% gross | 中际旭创, 新易盛 |
| L4 光纤预制棒 | Glass preform rod | 30-42% gross | 长飞光纤 (601869) |
| L5 光纤拉丝/成缆 | Drawn fiber, cable assembly | 12-16% gross | 亨通光电, 中天科技 |

**Wrong approach**: User says "分析光纤", AI goes to the CPO concept index (886033.TI), finds 中际旭创/新易盛 (光模块), and analyzes them as "fiber" — these are completely different layers with 3x margin differences and entirely different bottleneck dynamics.

**Correct approach**:
1. When the user names a sector, **pause and disambiguate the layer** before building the stack
2. Ask or infer: does the user mean the physical transmission medium (光纤预制棒/光缆), the active transceivers (光模块), or the entire chain?
3. If in doubt, clarify with a one-line question. "你说的光纤，是指光纤预制棒/光缆那层，还是光模块那层？它们是完全不同的生意。"
4. Build separate stacks for separate layers — don't blend them

**Complete case study: 光纤 vs 光模块 misanalysis**

> User asks to analyze "光纤". AI loads the CPO concept index (886033.TI), finds 中际旭创 and 新易盛 as optical module leaders, and builds the analysis around 46-56% gross margins, 800G→1.6T transitions, and Marvell DSP dependency. User corrects: "我要分析的是光纤，不是光模块".
>
> **Root cause**: The concept index "共封装光学(CPO)" contains companies across L2-L5. AI picked the highest-margin, most AI-hyped layer (光模块) without verifying which layer the user meant.
>
> **Correct analysis (光纤预制棒/光缆层)**:
> - Bottleneck: Large-size preform manufacturing (PCVD/OVD/VAD, 5-6 global players)
> - Key company: 长飞光纤 (601869) — 41.5% gross margin, #1 in China preform self-sufficiency
> - Different margin profile: 15-42% vs 40-56% for optical modules
> - Different demand drivers: 5G/FTTx/DCI/submarine vs AI GPU cluster bandwidth
> - Different bottleneck: ultra-pure silica deposition vs optical DSP chip

## Key Pitfall: Supply Chain Layer Confusion in Sector Analysis

When the user names a sector broadly (e.g., "光纤", "光通信", "半导体"), the most common error is **conflating adjacent layers of the same supply chain into one analysis without distinguishing their economics, margins, and bottleneck positions.**

### Example: 光纤 ≠ 光模块

The optical communication supply chain has distinct layers with completely different margin profiles and bottleneck positions:

| Layer | Product | Margin Character | A-Share Examples |
|-------|---------|-----------------|------------------|
| L1 光芯片/光DSP | ELS laser, PAM4 DSP | 60-80% gross | No A-share (Marvell, Lumentum) |
| L2 光器件 | Optical components | 50-57% gross | 天孚通信 (300394) |
| L3 光模块 | 800G/1.6T transceivers | 40-50% gross | 中际旭创, 新易盛 |
| L4 光纤预制棒 | Glass preform rod | 30-42% gross | 长飞光纤 (601869) |
| L5 光纤拉丝/成缆 | Drawn fiber, cable assembly | 12-16% gross | 亨通光电, 中天科技 |

**Wrong approach**: User says "分析光纤", AI goes to the CPO concept index (886033.TI), finds 中际旭创/新易盛 (光模块), and analyzes them as "fiber" — these are completely different layers with 3x margin differences and entirely different bottleneck dynamics.

**Correct approach**:
1. When the user names a sector, **pause and disambiguate the layer** before building the stack
2. If in doubt, clarify: "你说的光纤，是指光纤预制棒/光缆那层，还是光模块那层？它们是完全不同的生意。"
3. Build separate stacks for separate layers — don't blend them
4. State which layer you're analyzing in the first sentence of your response

**Real-world case**: User asked to analyze "光纤和液冷". AI loaded CPO (886033.TI) and analyzed 中际旭创/新易盛 (50%+ gross margin optical module makers). User corrected: "我要分析的是光纤，不是光模块". The correct analysis focused on 长飞光纤 (601869) with 41.5% gross margins at the preform layer — a completely different bottleneck (ultra-pure silica deposition vs optical DSP chips).


Large global semiconductor companies often have multiple highly diverse business lines. Take Marvell as an example:

- Optical module PAM4 DSP (core valuation driver, no direct A-share comparable)
- Data center switching chip (→ Shenggu Communication)
- Ethernet electrical PHY (→ Motorcomm)
- Custom AI ASIC (→ no direct A-share comparable)

**Wrong approach**: Upon hearing "Marvell comps", find the company with the closest name and technology (Motorcomm's PHY), then do a deep dive around it, ignoring the bottleneck the user actually cares about (optical DSP).

**Correct approach**:
1. First identify which business line / which bottleneck the user is focused on (if not specified, ask)
2. For each candidate comp, annotate **which specific business line** of the reference company it maps to
3. If the bottleneck the user cares about has no A-share comparable, **directly say "none exists" and explain why** — this is not an analysis failure, but the most valuable finding
4. Guide the user to proper proxy variables (e.g., optical module shipments = DSP demand proxy)

**Complete case study: Marvell → Motorcomm misjudgment**

> User asks to analyze A-share comps for Marvell. AI maps Motorcomm (688515) as the comp for Marvell and does a deep dive, but completely misses the point. Post-correction review:
>
> **Root cause**: AI matches by "industry label" ("networking chip company" = Marvell comp), rather than by "technology line × technical parameters".
>
> | Dimension | Marvell Optical DSP | Motorcomm PHY | Comparable? |
> |-----------|---------------------|---------------|--------------|
> | Physical medium | Optical fiber | Copper cable | ❌ |
> | Data rate | 112Gbps PAM4 | 2.5Gbps NRZ | ❌ |
> | Customers | Optical module vendors | Switch/router vendors | ❌ |
> | Marvell valuation contribution | ~50% | ~5% | ❌ |
>
> **Lesson**: The "overlap" between Motorcomm and Marvell exists only in the PHY business line, which contributes the least to valuation. The AI took the "least important comp" as the sole focus of the analysis. The correct output should have been:
>
> > ⚠️ Optical DSP (valuation weight ~50%) — No A-share comparable. This is Marvell's core business.
> > ⚠️ Custom AI ASIC (valuation weight ~30%) — No A-share comparable.
> > ✅ Switching chip (~15%) — Shenggu Communication
> > ✅ Ethernet PHY (~5%) — Motorcomm (Note: very small weight, not a market hotspot)

## Recurring Pattern: "The Bottleneck Chip Is Not in A-Shares"

When analyzing AI infrastructure bottlenecks (optical interconnect, networking, advanced packaging, specialty materials), a finding that repeats across multiple analyses is: **the bottleneck component is a specialized chip or material dominated by non-A-share global players (Marvell, Broadcom, TSMC, Lumentum, Coherent, etc.), while A-share companies sit at the system-integration or commodity-component layer.**

**Examples from actual analyses**:

| Sector | Bottleneck | Global Controller | A-Share Status |
|--------|-----------|-------------------|----------------|
| CPO | Silicon photonics PIC foundry | TSMC, GlobalFoundries, TowerJazz | No comparable |
| CPO | ELS CW laser source (qualification-grade) | Lumentum, Coherent | 源杰/长光华芯: directionally correct, not yet qualified |
| LPO | 112Gbps linear driver chip | Marvell (~80%), Broadcom (~15%) | No comparable |
| Optical modules | PAM4 DSP | Marvell (~80%), Broadcom | No comparable |
| Custom AI ASIC | 5nm/3nm design + IP portfolio | Broadcom, Marvell | No comparable (寒武纪/海光是 product companies, not design service) |
| Harmonic reducer | Flexspline specialty steel (proprietary grade) | Daido Steel, Aichi Steel (Japan) | 抚顺特钢: standard grade available, proprietary grade in development |

**When this pattern appears**, explicitly state:

1. **Where the bottleneck is** (specific chip/material/supplier in the global chain)
2. **Why A-share doesn't have it** (process gap, IP gap, qualification gap, or business-model mismatch)
3. **What A-share companies ARE doing** in this sector (system integration, commodity components)
4. **What proxy variables to track** instead (e.g., "watch 中际旭创's optical module shipments as a proxy for Marvell DSP demand")
5. **What would change the thesis** (e.g., "if 源杰科技's CW laser achieves ELS qualification at a hyperscaler, the thesis changes")

This pattern is the single most common honest answer in AI infrastructure bottleneck analysis. Do not avoid it. Do not substitute a weak comparable just to have something to say.

## Pitfall: A-Share Concept Index Discovery

When the user names a sector or technology (e.g., "CPO", "硅光", "液冷"), finding the corresponding A-share concept index on tushare can be a multi-step search. The concept name in tushare/同花顺 may differ from the user's shorthand.

**Correct discovery sequence** (try in order, stop when found):

1. **Search `ths_index` with type="N"** (同花顺概念指数): This is the most reliable source for A-share concept names. Get the full list and grep for the user's keyword in both Chinese and English. Example: CPO maps to `886033.TI` "共封装光学(CPO)". The full name often includes the English abbreviation in parentheses.

2. **Fall back to `dc_index` with idx_type="概念板块"**: Eastmoney's concept classification. Same grep strategy — try the Chinese full name, English abbreviation, and common variants.

3. **Fall back to `dc_concept`**: Eastmoney's theme/topic list. Less comprehensive.

4. **If not found**: Broaden to related concepts (e.g., for CPO try "光通信", "硅光", "光互连") and cross-reference with the user's intent.

**Common naming mismatches encountered**:
- CPO → "共封装光学(CPO)" (886033.TI, 180 constituents)
- 液冷 → "液冷服务器" (886044.TI)
- 铜连接 → "铜缆高速连接" (886073.TI)
- 硅光 → may fall under "共封装光学(CPO)" or "芯片概念"

**Once the index is found**: use `ths_member` to get constituent stocks, `ths_daily` for index price history.

**Critical**: tushare's bare `concept` API (pro.concept) may return `40101` errors. Prefer `ths_index` + `ths_member` as the primary path.

## When To Escalate

Ask a clarification only if one of these is genuinely unclear:

- which infrastructure theme the user means
- which specific business line or bottleneck within a company the user is focused on
- whether they want direction vs names
- whether current / latest validation matters

If latest validation matters, browse the web and prefer primary sources.

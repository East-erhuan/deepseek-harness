# Semiconductor Supply Chain — China Bottleneck & Stock Mapping

> Condensed reference for semiconductor industry chain analysis.  
> Use when the user asks about semiconductor supply-demand contradictions, 卡脖子 bottlenecks, or A-share investment mapping.
> **Absorbed from `semiconductor-supply-chain-research` (archived).**

---

## Structured Research Workflow

When the user asks for a full semiconductor supply chain analysis, follow this phased approach:

### Phase 1: Supply Chain Mapping (产业链全景)

Map the full semiconductor supply chain into tiers:

```
上游设计支撑: EDA → IP核 → 指令集架构
中游A 芯片设计: CPU/GPU, 存储, MCU/SoC, CIS/射频
中游B 制造设备: 光刻机, 刻蚀, 薄膜沉积, 检测量测, 清洗, CMP, 离子注入, 涂胶显影
中游C 材料: 大硅片, 光刻胶, 电子特气, CMP材料, 靶材, 湿化学品, 前驱体
下游A 晶圆制造: 先进制程(14nm-), 成熟制程(28nm+), 特色工艺
下游B 封装测试: 传统封装, 先进封装(CoWoS/Chiplet/3D)
延伸: 第三代半导体(SiC/GaN), HBM, Chiplet
```

### Phase 2: Contradiction Quantification (矛盾量化)

For each supply chain segment, quantify:
1. 国产化率 — percentage of domestic supply
2. 供需缺口趋势 — widening, stable, or narrowing
3. 突破时间线 — estimated years to meaningful domestic substitution
4. 技术差距 — generations behind global leader
5. A股核心标的 — primary listed company in this segment

### Phase 3: Data Integration

Cross-reference with:
- Tushare `daily` for price trends and MA positioning
- Tushare `fina_indicator` for financial quality (ROE, margins, growth)
- Tushare `moneyflow` for institutional flow patterns
- Web search for latest policy updates and industry news

---

## Severity Classification Rubric

Apply globally across all supply chain segments below:

| Level | Label | Criteria |
|-------|-------|----------|
| 🔴🔴🔴🔴🔴 | 致命 | 国产化率≈0%, 10年+突破, 决定产业天花板 |
| 🔴🔴🔴🔴 | 极严重 | 国产化率<5%, 5年+突破, 供需缺口巨大 |
| 🔴🔴🔴 | 严重 | 国产化率<10%, 3-5年突破 |
| 🟡 | 中等 | 国产化率15-30%, 2-3年突破 |
| 🟢 | 已突破 | 国产化率>30%, 差距缩小中 |

---

## Supply Chain Tiers & Bottleneck Ratings

### 1. EDA Tools

| Metric | Value |
|--------|-------|
| Localization rate | <5% (mature nodes only) |
| Global monopoly | Synopsys + Cadence + Siemens EDA >95% |
| Bottleneck rating | 🔴🔴🔴 |
| Breakthrough timeline | 5-10y for advanced nodes |

| Company | Code | Notes |
|---------|------|-------|
| 华大九天 | 301269 | Only listed EDA platform, full-flow analog IC |
| 概伦电子 | 688206 | SPICE simulation, device modeling |
| 广立微 | 301095 | Yield management, test chip |

### 2. IP Cores & ISA

| Metric | Value |
|--------|-------|
| Localization rate | <8% (mainly interface IP) |
| Global monopoly | ARM >95% mobile CPU IP |
| Bottleneck rating | 🟡 |

| Company | Code | Notes |
|---------|------|-------|
| 芯原股份 | 688521 | One-stop design service + IP, UCIe chiplet |
| 国芯科技 | 688262 | Embedded CPU IP, RISC-V |

### 3. Chip Design (Fabless)

#### AI Chips / GPUs — Verified Competitive Tiers

| Tier | Company | Code | Core Strength | Weakness |
|------|---------|------|---------------|----------|
| 1 | 海光信息 | 688041 | DCU compatible with ROCm ecosystem; 100B+ revenue | x86 binds to AMD license |
| 1 | 寒武纪 | 688256 | Siyuan series; cloud+edge+terminal AI full coverage | Profitability unproven |
| 3 | 景嘉微 | 300474 | Military embedded display GPU only | NOT an AI compute chip; architecture for graphics, not ML |

**Unlisted leaders (stronger tech)**: 摩尔线程, 壁仞科技, 燧原科技

#### Storage Chips

| Company | Code | Product | Status |
|---------|------|---------|--------|
| 兆易创新 | 603986 | NOR Flash + MCU + DRAM (agent) | DRAM design relies on foundry |
| 北京君正 | 300223 | DRAM (acquired ISSI) | Stuck at DDR3/LPDDR4 |
| 东芯股份 | 688110 | NAND/NOR Flash | SLC NAND domestic substitution |

> ⚠️ DRAM: Samsung + SK Hynix + Micron >95%. CXMT 17nm DRAM in production but 2 generations behind. HBM completely absent domestically.

### 4. Semiconductor Equipment — HARDEST BOTTLENECK

| Equipment Type | Market Share | Localization Rate | Domestic Leader | Intl Leader | Tech Gap | Gap Trend |
|---------------|-------------|-------------------|-----------------|-------------|----------|-----------|
| **Lithography** | ~24% | **≈0%** (advanced) | SMEE (unlisted) | ASML | 🔴 10-15y | 📈📈📈 Widening |
| **Etch** | ~20% | ~20% | 中微公司(688012) | Lam Research | 🟡 2-3y | 📈 Growing demand |
| **Thin Film Deposition** | ~12% | ~15% | 北方华创(002371), 拓荆科技(688072) | Applied Materials | 🟡 2-3y | 📈 Expansion demand |
| **Inspection/Metrology** | ~13% | <10% | 中科飞测(688361), 精测电子(300567) | KLA, Onto | 🔴 5y+ | 📈 Starting from zero |
| **Wafer Cleaning** | ~7% | ~25% | 盛美上海(688082), 至纯科技(603690) | SCREEN, TEL | 🟢 1-2y | → Gap narrowing |
| **CMP Equipment** | ~3% | ~15% | 华海清科(688120) | Applied Materials | 🟡 2-3y | 📈 Accelerating |
| **Ion Implantation** | ~5% | **<5%** | 万业企业(600641)凯世通 | Axcelis, AMAT | 🔴 5y+ | 📈📈 Near-blank |
| **Track (Coat/Develop)** | ~4% | ~15% | 芯源微(688037) | TEL | 🟡 3-4y | 📈 Catching up |

#### Lithography Detail

| Tier | Capability | Who Has It | China Status |
|------|-----------|-----------|-------------|
| EUV | 5nm/3nm/2nm | ASML only, banned for China | **Zero. No alternative.** |
| DUV Immersion (advanced) | 7nm/14nm/28nm (NXT:2000i+) | ASML, restricted since 2023 | SMIC uses older DUV for 7nm via multi-patterning — low yield, high cost (3-5x TSMC EUV) |
| DUV Dry | 90nm/55nm | SMEE SSX600 | Available for mature nodes |
| 28nm Immersion (domestic) | 28nm | SMEE rumored | No public timeline confirmed |

### 5. Semiconductor Materials

| Material | Market | Localization Rate | Domestic Leader | Japan Monopoly | Gap Trend |
|----------|--------|-------------------|-----------------|----------------|-----------|
| **12" Silicon Wafer** | ~$12B | ~10% | 沪硅产业(688126), 立昂微(605358), TCL中环(002129) | ShinEtsu+SUMCO >55% | 📈📈 Demand ~5.5M wafers/mo, supply <0.5M |
| **ArF Photoresist** | ~$1.2B | **≈5%** | 彤程新材(603650), 南大光电(300346) | JSR+TOK+ShinEtsu >90% | 📈📈📈 Just passing validation |
| **KrF Photoresist** | ~$0.8B | ~30% | 晶瑞电材(300655), 上海新阳(300236) | TOK+ShinEtsu >60% | 📈 Substituting |
| **Electronic Specialty Gas** | ~$5B | ~30% | 华特气体(688268), 金宏气体(688106) | Taiyo Nippon >20% | 🟡 Partial breakthrough |
| **CMP Slurry** | ~$2B | ~30% | 安集科技(688019) | Cabot >30% | 🟡 Below 14nm still needed |
| **CMP Pad** | ~$1B | ~20% | 鼎龙股份(300054) | Dow >70% | 📈 Breaking through |
| **Sputtering Target** | ~$1.5B | ~40% | 江丰电子(300666), 有研新材(600206) | JX Nippon+Tosoh >40% | 🟢 5nm targets achieved |
| **Precursor** | ~$1.5B | ~15% | 雅克科技(002409), 南大光电(300346) | Merck+SK >50% | 📈 HBM precursor high growth |
| **Wet Chemicals** | ~$2B | ~35% | 江化微(603078), 晶瑞电材(300655) | - | 🟢 Steady progress |

### 6. Wafer Fabrication (Foundry)

| Company | Code | Node Capability | Status | Core Contradiction |
|---------|------|----------------|--------|-------------------|
| **SMIC** | 688981 | 14nm mass prod / 7nm trial (DUV multi-patterning) | Mature nodes full, advanced severely limited | 🔴 Equipment ban locks ceiling; 7nm yield/cost far inferior to TSMC |
| **Hua Hong** | 688347 | 65nm-28nm specialty (BCD/CIS/Power) | 12" line under construction | 🟡 Specialty demand stable |
| **Nexchip** | 688249 | 55nm-150nm panel driver IC | Utilization fluctuating | 🟢 Niche mature node |

> ⚠️ **Critical insight**: This is a *structural* contradiction — mature nodes (28nm+) risk overcapacity by 2026-2027, while advanced nodes (<14nm) face extreme shortage. Not simple supply-demand; it's *mismatch*.

### 7. Packaging & Testing (OSAT)

#### Traditional Packaging: Mature, not a bottleneck

Top 3 Chinese OSAT companies are global top-10: 长电科技(600584), 通富微电(002156), 华天科技(002185).

#### Advanced Packaging (CoWoS/Chiplet) — NEW bottleneck

| Metric | Global | China | Gap Trend |
|--------|--------|-------|-----------|
| CoWoS capacity | TSMC >90%, ~45K wafers/mo (2025E) | JCET has limited capability | 📈📈📈 Gap >60% |
| HBM packaging | SK Hynix / Samsung monopoly | JCET/TFME have TSV but no HBM mass prod | 📈📈 Nearly 100% import |
| Chiplet design | AMD/Intel/NVIDIA leading | VeriSilicon(688521) UCIe layout | 🟡 Catching up |
| 2.5D/3D | TSMC CoWoS/InFO | JCET XDFOI, TFME | 📈 Tech reserve, capacity insufficient |

**Key A-share advanced packaging stocks**:

| Company | Code | Core Capability | Market Cap | Revenue | Key Client | Elasticity Logic |
|---------|------|----------------|-----------|---------|-----------|-----------------|
| **长电科技** | 600584 | Fan-out/SiP/2.5D/3D/Chiplet full stack | ~597B | ~360B | HiSilicon/Qualcomm/Broadcom | Only Chiplet leader in China |
| **通富微电** | 002156 | FCBGA/Chiplet/2.5D | ~372B | ~239B | AMD >50% | Sole AMD MI300 packaging |
| **华天科技** | 002185 | TSV/CIS/Fan-out | ~295B | ~145B | Huawei/HiSilicon/Goke | CIS packaging expert |
| **晶方科技** | 603005 | WLCSP/TSV | ~181B | ~11B | WillSemi/Sony/Samsung | High-margin CIS niche leader |
| **甬矽电子** | 688362 | SiP/FC/Bumping | ~110B | ~36B | Ramp-up phase | Fastest revenue growth +51% |

### 8. HBM Industry Chain (Emerging)

| Segment | Key A-share Stocks |
|---------|-------------------|
| **Equipment** | 中微公司(688012) TSV etch, 北方华创(002371) advanced packaging equipment, 长川科技(300604) test handler |
| **Materials** | **雅克科技(002409)** HBM precursor ⭐ (only A-share material stock in SK Hynix supply chain), 华海诚科(688535) EMC |
| **Packaging** | 长电科技(600584) 2.5D/3D TSV, 通富微电(002156) 2.5D, 太极实业(600667) SK Hynix JV |
| **Storage Chips** | 兆易创新(603986) DRAM design, 北京君正(300223) automotive DRAM |
| **Distribution** | 香农芯创(300475) SK Hynix distributor |

### 9. Wide Bandgap Semiconductors (SiC/GaN)

| Company | Code | Focus |
|---------|------|-------|
| 三安光电 | 600703 | SiC substrate + epitaxy + device |
| 天岳先进 | 688234 | SiC substrate, 8" in development |
| 天科合达 | (unlisted) | SiC substrate leader |

---

## Investment Priority Ranking

Use this multi-strategy framework when the user asks for ranked semiconductor investment recommendations:

| Tier | Strategy | Criteria | Typical Segments |
|------|----------|----------|-----------------|
| **S级 (核心配置)** | Long-term hold | Strongest sector positioning + financial quality + deterministic substitution | SMIC, Naura, AMEC, JCET |
| **A级 (弹性最大)** | Swing/B2 pullback entries | Sharpest supply-demand contradiction, widest gap, highest policy momentum | Si wafer, ArF photoresist, inspection equipment |
| **B级 (结构性机会)** | Event-catalyst trades | Specific catalysts, niche breakthroughs, capacity milestones | CMP pad, precursor, ion implanter |
| **C级 (防御/观察)** | Monitor only | Mature substitution or high outcome uncertainty | Wet chemicals, mature OSAT |

For each stock, specify: recommended strategy, entry logic, risk flags, key catalyst dates.

### Tier 1: Hardest bottleneck, strongest policy-driven substitution

| Stock | Code | Bottleneck Segment | Strategy | Logic |
|-------|------|-------------------|----------|-------|
| 中芯国际 | 688981 | Advanced node foundry | S级 | Only China platform below 14nm |
| 中微公司 | 688012 | Etch equipment | S级 | Only Chinese equipment in TSMC 5nm line |
| 北方华创 | 002371 | Thin film/etch/clean | S级 | Broadest equipment platform |
| 长电科技 | 600584 | Advanced packaging | S级 | Only Chiplet OSAT leader |

### Tier 2: Widening supply-demand gap, accelerating substitution

| Stock | Code | Bottleneck Segment | Strategy | Logic |
|-------|------|-------------------|----------|-------|
| 沪硅产业 | 688126 | 12" silicon wafer | A级 | 300mm wafer leader, climbing capacity |
| 彤程新材 | 603650 | ArF photoresist | A级 | Fastest progress in ArF, multiple fab validations |
| 华大九天 | 301269 | EDA | B级 | Only listed EDA platform |
| 通富微电 | 002156 | Advanced packaging | A级 | AMD MI300 sole packaging, highest AI elasticity |
| 中科飞测 | 688361 | Inspection/metrology | A级 | Scarce inspection equipment pure-play |

### Tier 3: Structural opportunities, high certainty

| Stock | Code | Segment | Strategy | Logic |
|-------|------|---------|----------|-------|
| 雅克科技 | 002409 | HBM precursor | B级 | Only A-share material in SK Hynix chain |
| 安集科技 | 688019 | CMP slurry | S级 | High localization + TSMC supply chain |
| 江丰电子 | 300666 | Sputtering target | S级 | 5nm targets achieved |
| 华海清科 | 688120 | CMP equipment | B级 | CMP monopoly, accelerating customer adoption |
| 万业企业 | 600641 | Ion implanter | B级 | 28nm implanter breakthrough, filling domestic blank |

---

## Research Methodology Note

Data sources: Tushare financial DB, broker research report database, listed company public filings, SEMI global equipment data, Japan METI materials data, US BIS entity list/export control updates.

## Pitfalls

### Browser/web search reliability for Chinese financial data
Browser-based search on Chinese financial sites (CLS 财联社, WallstreetCN 华尔街见闻) often fails to return actionable results — search pages load but don't execute searches, or results are behind login walls. **Prefer**: concept map reference lookup + domain knowledge + Tushare MCP for stock/financial data. Use browser only as a last-resort supplement.

### Tushare MCP reliability
Tushare MCP can go unreachable with consecutive failures. When it's down, fall back to concept-map.md reference data and domain knowledge. Don't retry the same tool 5+ times — switch approach after 2-3 failures.

### Concept membership != capability
A stock in a concept (e.g., GPU for 景嘉微) may NOT actually have the claimed capability. Always cross-verify against known competitive positioning data in this reference file.

### Structural ≠ Cyclical
Semiconductor supply constraints are often structural (equipment bans, technology gaps), not cyclical. Don't confuse "成熟制程产能过剩" with "先进制程产能短缺" — they coexist.

### daily_basic empty
`daily_basic` (PE/PB data) may return empty for recent dates. Fall back to `fina_indicator` + `daily` price data for valuation assessment.

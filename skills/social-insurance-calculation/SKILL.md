---
name: social-insurance-calculation
description: Calculate 五险一金 (social insurance + housing fund) contributions for Chinese employees. Use when the user needs to compute monthly social insurance payments, do retroactive contribution estimation (社保补缴测算), or build contribution projection models from salary data.
---

# Social Insurance Calculation (五险一金测算)

## When to use
- User asks to calculate 五险一金 from salary data
- User needs 社保补缴测算 (retroactive contribution estimation)
- User needs to verify if historical contributions were correct against regional base amounts
- User wants to project future social insurance costs

## Core formula

```
缴费基数 = clamp(应发工资, 当地下限, 当地上限)
单险种缴费 = 缴费基数 × 缴费比例
```

### Contribution rates — MUST use per-province rates, NOT a single national table

**CRITICAL**: There is no single "national standard" rate table. Key differences by province:

| 省份 | 养老(企) | 医疗(企) | 失业(企/个) | 工伤(企) | 特殊说明 |
|------|:------:|:------:|:------:|:------:|------|
| **浙江/宁波** | **14%** | 9.5%/9% | 0.5%/0.5% | 0.4% | ⚠️ 养老全国最低,不是16% |
| 北京 | 16% | 9.8% | 0.5%/0.5% | 0.4% | 2023年医疗从10.8%降至9.8% |
| 天津 | 16% | 10% | 0.5%/0.5% | 0.4% | |
| 内蒙古 | 16% | 7.5% | 0.5%/0.5% | 0.4% | 医疗全国较低 |
| 四川 | 16% | 8% | **0.6%/0.4%** | 0.4% | 失业比例独特 |
| 山东/山西/河北/河南/陕西 | 16% | 8% | **0.7%/0.3%** | 0.4% | 失业个人0.3%非0.5% |
| 青岛(计划单列) | 16% | 8.5% | 0.7%/0.3% | 0.4% | 医疗独立于山东 |
| 江苏 | 16% | 8% | 0.5%/0.5% | 0.4% | |
| 住房公积金 | 个人=公司 | 5~12% | — | — | 单位选定比例,各地上下限不同 |

**生育保险**: 全国各省2020年前后已全部并入职工医保,费率=0。

**工伤保险**: 保险行业通常按二类行业,基准约0.4%。部分省份有阶段性降费(在基准上打折)。

**失业保险**: 全国执行阶段性降费总费率1%,延续至2025年底。但企业/个人分摊比例各省不同:
- 0.7%/0.3%: 山东/山西/河北/河南/陕西/青岛
- 0.6%/0.4%: 四川
- 0.5%/0.5%: 北京/天津/内蒙古/江苏/浙江/宁波

Full verified rate table: see `references/contribution-rates.md`.

### Base amount determination

Each province/city publishes annual 缴费基数上下限 (upper/lower limits). Key rule: **基数调整通常在每年7月,上半年沿用旧基数,下半年用新基数**. The year-month mapping:

| 薪酬月份 | 适用基数 |
|----------|---------|
| YYYY-01 ~ YYYY-06 | (YYYY-1)年度基数 |
| YYYY-07 ~ YYYY-12 | YYYY年度基数 |

Some provinces adjust in different months (e.g., 山东 in September, 江苏 in October, 浙江 in October). Always check the actual adjustment month for each province.

### Five insurances may have DIFFERENT bases

In many provinces, 医疗保险 and 生育保险 have independent base amounts that differ from 养老/失业/工伤. This is a critical pitfall — do NOT assume all five insurances share one base. At minimum track:
- 养老/失业/工伤 share one base (全省全口径社平工资 × 60%~300%)
- 医疗/生育 may have a separate base (often city-level, not provincial)
- 公积金 has its own independent base (lower = minimum wage, upper = 3× average wage)

## 关键口径（用户确认 2026-08）

- **社保缴费基数应使用「应发工资」列（含业务绩效）**，公司实际曾用「非绩效应发」列计算 → 少缴。补缴测算必须用应发工资列作基数。
- 补缴只算五险（法定比例），公积金比例 5-12% 自选，不补缴。
- 工伤保险按保险行业低风险档，用户公司实际约 0.16%（山东 2025 起反推 0.164%），skill 费率表 0.4% 为行业通用估算，测算时应按实际核定费率。
- 实际缴纳基数可从「养老个人/0.08」反推验证。
- **人数统计必须按人员代码去重**：原始清单是月度明细，同一人全年出现12行，年度人数 = 该年度去重人员代码数，绝不能按月相加。合计行人数同样去重。
- 计算脚本参考：`scripts/social-insurance-calculator.py`；补缴测算核心逻辑：clamp(应发,官方上下限)×官方费率 - 实际缴纳。

## Workflow

### 先选口径：推算（policy） vs 实缴（actual-paid）

用户说"社保测算"时先确认要哪个口径——两者产出完全不同：

| 口径 | 算法 | 需要什么 | 结果含义 |
|------|------|---------|---------|
| **推算口径**（补缴测算/应缴测算） | 基数表 clamp + 分省费率逐行算 | 完整的分省×年度缴费基数表 | "按政策应该缴多少" → 用于补缴差额 |
| **实缴口径**（成本测算）★推荐 | 直接汇总源文件已有的扣缴列 | 薪酬清单自带实缴列即可，**不需要基数表** | "公司实际负担了多少" → 100% 准确可复现 |

**关键事实（已验证 2026-08）**：公司薪酬清单（如"销售人员薪酬清单.xlsx"，63列，7万余行）**本身已带每行的实缴数据**——个人部分（公积金/养老/医疗/大额医疗/失业/其他，col35-40）和公司部分（养老/医疗/大额/失业/生育/工伤/其他/公积金公司缴纳，col49-57，col62总人力成本）。这些是公司系统导出的真实扣缴，直接按 机构×年度 汇总即得公司实际社保成本。

**当原补缴脚本/基数表丢失时（如 E:\营销管理\ 目录被删），实缴口径是唯一可靠替代**——不要用不完整的 BASE_DATA 硬推。输出两个 Sheet：机构×年度明细（公司各险种分列）+ 全辖年度汇总（含合计行），金额保留到元。本次已产出可复用脚本模式：`scripts/social-cost-aggregation.py`。

### 补缴测算：反推基数法（back-inference，2026-08 验证）

当要做**补缴测算**（验证历史缴费是否合规、算差额）但官方基数表丢失时，不要靠不完整的 BASE_DATA 硬推——**从实缴数据反推实际使用的基数**，与"当月最低基数"对比找低于下限的行：

1. **反推每行实际基数**：`基数 = 养老个人扣缴 / 0.08`（个人养老固定 8%），养老缺失则用 `医疗个人 / 0.02`。
2. **建立月度下限**：对每个 (机构, 年, 月) 组取反推基数的 P5 分位（排除极端异常值）作为"该月实际执行下限"。
3. **找低于下限的行**：`实际基数 < 下限 × 0.95` 的行 = 基数不足，补缴额 = (下限 - 基数) × 公司五险费率合计。
4. **反推结果可与已知官方下限交叉验证**（本次验证吻合：北京2021=3613、天津2022=3930、山东2022=4121），证明实缴本身就是按政策基数算的，绝大多数行合规。
5. **再用"公司未缴"检查补第二层**：`应发>0 且 公司养老=0 且 公司合计=0` 的行 = 疑似漏缴，补缴额按应发×费率估算（上限口径）。

**两层结果的含义不同，必须分开报告**：
- A 层（基数低于下限）是**确定性**问题，金额小（本次 96 行 / 2.6 万）
- B 层（公司未缴）是**上限估算**，金额大（本次 1541 行 / 243 万），但绝大多数是新入职/离职/月中在岗的正常情形——**薪酬清单无法区分，必须对照人员状态确认后才算真漏缴**

完整方法与本次实例见 `references/back-inference-bujiao.md`，可复用脚本见 `scripts/contribution-gap-audit.py`。

### Step 1: Identify regions and time range from salary data
- Extract unique 二级机构 (province) and 三级机构 (city) from the salary file
- Extract date range (薪酬月份 column)
- Count rows and verify column mappings

### Step 2: Build base table
- Collect annual social insurance bases for each province/city from 人社厅 announcements
- Structure: `{province: {year: [(start_month, end_month, 养老下限, 养老上限, 医疗下限, 医疗上限, 失业下限, 失业上限, 公积金下限, 公积金上限), ...]}}`
- Mark 预估 (estimated) entries clearly for future years not yet announced
- For plan-specific cities (计划单列市: 青岛, 宁波, 厦门, 深圳, 大连), treat as separate entities

### Step 3: Run calculation
- For each salary row, parse 年月 from 薪酬月份
- Look up the correct base period by matching month to the (start, end) range
- Clamp 应发工资 to [下限, 上限] for each insurance type independently
- Apply rates to each calculated base
- Output both 个人 and 公司 portions

### Step 4: Generate output

Append calculation columns to the right of original data in Excel. **Default output structure MUST separate 五险 from 公积金**, like this:

```
BL-BO  基数（养老/医疗/失业/公积金）
BP-BR  个人明细（养老/医疗/失业）
BS     个人五险小计（养老+医疗+失业）
BT     公积金个人
BU     个人合计（BS+BT）
BV-BZ  公司明细（养老/医疗/失业/工伤/生育）
CA     公司五险小计（养老+医疗+失业+工伤+生育）
CB     公积金公司
CC     公司合计（CA+CB）
CD     五险一金合计（BU+CC）
CE     备注
```

If the user previously received a merged-format version（五险+公积金合在一起）, save the new split-format version to a **different filename** — never overwrite the old one, as the user needs it for cross-checking.

- Provide per-province summary statistics with four sub-figures: 个人五险, 个人公积金, 公司五险, 公司公积金
- Flag rows with anomalies (zero salary, missing region data, estimated bases)

## Pitfalls

### Pitfall 1: Same 7-month split does NOT apply to all provinces
Different provinces adjust bases in different months. 山东 adjusts in August/September, 江苏 in October, 浙江 in October, etc. Always check the specific province's announcement.

### Pitfall 2: Medical insurance base ≠ pension base
Many cities publish separate medical insurance bases. Using the pension base for medical calculations will produce incorrect results. Always look up both.

### Pitfall 3: Housing fund base is independent
公积金上限 = 上年度职工月均工资 × 3倍, but the specific average wage used may differ from the social insurance average wage. 公积金下限 = 当地最低工资, not 60% of average wage.

### Pitfall 4: 2025-2026 data is estimates
As of May 2026, most provinces have NOT published their 2025 July H2 adjustment yet, and all of 2026 is estimate. Always flag these clearly.

### Pitfall 5: 计划单列市 have independent bases
青岛, 宁波, 厦门, 深圳, 大连 often publish their own social insurance bases that differ from their parent province. Treat them as separate entities in the base table.

### Pitfall 6: BJ-domiciled stocks are NOT Shanghai stocks
When writing any script that maps stock codes to exchanges, stocks starting with 92 (e.g., 920808) are 北交所, not 上海. Use market code `0` for 通达信, `BJ` for 同花顺.

### Pitfall 7: Never overwrite old output when changing format
When the user asks to change the output column structure (e.g., from merged 五险+公积金 to split), save the new version to a **different filename**. Users typically want the old data for cross-checking. If unsure, ask.

### Pitfall 8: 社保基数 ≠ 应发工资（补缴测算第一坑）
**绝不要用 应发工资×费率 直接算"应缴"**。应发工资包含奖金/年终奖/补贴等非基数项，会造成系统性高估 50-80%（本次首次测算差额大得离谱，就是这个错误）。正确做法：从实缴反推实际基数（养老个人/0.08），或用 clamp(应发, 下限, 上限)——但后者仍要求确认应发中哪些是基数项。

### Pitfall 9: 个人代扣=0 ≠ 漏缴（补缴测算第二坑）
检查漏缴时**必须看公司部分，不是个人代扣列**。实例：江苏2021全年个人代扣为0，但公司部分有正常缴费（养老544、医疗306）——只是该时期个人代扣列未填，公司实际已缴。判断漏缴的正确信号是 `应发>0 且 公司养老=0 且 公司合计=0`。

### Pitfall 10: "公司未缴"≠"真漏缴"
B 层检查找到的未缴行（占比通常 2-3%）大多是**新入职/离职/月中在岗**等正常情形——发薪了但社保当月未缴（次月补缴或离职停缴）。薪酬清单本身无法区分，必须对照人员入职/离职状态。向用户交付时明确标注"上限估算，需人员状态确认"，不要让用户误以为是确定的漏缴金额。

### Pitfall 11: 工伤费率各省差异大，用户公司按 0.16%
反推实际费率（公司工伤/基数）显示各省差异大：山东 0.22%、青岛 0.4%、四川 0.16%、河南 0.38%、山西 0.2%。**用户所在保险行业按低风险档 0.16%**（山东 2025 起反推确认 0.164%≈0.16%）。做补缴测算前先确认用户公司实际执行档位，不要默认用 0.4% 基准。

## Reference files
- `references/contribution-rates.md` — **Verified per-province contribution rate breakdown** (养老/医疗/失业/工伤/生育) for all 13 provinces/municipalities. Includes the critical finding that 浙江/宁波 养老保险 is 14% (not 16%).
- `references/base-table-example.md` — Example of the base table data structure with 山东 and 北京 as worked examples
- `references/output-column-structure.md` — **Standard Excel output column layout** (19 columns: base→personal detail→personal subtotals→company detail→company subtotals→grand total). Use this as the template when appending calculation results to a salary spreadsheet.
- `scripts/social-insurance-calculator.py` — Reusable calculator function with embedded rate tables. Import `calculate_row()` to process individual salary rows.
- `references/back-inference-bujiao.md` — **补缴测算反推基数法**：从实缴反推基数验证合规性、两层补缴检查（基数低于下限 / 公司未缴）、本次实例结果、方法论坑位
- `scripts/contribution-gap-audit.py` — **补缴测算可复用脚本**：反推基数 vs 当月下限审计 + 公司未缴检查，输出总表+两个明细 Sheet
- `scripts/social-cost-aggregation.py` — **实缴口径聚合脚本**：直接从薪酬清单的实缴列汇总公司社保成本（机构×年度 + 全辖年度），无需基数表。原补缴脚本/基数表丢失时首选。

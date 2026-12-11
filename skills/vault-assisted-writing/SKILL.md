---
name: vault-assisted-writing
description: 写作前自动搜索Obsidian知识库，将已有分析结论注入文章上下文。适用于投资分析、产业链研究、哲学类公众号文章。触发：用户要求写文章时自动调用。
version: 1.0.0
metadata:
  hermes:
    tags: [obsidian, writing, vault, knowledge-reuse]
    category: note-taking
    related_skills: [social-media-investment-writing, obsidian, bottleneck-atlas, ai-supply-chain-bottleneck-hunter]
---

# 知识库辅助写作

在写作前自动搜索 Obsidian vault，把已沉淀的分析结论（个股分析、行业框架、方法论、哲学观点）注入写作上下文，避免从零推导。

## 触发条件

当用户要求写公众号/SNS 文章，且主题涉及以下任一类时，**在开始写作前自动执行搜索**：
- A股个股/行业分析
- AI/半导体/硬件产业链
- 投资方法论/哲学
- 瓶颈理论/需求信号法
- 量化策略相关

## 核心逻辑

不替代写作 Skill，只做输入增强——在写作工作流的"第〇阶段"之前，插入一个"知识库搜索"步骤。

## 工作流

### 第一步：解析主题 → 提取搜索关键词

从文章主题中提取三类关键词：

| 类型 | 提取方法 | 示例 |
|------|---------|------|
| **实体** | 公司名、人名、产品名、ETF代码 | "天岳先进" → `天岳先进` |
| **概念** | 行业术语、方法论、框架名 | "碳化硅" → `SiC`, `碳化硅`；"瓶颈" → `bottleneck`, `瓶颈` |
| **哲学** | 心学/禅宗/道家/毛选/控制论 | "知行合一" → `yangming-xinxue`, `禅宗`；"实事求是" → `毛泽东选集` |

关键词数量：3-8 个，按主题复杂度调整。

### 第二步：搜索 vault

使用 `terminal` 执行 grep 搜索 concepts/ 和 entities/ 目录（`search_files` 对中文正则支持不稳定）：

```bash
# 搜索概念页（多关键词 OR 匹配）
grep -rl "关键词1\|关键词2\|关键词3" \
  "E:/iCloudDrive/iCloudDrive/iCloud~md~obsidian/Alex Work Vault/concepts/"*.md

# 搜索实体页
grep -rl "关键词1\|关键词2\|关键词3" \
  "E:/iCloudDrive/iCloudDrive/iCloud~md~obsidian/Alex Work Vault/entities/"*.md

# 搜索原始分析报告（可选，范围大，仅在 concepts/entities 结果不足时使用）
grep -rl "关键词1\|关键词2" \
  "E:/iCloudDrive/iCloudDrive/iCloud~md~obsidian/Alex Work Vault/raw/articles/"*.md | head -10
```

Vault 路径：`E:/iCloudDrive/iCloudDrive/iCloud~md~obsidian/Alex Work Vault`

**搜索策略**：
- 先用精确关键词（如"天岳先进"）搜实体
- 再用模糊关键词（如"瓶颈""碳化硅"）搜概念
- 对英文命名的文件（如 `bottleneck-atlas.md`），同时搜中文和英文关键词
- 优先匹配 concepts/ → entities/ → raw/

### 第三步：加载匹配页面

对搜索结果中相关性最高的 3-6 个页面，用 `read_file` 加载完整内容。

**优先级排序**：
1. 直接匹配的实体页（如 `entities/天岳先进.md`）
2. 核心概念页（如 `concepts/bottleneck-atlas.md`）
3. 方法论页（如 `concepts/需求信号分析法.md`）
4. 哲学页（如 `concepts/yangming-xinxue.md`）
5. 相关源材料（raw/articles/ 中的分析报告）

### 第四步：提取可复用内容

从每个加载的页面中提取三类可复用内容：

| 内容类型 | 提取方法 | 写入格式 |
|---------|---------|---------|
| **关键结论** | 页面中的核心判断（如"天岳全球第一"），直接引用 | `[结论] 天岳先进全球SiC衬底出货量第一（已确认）` |
| **框架/工具** | 方法论页面中的分析框架（如瓶颈三问、需求信号法） | `[框架] 瓶颈三问：(1)供给弹性？(2)替代路径？(3)扩产周期？` |
| **数据要点** | 已验证的关键数据（市值、毛利率、排名等） | `[数据] 天岳先进Q1毛利率34.6%，拐点待确认` |

**注意**：
- 数据要点必须来自 vault 中已验证的分析，不得从 vault 中提取未被验证的原始数据
- 如果 vault 中的数据标注为"待确认"或日期过旧（>1个月），标记为 `[待验证]`
- 哲学类内容提取核心思想的一句话概括，而不是整段引用

### 第五步：注入写作上下文

将提取的内容按以下格式组织，作为写作 Skill "第〇阶段"的补充输入：

```
## 知识库背景（从 Obsidian vault 提取）

### 实体分析
- [[天岳先进]]：全球SiC衬底出货量第一，毛利率拐点待确认，P(H|E)=0.55
- [[绿的谐波]]：谐波减速器局部瓶颈1.7/3，毛利率五年连降

### 方法论框架
- [[bottleneck-atlas]]：瓶颈三问 → 毛利率验证 → 需求信号 → 情景估值
- [[需求信号分析法]]：下游Capex → 配比 → 供需对比 → 情景估值

### 哲学锚点（可选）
- [[yangming-xinxue]]：知行合一 — 有框架还要有执行
- [[禅宗]]：凡所有相皆是虚妄 — 不被市场波动迷惑

### 相关数据（已验证）
- 天岳先进：全球出货量第一，毛利率34.6%(Q1 2026)
```

### 第六步：交接给写作 Skill

完成知识库搜索后，将提取的背景内容传递给写作 Skill，继续正常写作流程。

写作 Skill 使用这些背景的方式：
- 关键结论 → 直接作为文章论据
- 框架/工具 → 融入文章第二层（顿悟）和第三层（工具）
- 哲学锚点 → 融入"可选要素：哲学锚点"
- 相关数据 → 作为数据锚点，但**必须重新从 API 验证**

## 强制规则

1. **不替代数据采集**：vault 中的结论可作为方向指引，但关键数值（市值/PE/毛利率）必须重新从 API 验证
2. **标注来源**：文章中引用 vault 结论时，自然融入而非显式标注（如"按照瓶颈理论的分析框架…"而非"据 Obsidian 笔记…"）
3. **疑则不引**：vault 中的内容如果有 `[待验证]` 标记或日期过旧，只作为方向参考，不作为确定结论
4. **不超载**：每次最多注入 3-6 个 vault 页面的内容。过多背景会稀释文章焦点
5. **哲学克制**：哲学引用最多 1-2 处，且必须与文章核心逻辑强相关

## 与写作 Skill 的协作

本 Skill 是写作 Skill 的**前置步骤**，不替代写作 Skill。

执行顺序：
```
vault-assisted-writing (搜索+注入) 
    → social-media-investment-writing (第〇阶段数据采集+创作+humanizer)
```

如果 vault 搜索无结果（新主题），直接进入正常写作流程。

## vault 知识域速查

以下是 vault 中与投资写作强相关的页面：

### 个股分析
- `entities/天岳先进.md` — SiC衬底全球第一，等毛利率拐点
- `entities/绿的谐波.md` — 谐波减速器，等人形机器人量产
- `entities/bairun.md` — 百润股份分析
- `entities/longqi-technology.md` — 龙旗科技分析
- `entities/huaqin-technology.md` — 华勤技术分析

### 产业链概念
- `concepts/bottleneck-atlas.md` — 瓶颈投资框架完整版
- `concepts/需求信号分析法.md` — 需求信号分析框架
- `concepts/cpo.md` — CPO光互联
- `concepts/cowos.md` — CoWoS先进封装
- `concepts/hbm.md` — HBM高带宽内存
- `concepts/glass-substrate.md` — 玻璃基板
- `concepts/humanoid-robot.md` — 人形机器人
- `concepts/harmonic-reducer.md` — 谐波减速器
- `concepts/mlcc.md` — MLCC被动元件

### 方法论
- `concepts/量化策略体系.md` — 双策略框架
- `concepts/恐贪指数.md` — FG风控指标
- `concepts/风格轮动v4.md` — 5ETF动量轮动
- `concepts/QA191策略.md` — CSI500 XGBoost选股

### 哲学
- `concepts/金刚经.md` — 禅宗根本经典 + 投资映射表
- `concepts/道德经.md` — 道家根本经典 + 投资映射表（上善若水/反者道之动/为道日损）
- `concepts/传习录.md` — 阳明心学集大成 + 投资映射表（知行合一/破心中贼/事上磨练）
- `concepts/毛泽东选集.md` — 辩证唯物主义实践论 + 投资映射表（实事求是/矛盾论/持久战）
- `concepts/yangming-xinxue.md` — 阳明心学（留存，传习录为其核心文本）
- `concepts/禅宗.md` — 禅宗/金刚经（留存）

### 古典典籍（raw/classics/ — 全文，写作时可逐章查阅引用）
- `raw/classics/金刚经.md` — 32品全文 (21KB)
- `raw/classics/金刚经解义-六祖慧能.md` — 慧能口诀 + 三无修行要诀
- `raw/classics/道德经.md` — 81章全文 (21KB) 🆕
- `raw/classics/传习录.md` — 王阳明17章全文 (243KB)
- `raw/classics/大学问.md` — 王阳明释《大学》
- `raw/classics/毛泽东选集.md` — 6篇关键篇章全文+投资映射 (21KB) 🆕

> 写作时优先用 `concepts/` 下带投资映射表的版本快速定位。需要原文精确引用时用 `read_file` 加载 `raw/classics/` 全文版。
> **四柱**：金刚经、道德经、传习录、毛泽东选集。四柱轮换。毛选篇幅巨大，优先用6篇精选（实践论/矛盾论/论持久战/战略问题/反对本本主义/星星之火）。

## 示例

**场景**：用户要求写一篇关于"碳化硅产业链当前投资机会"的文章。

**执行过程**：

1. 提取关键词：`天岳`, `SiC`, `碳化硅`, `bottleneck`, `瓶颈`
2. 搜索 vault → 命中 `天岳先进.md`, `bottleneck-atlas.md`, `需求信号分析法.md`
3. 加载 3 个页面
4. 提取关键内容：
   - 天岳全球第一但毛利率拐点待确认
   - 瓶颈三问：供给弹性低、替代路径无、扩产周期长
   - 需求信号：新能源车主驱 + AI服务器电源
5. 注入写作上下文 → 进入正常写作流程

最终文章的核心论点"SiC是天岳的，也是世界的，但目前是天岳的"直接来自 vault 中的已有结论，无需从零推导。

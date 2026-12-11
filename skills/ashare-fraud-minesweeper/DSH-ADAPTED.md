# DSH 适配说明 / Adaptation Notes

本文件记录 `ashare-fraud-minesweeper` 从上游 Claude Skill 迁移到 DSH 用户级 skill 的全部改动。
判定逻辑（规则阈值、评分权重、组合加分、报告模板、Tushare 字段）一律未改。

## 1. 来源

| 项 | 值 |
|----|----|
| 上游仓库 | https://github.com/terancejiang/financial-report-minesweeper |
| 本地 clone | `C:/Users/24128/AppData/Local/Temp/skill-vendor/fraud-minesweeper` |
| 分支 | `main` |
| commit | `483d3fcd65da32c2de2898ab6f9529ae87e92353`（短号 `483d3fc`，2026-04-16，`Add cninfo.com.cn as primary source for download-report skill`） |
| 上游版本 | v1.1.1（见 CHANGELOG，规则数 28 → 30） |
| 安装目标 | `C:/Users/24128/.dsh/skills/ashare-fraud-minesweeper` |

## 2. 目录扁平化

上游是「仓库根 + `skill/` 子目录」两层结构，DSH 只扫描 `<skills根>/<技能名>/SKILL.md`，因此全部摊平到 skill 根：

| 上游路径 | 目标路径 |
|----------|----------|
| `skill/SKILL.md` | `SKILL.md` |
| `skill/references/checklist-rules.md` | `references/checklist-rules.md` |
| `skill/download-report.md` | `references/download-report.md` |
| `scripts/` | `scripts/`（原样复制） |
| `手把手读财报/` | `手把手读财报/`（原样复制，8 章 + index） |
| `README.md` | `README.md`（删除 Claude Code 安装章节，见 §6） |

未复制：`install.sh`、`.env.example`、`.gitignore`、`assets/book-cover.png`、`CHANGELOG.md`。
上游无 `LICENSE` 文件，因此 frontmatter 未写 `license`，避免凭空声明授权。

## 3. SKILL.md frontmatter

```yaml
---
name: ashare-fraud-minesweeper
description: A股财报排雷与财务造假识别：按唐朝《手把手教你读财报》方法做近 30 条规则、7 层检查，输入股票代码或公司名称，自动拉取 Tushare 十年财务数据并可选下载年报 PDF，逐条输出 PASS/WARN/FAIL/SKIP 清单、加权评分与风险评级。触发词：排雷、财务造假、财报分析、有没有雷、minesweeper。
version: 1.1.1
author: terancejiang
upstream: https://github.com/terancejiang/financial-report-minesweeper
---
```

改动明细：

- `name`: `minesweeper` → `ashare-fraud-minesweeper`，与目录名严格一致（DSH 以此注册；改名前目录已能被扫描，但名称不一致会与其它 skill 冲突）。
- `description`: 原为英文 `|` 多行块（28 条规则、英文触发词）→ 单行中文，159 字符（≤200），覆盖：A 股排雷/财务造假识别、30 条规则 7 层检查、输入股票代码或名称、输出 PASS/WARN/FAIL/SKIP 清单与风险评级、触发词「排雷/财务造假/财报分析/有没有雷」。
- 删除 `argument-hint`（Claude Code 斜杠命令专用，DSH 无对应机制）。
- 新增 `version`（对齐上游 v1.1.1）、`author`、`upstream`。
- 文件首字节即 `---`：UTF-8 无 BOM、无空行、无注释（已用字节检查验证）。

## 4. 路径与解释器适配

1. `python3 script.py` → 统一改为：
   `& 'E:/Deepseek Harness Doc/02-量化环境/.venv/Scripts/python.exe' '<脚本>'`
2. 所有路径改正斜杠；`{project_root}` 说明改为「本 skill 目录 `C:/Users/24128/.dsh/skills/ashare-fraud-minesweeper`」，因为 `scripts/` 与 `手把手读财报/` 已在其下，不再向上搜索。
3. 输出目录从 `{project_root}/output/{stock_code}` 改为 `{output_dir}` = `E:/HERMES DOC/quant/skill_output/minesweeper/{stock_code}`；Phase 1/2/6 与最终提示中的 `output/...` 全部替换，报告不再写进 skill 目录。
4. `mkdir -p` → `New-Item -ItemType Directory -Force -Path ...`。
5. Phase 2 增加：若无 `pdftotext`，改用 Python 的 `pypdf`，或跳过 PDF 依赖规则并标 SKIP（2026-10-21 已在本机 quant venv 安装 `pypdf 6.21.1`，可直接提取文本）。
6. Phase 1 增加 `$env:PYTHONUTF8 = '1'`。本机 PowerShell 是 5.1，控制台按 UTF-8 解码子进程输出，而 Python 3.12 默认按 GBK 写 stdout；不设该变量时 JSON 里的中文（公司名、行业、审计意见）会变成乱码（数值不受影响）。这是实测发现后补的适配。
7. 工具名适配：`WebSearch` → `web_search`，`Read/Write tool` → `read/write`，`$ARGUMENTS` → 「the user's request」。
8. `references/checklist-rules.md` 的引用改为带 `{project_root}` 的完整路径；Phase 2 增加指向 `references/download-report.md` 的说明。
9. `references/download-report.md`：`$ARGUMENTS`、`WebSearch`、`python3 scripts/download_report.py`、`--save-dir "."` 全部按上述规则改写，并注明输出目录含空格、必须加引号。
10. 两个被调用脚本的顶部 docstring「Usage」改为 PowerShell 写法（`minesweeper_data.py`、`download_report.py`）。仅注释，无逻辑改动。

## 5. Token 读取

不创建 `.env`，不复制 token。运行时先执行：

```powershell
$env:TUSHARE_TOKEN = (Get-Content 'C:/Users/24128/.dsh/secrets/tushare.token' -Raw).Trim()
```

`scripts/config.py::get_token()` 优先读环境变量 `TUSHARE_TOKEN`，因此无需改代码。`.env` 加载逻辑保留（找不到文件时直接跳过）。

## 6. README.md

保留上游 30 条规则逐条说明（约 33 KB），只做与运行环境相关的删改：

- 删除 `<div><img src="assets/book-cover.png"></div>`（assets 未随 skill 安装）。
- 删除「安装 / 一键安装 / 手动安装 / 验证安装（Claude Code）」整节，替换为 DSH 安装位置、解释器、token 路径与验证方式。
- 「使用方法」由 `/minesweeper ...` 斜杠命令改为 DSH 自然语言调用，并给出可复制的 PowerShell 数据脚本命令（含 `PYTHONUTF8`）。
- 「项目结构」改为扁平后的实际结构，输出目录改到 `E:/HERMES DOC/...`。
- 「依赖」补充解释器路径、token 文件、`pdftotext`/`pypdf` 缺失说明。

## 7. 实测验收（2026-10-21）

命令（与验收要求一致，另加 UTF-8 修正版）：

```powershell
$env:TUSHARE_TOKEN = (Get-Content 'C:/Users/24128/.dsh/secrets/tushare.token' -Raw).Trim()
$py = 'E:/Deepseek Harness Doc/02-量化环境/.venv/Scripts/python.exe'
& $py 'C:/Users/24128/.dsh/skills/ashare-fraud-minesweeper/scripts/minesweeper_data.py' --stock-code 600519 --years 10 > $env:TEMP\ms_600519.json
& $py '...\minesweeper_data.py' --stock-code 600518 --years 10 > $env:TEMP\ms_600518.json
```

两次均 `exit=0`，8 个 section 全部存在，无 `{"error": ...}`：

| section | 600519 贵州茅台 | 600518 康美药业 |
|---------|-----------------|-----------------|
| stock_info | 贵州茅台 / 白酒 / 600519.SH / 2001-08-27 | 康美药业 / 中成药 / 600518.SH / 2001-03-19 |
| audit | 26 行，最新 20251231 | 28 行，最新 20251231 |
| income | 10 行，最新 20251231 | 10 行，最新 20251231 |
| balance | 10 行，最新 20251231 | 10 行，最新 20251231 |
| cashflow | 10 行，最新 20251231 | 10 行，最新 20251231 |
| indicators | 10 行，最新 20251231 | 10 行，最新 20251231 |
| holders | 30 行，最新 20260630 | 30 行，最新 20260630 |
| peers | 18 家，最新 20251231 | 20 家，最新 20251231 |

数据抽查：600519 2025 年营收 1688.38 亿元、归母净利 823.20 亿元、毛利率 91.18%、ROE 34.46%、货币资金 516.91 亿元、总资产 3038.35 亿元；600518 2025 年营收 52.52 亿元、归母净利 0.10 亿元、毛利率 19.98%、总资产 132.20 亿元。康美作为风险样本可正常返回，2025 年审计意见为「标准无保留意见 / 中审众环会计师事务所」（历史 28 期审计记录可用于 Layer 0 与 5.1）。

```text
$ ... minesweeper_data.py --help
usage: minesweeper_data.py [-h] --stock-code STOCK_CODE [--years YEARS]
...
exit=0
```

输出目录 `E:/HERMES DOC/quant/skill_output/minesweeper/` 及 `600519/`、`600518/` 已创建，写入探针成功；脚本本身只写 stdout（`tushare_collector` 的 `output/.collector_cache` 分支在本流程中不会触发），不存在隐式落盘目录。

编码注意：严格照抄验收命令（不设 `PYTHONUTF8`）也能 `exit=0` 且 section 齐全，但 JSON 中的中文值会因 PowerShell 5.1 的 UTF-8 解码与 Python 的 GBK 输出不匹配而变成乱码；设置 `$env:PYTHONUTF8 = '1'` 后中文完整（上表即 UTF-8 模式结果）。另外 PowerShell 5.1 的 `>` 会写成 UTF-16LE（带 BOM），`Get-Content` / `ConvertFrom-Json` 可正常读取；如需 UTF-8 文件请用 `| Out-File -Encoding utf8`（PS 5.1 仍带 BOM，读取时用 `utf-8-sig`）。

## 8. 未改动

- `references/checklist-rules.md`：逐字节未改（30 条规则阈值、评分权重、组合加分、风险等级）。
- `SKILL.md` 的 Phase 3–6 判定流程、评分表、组合加分、报告模板、字段名：未改。
- `scripts/` 业务逻辑：除两个 docstring 外未改；`tushare_modules/` 全部原样。
- 未安装任何 pip 包，未改其它 skill，未触碰 `_lib`。

## 9. 遗留问题

1. 上游文档自身不一致：README/CHANGELOG 已是「7 层 30 条」，但 `SKILL.md` 正文仍有两处写 28（Phase 3「Evaluate all 28 rules」、Phase 6「repeat for each of the 28 rules」），而 Phase 5 实际列出的规则编号为 32 项（Layer 0/1/2/3/4/5/6 = 2+6+3+5+5+9+2）。为遵守「不改判定逻辑」，未改这些计数文字，仅在此记录。
2. 本机无 `pdftotext`；`pypdf` 已在安装后补装（见 §10），因此 PDF 依赖规则（Rule 1.3、5.3、5.4、5.5、5.6、6.2）在拿到 PDF 后可正常评估，拿不到 PDF 时标 SKIP。
3. PowerShell 5.1 的 UTF-16 重定向与 BOM 行为已在 SKILL.md 中注明；若未来在 PowerShell 7 下运行，`>` 默认 UTF-8，`PYTHONUTF8=1` 仍建议保留。
4. 上游 `tushare_collector.py` / `tushare_modules/*.py` 中仍有少量 `python3`、`WebSearch` 字样，属于本 skill 不调用的通用客户端与生成文本，未改。

## 10. 安装后补充（2026-10-21 晚些时候）

- 在 `E:/Deepseek Harness Doc/02-量化环境/.venv` 安装了 `pypdf 6.21.1`，Phase 2 的 PDF→文本步骤改为 `pypdf.PdfReader(...).extract_text()` 的 PowerShell 单行命令；PDF 依赖规则不再默认 SKIP。
- description 中「30 条规则」改为「近 30 条规则」，与上游规则计数不一致的现状保持一致表述。
- 删除测试产生的 `scripts/**/__pycache__`，安装目录只保留源码与文档。
- 数据层与 CLI 实测结论不变（见 §7）。

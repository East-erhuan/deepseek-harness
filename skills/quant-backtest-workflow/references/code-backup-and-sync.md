# 量化代码备份 + 优化日志同步

用户每次重大代码改动后，会要求"备份代码 + 同步 Obsidian"。这是反复出现的需求，用"记得"提示，暗示上次忘了。路径和格式固定如下，不要每次临时摸。

## 三处备份目标

| 目标 | 路径 | 格式 | 用途 |
|---|---|---|---|
| 本地原始备份 | `E:\HERMES DOC\quant-backup\<YYYY-MM-DD>\` | 原始 .py，保持相对目录结构 | 本地可恢复 |
| Obsidian 代码备份 | `Alex Work Vault\03_量化策略\代码备份\<相对路径>.md` | .py → .md（frontmatter + 代码块） | 在 Obsidian 里阅读 |
| GitHub skills | `github.com/East-erhuan/hermes-skills` | 技能目录 | 自定义 skill 备份（见 hermes-skills-sync 技能） |

## 优化日志同步

- 总日志：`E:\HERMES DOC\03_量化策略\量化策略优化日志.md`（唯一总备忘录，追加新章节 + 更新首部"最后更新"日期）
- 同步脚本：`~/.hermes/scripts/sync_quant_log.sh`（cp 到 vault 的 `03_量化策略/量化策略优化日志.md`）
- cron 每日 18:55 已自动同步；手动改动后立即 `bash sync_quant_log.sh` 一次

## Obsidian 代码备份 .md 格式

```markdown
---
tags: [量化策略, 代码, <分类>]
date: <YYYY-MM-DD>
source: quant/<相对路径>
---

# <文件名>.py

```python
<代码全文>
```
```

- `<分类>` 按目录：根目录 / data / FLRT / TRDR / 模拟盘 等，多级目录用 `-` 连接
- 文件名：`.py` 后缀换成 `.md`

## 关键细节

1. **敏感信息扫描（push 前必做）**：`grep -rn -E "(ghp_|gho_|sk-[a-zA-Z0-9]{20}|953f80f7|set_token\()"` 检查硬编码 token。quant 目录的 local_db.py / qa191_train.py 等有硬编码 Tushare token（`ts.set_token('953f80f7...')`），**这些 .py 只备份到本地 quant-backup 和 Obsidian，绝不能进公开 GitHub 仓库**。skill 里的 run.py 用环境变量读 token，可安全 push。
2. **清理 __pycache__**：复制技能目录后 `find . -name __pycache__ -exec rm -rf` 删除缓存，避免污染 git。
3. **gh 账号 vs git 身份**：`gh auth` 登录的是 `East-erhuan`，git config user.name 是 `2412801654`，两者不同是正常的。
4. **符号链接**：`cp -rL`（不是 `cp -r`）解析链接，复制后 `find . -type l` 复查为 0。

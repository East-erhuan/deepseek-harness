# 本 skill 已适配 Windows（DSH）

本 skill 由 WSL 里的 hermes agent 同步而来，路径已按 Windows 环境改写。

| 原文（WSL） | 现在（Windows） |
|---|---|
| `/mnt/e/HERMES DOC/...` | `E:/HERMES DOC/...` |
| `/mnt/c/...` | `C:/...` |
| `~/.hermes-docx-venv/bin/python3` 等 Linux 虚拟环境 | `E:/Deepseek Harness Doc/02-量化环境/.venv/Scripts/python.exe` |

注意：

- 路径统一使用正斜杠。Windows 上的 Python 与 PowerShell 都接受正斜杠，
  而反斜杠写在 Python 字符串里会触发非法转义序列警告。
- 原文关于「`/mnt/e` 经 9p 挂载导致 SQLite 极慢」的描述在 Windows 下不再适用，
  但仍建议回测脚本把大库复制到本地磁盘再跑。
- Linux 虚拟环境（`~/.quant-dl-venv`、`~/.factor-test-venv` 等）无法在 Windows 复用，
  对应的 Python 依赖需要装到 Windows 侧解释器里。
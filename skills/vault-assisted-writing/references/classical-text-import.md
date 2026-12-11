# 古典典籍导入工作流

当用户要求将中文古典典籍导入 Obsidian vault 时，按此流程执行。

## 可靠数据源

| 源 | 可用性 | 覆盖范围 |
|---|--------|---------|
| gushiwen.cn (古诗文网) | ✅ 稳定 | 儒家经典、王阳明全集、诗词歌赋，约200部古籍。**不含佛教经典** |
| 其他中文网站 | ⚠️ 不稳定 | 佛学网站(dizang.org, fodizi.net, fo5.cn)在WSL环境经常超时 |

## 导入步骤

### 1. 抓取全文

```
# gushiwen.cn 古籍页面格式
https://www.gushiwen.cn/guwen/book_<hash>.aspx

# 用 requests 抓取
python -c "
import requests
r = requests.get(url)
# 从 HTML 中提取正文（<div class='contson'> 或类似class）
"
```

### 2. 格式清洗

**重要陷阱**：gushiwen.cn 的古籍页面频繁使用全角空格 `　` 和 `〔1〕` 式标记分段，原始文本行可能极长（如传习录 80K 字挤在 115 行中）。

必须做行分割：
- 在 `。` 后断行
- 保留章节标题的换行
- 目标：每行 40-80 字符

```python
import re
# 在句号处断行（仅当累积长度 > 80 字符时）
paragraphs = []
current = ''
for char in body:
    current += char
    if char == '。' and len(current) > 80:
        paragraphs.append(current)
        current = ''
```

### 3. 文件保存

- 路径：`raw/classics/<典籍名>.md`
- Frontmatter：title, author, source URL, fetched date, word_count
- 末尾加"关键解读"章节：核心概念表 + 投资映射 + 学术参考

## 传习录案例

- 原始：115行 / 242KB / 80,916字（极长行）
- 处理后：1642行（每行 40-80字）
- 方法：按句号断行 + 保留章节标题

## 金刚经案例

- gushiwen.cn 无佛教典籍 → 从训练知识直接整理
- 32品全文，鸠摩罗什译本，约5000字
- 额外添加：核心经文投资映射表 + 南怀瑾/慧能/铃木大拙三家解读

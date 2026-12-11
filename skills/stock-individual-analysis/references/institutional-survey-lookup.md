# 机构调研记录查找工作流

当用户询问某只股票的机构调研情况时（如"XX公司有哪些机构调研了""6月30日的调研有哪些大机构"），按以下步骤操作。

## 数据源优先级

1. **Tushare `stk_surv`** — 先试（通常返回空或权限不足）
2. **Tushare `anns_d`** — 试公告接口（经常40203无权限）
3. **东方财富公告搜索** → **PDF提取** ← 主力方法
4. **巨潮资讯网** (`cninfo.com.cn`) — 终极备选

## 主力方法：东方财富公告 → PDF提取

### Step 1: 搜索公告

```
导航到: https://so.eastmoney.com/ann/s?keyword={股票名称}+投资者关系活动
```

示例：`https://so.eastmoney.com/ann/s?keyword=天岳先进+投资者关系活动`

### Step 2: 找到目标公告

在搜索结果中找"投资者关系活动记录表"，通常是 `{股票简称}:投资者关系活动记录表(YYYY-NNN)` 格式。

记下公告的 `art_code`（如 `AN202607011826633786`），可以从URL中提取：
```
/detail/688234/AN202607011826633786.html
```

### Step 3: 获取PDF

公告内容在东方财富是JS动态加载的（browser_snapshot看不到正文）。直接用API获取PDF：

```bash
# 先通过API获取PDF下载地址
curl -s "https://np-cnotice-stock.eastmoney.com/api/content/ann?art_code=AN202607011826633786&client_source=web"

# 返回JSON中的 attach_list[0].attach_url 即为PDF地址
# 典型格式: https://pdf.dfcfw.com/pdf/H2_AN202607011826633786_1.pdf
```

### Step 4: 提取PDF文本

```bash
curl -sL "PDF_URL" -o /tmp/survey.pdf
E:/Deepseek Harness Doc/02-量化环境/.venv/Scripts/python.exe -c "
import fitz
doc = fitz.open('/tmp/survey.pdf')
for page in doc:
    print(page.get_text())
"
```

如果没有 `fitz`（pymupdf），用 `pdftotext` 命令：
```bash
pdftotext /tmp/survey.pdf -
```

### Step 5: 提取机构名单

PDF文本尾部通常有"附件：参会机构名单"或"附件清单"表格。

机构名单格式：
```
序号  机构          序号  机构
1     大成基金       2     东吴香港
3     和沣资产       4     麦高证券
...
```

## 备用方法：浏览器直接导航

如果API被限流，用 browser_navigate 直接到东方财富公告详情页：

```
https://data.eastmoney.com/notices/detail/{股票代码}/{ann_id}.html
```

但注意：正文是JS动态加载，browser_snapshot通常只显示标题不显示正文，需要点"查看PDF原文"按钮或直接用Step 3的API方法。

## 机构含金量判断

获取名单后，重点识别：

**国际顶级**：BlackRock, Fidelity, DE Shaw, Millennium, Balyasny, BNP Paribas AM, Deutsche Bank, Aberdeen(abrdn)
**国内一线公募**：南方基金、招商基金、华安基金、景顺长城、大成基金、前海开源
**国内保险系**：国寿安保、华夏久盈、平安基金
**头部私募**：盘京投资、高毅资产、淡水泉
**卖方**：国信证券、华创证券、中金公司、中信证券

如果名单中同时出现DE Shaw + Millennium + Fidelity(两家部门)，信号极强——意味着国际量化巨头+基本面巨头同时在深度覆盖。

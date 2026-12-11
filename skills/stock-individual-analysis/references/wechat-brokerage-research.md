# 微信公众号券商研报提取

## 背景

Tushare `research_report` 接口需要付费权限（40203错误），东方财富研报中心虽然能访问但三大头部券商（中信证券、中信建投、中金）的报告不在首页，翻页困难。而这三个券商研究所的微信公众号（中信证券研究、中信建投证券研究、中金点睛）是获取高质量策略报告的核心渠道。

## 推荐工作流：用户提供链接 → curl直接提取

这是最可靠且最快的路径：

### Step 1：用户在微信中复制文章链接

让用户直接把感兴趣的公众号文章链接发过来。格式：`https://mp.weixin.qq.com/s/xxxxx`

### Step 2：curl下载HTML

```bash
curl -s -L \
  -H "User-Agent: Mozilla/5.0 (Linux; Android 12; Pixel 6) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/110.0.0.0 Mobile Safari/537.36" \
  "https://mp.weixin.qq.com/s/xxxxx" \
  -o /tmp/wx_article.html
```

**关键**：必须使用移动端User-Agent。桌面端UA和浏览器都会被微信的反爬验证码拦截。移动端UA能直接拿到4MB+的完整HTML。

### Step 3：提取正文

微信公众号文章的正文存储在JavaScript变量 `content_noencode` 中，格式为 `\x3c` 等十六进制转义的HTML。

```python
import re, html

with open('/tmp/wx_article.html', 'r') as f:
    data = f.read()

m = re.search(r"content_noencode:\s*'(.+?)',", data)
if m:
    raw = m.group(1)
    # 十六进制解码
    raw = re.sub(r'\\x([0-9a-fA-F]{2})', lambda m: chr(int(m.group(1), 16)), raw)
    # 去HTML标签
    text = re.sub(r'<[^>]+>', '', raw)
    text = re.sub(r'&[a-z]+;', '', text)
    text = re.sub(r'\s+', ' ', text).strip()
    print(text[:5000])
```

### Step 4：提取元信息

文章元信息也在HTML源码中：
- **公众号名称**：`id="js_name">XXX<`
- **标题**：`var msg_title = "XXX"`
- **发布时间**：`var publish_time = "XXX"` 或从 `s1s_context_info` 的 `publish_time` 字段获取

## 不可用的路径（避免浪费时间）

| 路径 | 原因 |
|------|------|
| 搜狗微信搜索 (weixin.sogou.com) | 浏览器和curl均被反爬拦截，验证码无法自动化 |
| 百度搜索公众号文章 | 浏览器验证码拦截 |
| 东方财富研报中心 | 三大券商报告不在前几页，翻页需大量人工操作 |
| 浏览器直接打开微信文章 | 触发"环境异常"验证码 |
| Firecrawl/web_search | 未配置API key |

## 补充：东方财富研报中心

如果只是需要研报列表（不要全文），东方财富仍可用：
- 个股研报：`https://data.eastmoney.com/report/stock.jshtml`
- 行业研报：`https://data.eastmoney.com/report/industry.jshtml`
- 页面的 `window.initdata` 变量包含第一页50条结构化数据，可被 `browser_console` 读取
- 问题：三大券商往往出现在靠后页码，翻页有技术困难

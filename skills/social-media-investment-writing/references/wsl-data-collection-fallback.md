# WSL环境下数据采集的降级策略

当 web_search 和 API 调用在 WSL 环境中不可用时（无VPN），按以下优先级降级。

## 适用场景

- 写作需要研报/新闻/产品动态等实时信息
- web_search 不可用或返回空
- delegate_task 子Agent API 报错（如 HTTP 402）

## 降级链路

### 第一层：浏览器直接访问科技媒体搜索

国内科技媒体（36氪、虎嗅、界面、CSDN）通常不需要VPN：

1. 用浏览器打开 `https://www.36kr.com/search/articles/<关键词>`
2. 从搜索结果快照中定位相关文章（标题+摘要可见）
3. 点击文章链接进入详情页
4. 使用 `browser_console` 提取全文

### 第二层：browser_console 文本提取（关键技巧）

36氪等SPA站点的链接点击可能不触发真实导航。这时直接用JS提取：

```
browser_console(expression="document.querySelector('article')?.innerText?.substring(0, 8000) || document.body.innerText.substring(0, 8000)")
```

这条命令的优点：
- 绕过DOM渲染和反爬机制
- 直接拿到纯文本，无需手动复制粘贴
- 8000字符截断保护上下文预算

### 第三层：搜索引擎替代

百度有CAPTCHA，搜狗有反爬。36kr的站内搜索是目前验证可用的方案。

## 已验证可行的信源

| 信源 | 方法 | 备注 |
|------|------|------|
| 36kr搜索 | browser_navigate + 搜索结果页 | 中文关键词用UTF-8 URL编码 |
| 36kr文章详情 | browser_click + browser_console提取 | 点击可能不跳转，用console提取 |
| Tech星球深度稿 | 通过36kr转载到达 | 36kr常有Tech星球等媒体授权转载 |

## 反例

不要尝试：
- Google/Bing curl（WSL无VPN直接超时）
- 百度直接搜索（CAPTCHA拦截）
- 搜狗直接搜索（反爬拦截）
- DuckDuckGo（WSL网络不可达）
- Python urllib 直接请求（同上）

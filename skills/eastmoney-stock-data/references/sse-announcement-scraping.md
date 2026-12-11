# 上交所公告爬取（浏览器方案）

替代 Tushare `anns_d`（8120积分返回40203）。

## 获取公告列表

```
browser_navigate → https://www.sse.com.cn/assortment/stock/list/info/announcement/index.shtml?productId={code}
browser_type ref=e101 → 股票代码（如688234）
browser_type ref=e104 → 开始日期（如2026-04-01）
browser_type ref=e105 → 结束日期（如2026-07-13）
browser_click ref=e102 → 查询
```

## 提取PDF URL（browser_console）

```javascript
(() => {
  const links = document.querySelectorAll('a');
  return JSON.stringify(
    [...links]
      .filter(a => a.href.includes('.pdf') && a.href.includes('static.sse.com.cn'))
      .map(a => {
        const row = a.closest('tr');
        return {
          title: a.textContent.trim().substring(0, 80),
          date: row?.cells[row.cells.length-1]?.textContent?.trim() || '',
          url: a.href
        };
      })
      .filter(item => item.title.length > 5) // 过滤空标题
  );
})()
```

## 公告分类识别（按标题关键词）

从公告标题即可判断风险等级，无需打开PDF：

| 关键词 | 风险等级 | 含义 |
|--------|:--:|------|
| 监管问询 | 🚨 | 年报有问题，交易所要求说明 |
| 更正 | 🚨 | 之前披露的数据要改 |
| 减持 | 🚨🚨 | 大股东在卖 |
| 异常波动 | ⚠️ | 股价涨跌太多被交易所关注 |
| 辞职 | ⚠️ | 高管/董事离职 |
| 募集资金延期 | ⚠️ | 扩产项目推迟 |
| 资金占用 | 🚨 | 关联方占款 |
| 募投项目 | — | 融资进度更新 |
| 股东大会/股东会 | — | 常规治理 |
| 投资者关系活动记录表 | ✅ | 管理层对外沟通（含业绩说明会） |

## PDF下载——已知限制

⚠️ **SSE PDF直链对curl做了严格反爬**：
- curl下载一律返回3872字节gzip压缩的错误页（非真实PDF）
- 浏览器内嵌阅读器可正常渲染
- **结论：curl无法下载SSE公告PDF，只能浏览器浏览**

## 文件验证

```bash
# 真实PDF > 50KB；假文件（SSE gzip错误）3872字节
find . -name "*.pdf" -size 3872c -delete
```

## 替代下载方案

- 东方财富数据中心：`data.eastmoney.com/notices/stock/688234.html`（可能有公告列表）
- 巨潮资讯网：`cninfo.com.cn`（证监会指定披露平台，curl友好）
- 用户手动下载后放入文件夹，用 `ocr-and-documents` 技能提取文本

# 东方财富研报数据获取

## 数据来源概览

| 来源 | 接口 | 权限要求 | 稳定性 |
|------|------|---------|--------|
| 东方财富数据中心Web | `window.initdata` 浏览器提取 | 无 | 高（页面可访问） |
| 东方财富API | `datacenter-web.eastmoney.com/api/data/v1/get` | 无 | 中（API端点直接访问可能受限） |
| Tushare research_report | `mcp_tushareMcp_research_report` | **需付费权限** (40203) | — |
| Tushare report_rc | `mcp_tushareMcp_report_rc` | 需积分 | 中（大数据量时易超时） |

## 东方财富数据中心Web提取（推荐方式）

### 核心原理

东方财富数据中心页面（`data.eastmoney.com/report/`）在页面渲染时会将第一页数据注入到全局变量 `window.initdata` 中。通过 `browser_console` 可直接读取已加载的数据。

### 页面入口

| 页面 | URL | `initdata` 结构 |
|------|-----|----------------|
| 个股研报 | `data.eastmoney.com/report/stock.jshtml` | `{hits, size, data: [{title, stockName, stockCode, orgCode, orgName, orgSName, publishDate, indus, ...}]}` |
| 行业研报 | `data.eastmoney.com/report/industry.jshtml` | 同上，但包含行业分类字段 |
| 策略报告 | `data.eastmoney.com/report/strategyreport.jshtml` | 同上 |
| 宏观研究 | `data.eastmoney.com/report/macroreport.jshtml` | 同上 |
| 券商晨报 | `data.eastmoney.com/report/morningreport.jshtml` | 同上 |

### 浏览器提取模板

```javascript
// 在 browser_console 中执行，从 window.initdata 读取已加载数据
var data = window.initdata.data || [];
// data 中每条记录的关键字段：
//   title: 报告标题
//   stockName: 股票名称
//   stockCode: 股票代码
//   orgName: 机构全称（如 "中信证券股份有限公司"）
//   orgSName: 机构简称（如 "中信证券"）
//   publishDate: 发布日期 "YYYY-MM-DD HH:mm:ss.SSS"
//   indus: 行业分类
//   orgCode: 机构代码

// 按机构筛选
var targets = ['中信证券', '中信建投', '中金公司'];
var filtered = data.filter(function(item) {
  var org = item.orgName || item.orgSName || '';
  return targets.some(function(t) { return org.indexOf(t) >= 0; });
});
```

### 关键发现

1. **机构名称格式**：`orgName` 是完整公司名（如"中信证券股份有限公司"），`orgSName` 是简称（如"中信证券"）。筛选时需同时检查两者，部分机构可能在全名中使用了更完整的表述。

2. **数据量问题**：2026年7月数据约33,264条，每页50条=666页。头部券商（中信、中金等）不一定出现在前几页——第1页（最新50条）中出现的机构以中小券商为主：国信证券、东吴证券、开源证券、国金证券等。

3. **分页机制**：分页控件使用 `href="javascript:"` + JS事件处理器。简单 `click()` 可能不触发数据重载——需要完整的鼠标事件模拟或直接调用底层API。

### 翻页技巧

分页控件在 `.pagerbox` 容器中，结构为：
```
<a class="active">1</a>
<a href="javascript:">2</a>
<a href="javascript:">3</a>
...
<a href="javascript:">下一页</a>
```

点击页码需要通过完整的UI交互或调用底层JS函数来触发数据重载。`browser_click` 配合正确的 `ref` 可能有效。

## 东方财富API端点（备用）

### 机构研报列表

```
GET https://datacenter-web.eastmoney.com/api/data/v1/get
  ?sortColumns=PUBLIC_DATE
  &sortTypes=-1
  &pageSize=50
  &pageNumber=1
  &reportName=RPT_ORG_REPORT_LIST
  &columns=ORG_NAME,REPORT_TITLE,PUBLIC_DATE,INDUSTRY_NAME
  &filter=(ORG_NAME like '%中信证券%')    // 机构名筛选
  &source=WEB
  &client=WEB
```

注意：
- `filter` 参数支持 SQL-like 语法：`(ORG_NAME like '%中信证券%')`
- 直接导航到JSON API端点时，浏览器可能渲染为空页（非HTML内容）
- 该API可能需要在东方财富网站上下文中通过XHR调用（Referer检查）

## Tushare备选方案

### research_report（需付费权限）

错误码 40203："抱歉，您没有接口(research_report)访问权限"

Tushare积分等级要求较高，需要付费升级。

### report_rc（券商盈利预测）

接口 `mcp_tushareMcp_report_rc` 可用于获取券商的盈利预测数据，包含 `org_name` 字段。

限制：
- 无日期范围过滤时容易超时（180s）
- 建议缩小 `start_date`/`end_date` 到2-3天范围
- 该接口主要是盈利预测数据，不是研究报告标题

## 替代方案

当以上方法均不可用时，可考虑：

1. **券商官网**：直接访问中信证券研究、中信建投研究、中金点睛的官方网站或微信公众号
2. **东方财富App热榜**：`mcp_tushareMcp_ths_hot` 可获取同花顺热榜中的研报信息
3. **搜索引擎**：用百度/Google搜索 `site:data.eastmoney.com/report 中信证券 2026`

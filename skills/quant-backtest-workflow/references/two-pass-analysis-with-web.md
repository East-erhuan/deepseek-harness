# 两轮分析 + 备选搜索 方法论

## 来源

2026-07-23 session：分析中信证券电子板块报告时，web_search 不可用导致第一轮分析偏差 35pp。

## 问题

Hermes `web_search` 需要 Firecrawl API key 配置。未配置时返回 "Web tools are not configured"。

## 解决方案

不要投降。用终端搜索作为备选：

```bash
# 方法1：ddgs CLI（DuckDuckGo Python 包）
ddgs text -k "半导体设备 招标 2026" -m 10

# 方法2：Python 直接调用
python -c "
from duckduckgo_search import DDGS
results = DDGS().text('半导体设备 招标 2026', max_results=10)
for r in results:
    print(f\"{r['title']}\n{r['href']}\n{r['body']}\n\")
"
```

`ddgs` 和 `duckduckgo_search` 已在当前环境安装（`pip3 list | grep ddg` 可验证）。

## 两轮分析法

**第一轮**（Tushare 财务/行情数据）→ 快速出初步结论
**第二轮**（Web 搜索补行业数据、招投标、价格变动等）→ 修正和深化

两轮间的结论差异可达 35pp（本次 session：一轮"60%无法验证"→二轮"75%数据支撑"）。

## 为什么重要

财务数据（Tushare）只能验证**已发生的事**。行业数据（Web）才能验证**正在发生的事**：
- 招投标数据（晶圆厂订单）
- 涨价通知（MLCC/CCL 厂商调价函）
- 行业报告（SEMI 全球设备市场预测）
- 政策动态（大基金二期投资方向）
- 产能数据（稼动率、交期延长）

第一轮几乎必然偏保守（缺信息→偏负面），**不要在第一轮后就交最终结论**。

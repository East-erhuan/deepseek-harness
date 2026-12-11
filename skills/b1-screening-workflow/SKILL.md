---
name: b1-screening-workflow
description: "B1 stock screening end-to-end workflow: get stock list → pre-filter → batch daily K-line → B1 algorithm → results. Excludes ST/BJ/newly-listed. Works with tushare MCP tools."
version: 1.0.0
author: Hermes Agent
metadata:
  hermes:
    tags: [stock, A股, screening, B1, tushare, workflow]
    related_skills: [stock-screening-b1, eastmoney-stock-data]
---

# B1 选股完整工作流

基于 B1 量价策略（底部放量启动 + 缩量回踩）的端到端选股流程。已通过深市全量实战验证。

## 工作流

```
Step 1: 获取股票列表 → Step 2: 批量初筛 → Step 3: 深度分析 → Step 4: 输出报告
```

---

## Step 1: 获取股票列表

使用 `mcp_tushareMcp_stock_basic`，按交易所+板块分批获取，用最少字段：

```
mcp_tushareMcp_stock_basic:
  exchange: 'SSE' 或 'SZSE'
  list_status: 'L'
  market: '主板' / '创业板' / '科创板'
  fields: ['ts_code', 'name', 'list_date']
```

**过滤规则**（在 execute_code 中处理）：
- 排除 name 含 `ST` 或 `*ST` 的股票
- 排除 ts_code 含 `.BJ` 的股票（北交所）
- 排除 list_date > 截止日前约 180 天的股票（上市不足 ~120 个交易日）
- 截止日计算公式：当前日期往前推约 180 个自然日

**实操提示**：
- 分4个板块调用：SSE主板、SZSE主板、SZSE创业板、SSE科创板
- 每次 MCP 调用用最少字段（ts_code, name, list_date）
- 用 execute_code 将所有板块合并、去重、过滤

---

## Step 2: 批量初筛（关键优化）

⚠️ **重要：bak_daily 必须分页获取。** 不带 ts_code 参数时全量数据一定被截断（840KB+）。使用 `limit` 和 `offset` 分页，每批 200 只：

```
mcp_tushareMcp_bak_daily:
  trade_date: 最近交易日 (YYYYMMDD)
  fields: ['ts_code','name','vol','total_mv','turn_over','close','pct_change']
  limit: 200
  offset: 0    # 然后 200, 400, 600... 直到返回空
```

全市场约 25 批，可并行 4 个 MCP 调用来加速。

用 `mcp_tushareMcp_bak_daily` 按日期获取全量快照，筛选活跃股：

```
mcp_tushareMcp_bak_daily:
  trade_date: 最近交易日 (YYYYMMDD)
  fields: ['ts_code','name','vol','total_mv','turn_over','close','pct_change']
```

建议分批次（每批 ~100 只股票），以免响应截断。

**初筛条件**：
- vol > 0（非停牌）
- turn_over > 3% 或 abs(pct_change) > 3%（交易活跃）
- total_mv > 30亿（流动性好的中大盘）

**得到 ~30-50 只候选股进行深度分析。**

---

## Step 3: 深度分析

对初筛候选股获取完整日K线（~120 个交易日，约 180 自然日）：

```
mcp_tushareMcp_daily:
  ts_code: 单只股票代码（如 '000582.SZ'）
  start_date: 往前推 180 天
  end_date: 最近交易日
```

**关键：每次只取 1-2 只股票，确保数据不被截断。每次 2 只并行调用。**

在 execute_code 中运行 B1 算法（来自 stock-screening-b1 技能）：

```python
def analyze_stock(klines, name="", code=""):
    # 1. 过滤停牌日（vol == 0）
    # 2. 计算成交量中位数（活跃日）
    # 3. 计算120日价格位阶（pos_pct ≤ 65% 或从高位回落）
    # 4. 找放量上涨日（vol > median × 3, pct_chg > 0）
    # 5. 合并为波段（间隔 ≤ 3天）
    # 6. 校验：波段涨幅 ≤ 100%
    # 7. 校验：放量倍率 ≥ 3x
    # 8. 校验：回调缩量 < 60%
    # 9. 校验：未跌破起涨点
    # 10. 综合评分
```

---

## Step 4: 输出报告

格式：

| 排名 | 代码 | 名称 | 评分 | 现价 | 位置% | 波段涨幅% | 放量倍数 | 缩量比 | 回调% |
|------|------|------|------|------|--------|-----------|----------|--------|--------|

附每只股票的关键数据和简要分析。

---

## 常见问题

1. **响应截断** — MCP 调用返回数据过大时被截断。解决：分小批次（1-2只/次）查询 daily；bak_daily 使用 limit/offset 分页。
2. **B1 条件严苛** — 三条件同时满足的股票极少。可适当放宽（如放量≥2x），标明"宽松版"
3. **涨停无量** — 涨停日 vol 低是正常现象，在计算中位数前排除一字板日
4. **次新股排除** — 注意 list_date 字段，上市不足 120 交易日的跳过
5. **强势市策略切换** — B1 设计用于震荡/弱势市场。当大盘处于强势上升期时（80%+ 股票在 120 日高位），应切换到 [B2 强势回调策略](b2-pullback-screening.md)，否则很难选出符合 B1 条件的标的。

---

## 验证清单

- [ ] 分4个板块获取股票列表
- [ ] 排除 ST/*ST/北交所/次新股
- [ ] 初筛用 bak_daily 按换手率/涨跌幅过滤
- [ ] 深度分析每次只取 1-2 只股票数据
- [ ] B1 算法三条件（低位、放量3x、缩量<60%）逐项校验
- [ ] 结果按评分降序排列
- [ ] 每只输出关键数值和日期

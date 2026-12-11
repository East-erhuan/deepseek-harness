# ETF 轮动策略框架

## 策略命名

**FLRT（金流轮动 / Flow Rotation）** — 资金流向驱动的 ETF 行业轮动。

## 五种主流范式

| 策略 | 年化 | 夏普 | 回撤 | 调仓 | 适合市场 |
|------|------|------|------|------|---------|
| 动量ETF轮动 | 18-25% | 0.8-1.2 | 18-25% | 周/月 | 趋势市 |
| 申万行业轮动 | 20-28% | 0.9-1.3 | 20-28% | 周/月 | 行业分化 |
| 双均线ETF | 15-20% | 0.7-1.0 | 15-22% | 每日 | 单边市 |
| 海龟ETF版 | 15-22% | 0.6-0.9 | 18-25% | 每日 | V型反转 |
| 大类资产轮动 | 10-15% | 1.2-1.8 | 8-12% | 月度 | 所有市场 |

## ETF 池筛选标准

**三条硬门槛**：
- 规模 ≥ 2亿份（fund_share 的 fd_share 字段）
- 日均成交 ≥ 3000万（fund_daily 的 amount 字段，单位是千元，阈值=30000）
- 成立 ≥ 6个月

**Tushare ETF 数据注意事项**：
- `pro.fund_basic(market='E')` 不加 ts_code 参数，全量拉取后 pandas 本地筛选
- `pro.fund_daily()` 不支持逗号分隔多代码，必须逐只调用；可用 `trade_date=` 单日快照
- `pro.fund_daily()` 返回降序（最新在前），需 `sort_values` 升序后再算收益率
- `pro.fund_share()` 用 `fields='ts_code,fd_share'`，`fd_share` 单位是万份
- 实际筛选结果：519 只（宽基 160 + 行业/主题 222 + 跨境 94 + 商品 43）

## 资金流向轮动实现

```python
# 多周期资金流向综合打分
for period in [1, 5, 10, 20]:
    flow[f'flow_{period}d'] = flow.groupby('industry')['net_amount'].transform(
        lambda x: x.rolling(period, min_periods=1).sum())
    flow[f'{period}d_rank'] = flow.groupby('date')[f'flow_{period}d'].rank(pct=True)

flow['flow_score'] = (flow['flow_1d_rank'] + flow['flow_5d_rank'] +
                      flow['flow_10d_rank'] + flow['flow_20d_rank']) / 4
```

注意事项：
- 数据源：`pro.moneyflow_ind_dc(trade_date=..., content_type='行业')`
- 东财行业名(508个) ≠ 申万行业名(31个)，需要模糊映射
- 24 只行业 ETF 有日线数据

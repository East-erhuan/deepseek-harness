# Tushare 数据接口常见陷阱

> 2026-06 实战踩坑记录

## 1. fund_daily 不支持多代码批量查询

**现象**：`pro.fund_daily(ts_code='510050.SH,510300.SH', ...)` 返回 0 行

**根因**：`fund_daily` 不支持逗号分隔的多代码查询。与 `pro.daily()` 不同。

**修复**：逐只查询，或使用 `trade_date=` 参数单日全量拉取后再过滤。

```python
# ✗ 不支持
df = pro.fund_daily(ts_code='510050.SH,510300.SH', start_date='20240101', end_date='20240105')

# ✓ 逐只
for code in codes:
    df = pro.fund_daily(ts_code=code, start_date='20240101', end_date='20240105')

# ✓ 单日全量（用于筛选场景）
df = pro.fund_daily(trade_date='20240616', fields='ts_code,amount')
```

## 2. fund_daily amount 单位是千元

**现象**：筛选 ETF 时设 `MIN_AMOUNT = 30000000`（以为单位是元），结果全军覆没。

**根因**：`fund_daily` 的 `amount` 字段单位是**千元**（和 `pro.daily()` 一致），不是元。

**修复**：3000 万成交额 = `MIN_AMOUNT = 30000`（千元）。

## 3. fund_basic ts_code 过滤不生效

**现象**：`pro.fund_basic(ts_code='510050.SH', market='E')` 返回空

**根因**：`fund_basic` 的 `ts_code` 参数在某些版本中过滤失效。

**修复**：不加 `ts_code` 参数，全量拉取后在 pandas 中过滤。

```python
# ✗ 可能返回空
df = pro.fund_basic(ts_code='510050.SH', market='E')

# ✓ 全量拉取再过滤
df = pro.fund_basic(market='E')
df = df[df['ts_code'] == '510050.SH']
```

## 4. index_daily 数据是倒序的

**现象**：用 `pct_change().shift(-1)` 算次日收益，结果反了。

**根因**：`pro.index_daily()` 返回的数据默认按 `trade_date` **降序**排列（最新在前）。

**修复**：务必 `sort_values('trade_date')` 升序排列后再计算。

```python
df = pro.index_daily(ts_code='000300.SH', start_date='20200101', end_date='20251231')
df = df.sort_values('trade_date')  # 必须升序！
df['next_ret'] = df['close'].pct_change().shift(-1)
```

## 5. index_weight 是月度数据

**现象**：用当日日期查 `index_weight` 返回空。

**根因**：`index_weight` 只在每月初更新一次成分股权重。

**修复**：用 `start_date` 和 `end_date` 覆盖最近一月，而不是指定单日。

```python
# ✗ 可能空
df = pro.index_weight(index_code='000300.SH', trade_date='20260616')

# ✓ 区间查询
df = pro.index_weight(index_code='000300.SH', start_date='20260501', end_date='20260616')
```

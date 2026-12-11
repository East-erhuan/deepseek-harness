# Tushare ETF 数据 API 关键坑

> 基于 2026-06-16 实战发现的三大异步 API bug

## 1. `fund_daily` 不支持多代码批量查询

**症状**：`pro.fund_daily(ts_code='510050.SH,510300.SH', ...)` 返回 0 行，无报错

**根因**：`fund_daily` 的 `ts_code` 参数不支持逗号分隔的多代码。单只代码正常返回数据。

**解决方案 A（逐只调用）**：
```python
for code in codes:
    df = pro.fund_daily(ts_code=code, start_date='...', end_date='...')
```

**解决方案 B（单日快照，推荐）**：
```python
# 不传 ts_code，用 trade_date 拉全市场单日快照
df = pro.fund_daily(trade_date='20260616', fields='ts_code,amount')
```

逐只调用适合获取历史数据（回测用），单日快照适合筛选/过滤（只需要近期成交额）。

## 2. `fund_daily` 的 `amount` 单位是千元

**症状**：过滤条件 `amount > 3e7`（3000 万元）筛不出任何 ETF

**根因**：与 `pro.daily()`（股票日线）一样，`fund_daily` 的 `amount` 字段单位是**千元**。
- 3000 万元 = 30000 千元 → 过滤条件应为 `amount > 30000`
- 510050.SH 日均 2419725 千元 ≈ 24.2 亿元 ✓

**正确阈值对照表**：
| 含义 | 元 | amount 字段值 |
|------|-----|-------------|
| 1000 万 | 10,000,000 | 10000 |
| 3000 万 | 30,000,000 | 30000 |
| 1 亿 | 100,000,000 | 100000 |
| 10 亿 | 1,000,000,000 | 1000000 |

## 3. `fund_basic` 的 `ts_code` 过滤同样不支持多代码

**症状**：`pro.fund_basic(ts_code='510050.SH,510300.SH', market='E')` 返回空

**解决方案**：拉全量后本地过滤
```python
df = pro.fund_basic(market='E')  # 全量，约 2800 只
df = df[df['ts_code'].isin(my_codes)]  # 本地过滤
```

## 4. `fund_share` 的 `fd_share` 单位是万份

份额 2 亿份 = `fd_share >= 20000`（万份）

规模可通过 `fd_share × unit_nav` 近似计算（`unit_nav` 来自 `fund_nav` 接口），但筛选时直接用份额门槛 + 成交额门槛通常已足够。

## 5. ETF 分类逻辑

Tushare 的 `fund_basic.fund_type` 只区分"股票型/债券型/货币型"，不区分宽基/行业/跨境。需按名称关键词手动分类：

```python
if '沪深300' in name or '上证50' in name: cat = '宽基'
elif '恒生' in name or '纳指' in name: cat = '跨境'
elif '黄金' in name: cat = '商品'
else: cat = '行业/主题'
```

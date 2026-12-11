# 股票池生存者验证与重建

## 问题

本地SQLite数据库的 `daily` 表按需增量拉取，早期池子文件创建后不再更新，导致大量股票已退市但仍在池子中。

**实测案例**：
- `main_board_stocks.txt`（500只）：465只在2025年无数据（退市）
- `all2000_stocks.txt`（旧版，按代码排序）：前500只仅35只有2025H1数据，全2000只仅124只有2025数据

**症状**：回测某窗口只有7个交易日 → `len(test_dates) < 10` → 窗口被跳过

## 验证方法

```python
# 检查池子股票在各年的数据覆盖
pool_set = set(codes)
df = pd.read_sql("SELECT ts_code, trade_date FROM daily WHERE trade_date >= '20230101'", conn)
df_pool = df[df['ts_code'].isin(pool_set)]

for year in [2023, 2024, 2025]:
    yd = df_pool[(df_pool['trade_date'] >= f'{year}0101') & (df_pool['trade_date'] <= f'{year}1231')]
    print(f'{year}: {yd.ts_code.nunique()}/{len(codes)} stocks')
```

## 重建方案

### 方法一：生存者池（回测用）

取有完整历史覆盖的股票：

```python
query = '''
SELECT ts_code FROM daily 
WHERE trade_date >= '20230101' AND trade_date <= '20250630'
GROUP BY ts_code
HAVING COUNT(DISTINCT CASE WHEN trade_date < '20240101' THEN trade_date END) >= 50
   AND COUNT(DISTINCT CASE WHEN trade_date >= '20240101' AND trade_date < '20250101' THEN trade_date END) >= 50
   AND COUNT(DISTINCT CASE WHEN trade_date >= '20250101' THEN trade_date END) >= 20
ORDER BY ts_code
'''
```

宽松阈值(50/50/20)可得160只，严格(100/100/40)可得134只。

### 方法二：活跃度排序池（生产用）

按最近1.5年的日均成交额排序取Top2000：

```sql
SELECT ts_code, COUNT(*) as n_days, AVG(close * vol * 100) as avg_turnover
FROM daily 
WHERE trade_date >= '20250101' AND trade_date <= '20260630'
  AND close > 0 AND vol > 0
GROUP BY ts_code
HAVING n_days >= 100
ORDER BY avg_turnover DESC
LIMIT 2000
```

⚠️ **重要**：`amount` 字段单位不一致（与 `close*vol*100` 比值约1006倍），不可直接用 `AVG(amount)` 排序。需使用 `close * vol * 100` 计算真实成交额。

2026-07-03 已生成新版 `all2000_stocks.txt`：2000只，日均成交2.8亿~203亿，1984/2000只≥200天数据。

### 方法三：按总交易日排序

```sql
SELECT ts_code, COUNT(*) as n FROM daily 
WHERE trade_date >= '20230101' AND trade_date <= '20250630' 
GROUP BY ts_code ORDER BY n DESC LIMIT 500
```

已生成 `survivor_pool.txt`（269~601天/只，覆盖完整2023-2026）。

## 数据分布不对称

DB中 `daily` 表数据分布不均——2025H1只有514只股票有数据，但2025H2+2026H1有5500+只。这是增量拉取的时间差造成的。对回测有影响（跨年窗口数据稀疏），对当前生产训练影响较小（训练截止2026-03-31，池子均815天数据）。

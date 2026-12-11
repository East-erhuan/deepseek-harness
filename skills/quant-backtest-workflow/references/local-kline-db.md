# 本地日线数据库

> 避免每次回测重新从 Tushare 拉数据

## 数据库结构

单文件 SQLite：`local_kline.db`（~600MB，416 万行）

```sql
CREATE TABLE daily (
    ts_code TEXT NOT NULL,
    trade_date TEXT NOT NULL,
    open REAL, high REAL, low REAL, close REAL,
    vol REAL, amount REAL,
    PRIMARY KEY (ts_code, trade_date)
);
```

覆盖：5462 只 A 股 × 2019-2025 日线 OHLCV。

### ETF 日线表

```sql
CREATE TABLE etf_daily (
    ts_code TEXT NOT NULL, trade_date TEXT NOT NULL,
    open REAL, high REAL, low REAL, close REAL,
    vol REAL, amount REAL,
    PRIMARY KEY (ts_code, trade_date)
);
```

覆盖主流宽基/行业/主题 ETF（约 500+ 只 × 2019-至今）。读取方式同上，表名为 `etf_daily`。

## 使用方法

### 回测脚本读取（替代 Tushare API）

```python
import sqlite3, pandas as pd

def load_local(codes, start_date, end_date):
    conn = sqlite3.connect('local_kline.db')
    df = pd.read_sql(f'''
        SELECT ts_code, trade_date, open, high, low, close, vol, amount
        FROM daily 
        WHERE ts_code IN ({','.join(['?']*len(codes))})
        AND trade_date >= ? AND trade_date <= ?
        ORDER BY ts_code, trade_date
    ''', conn, params=codes + [start_date, end_date])
    conn.close()
    df['trade_date'] = pd.to_datetime(df['trade_date'])
    return df
```

### 每日更新

```bash
python local_db.py update   # 增量拉最新1天
```

### 全量重建

```bash
python local_db.py rebuild  # 重新拉全量（数据源变更时）
```

## 实现脚本

核心文件：`local_db.py`

三个命令：
- `rebuild` — 拉取全量 A 股日线（5000+ 只 × 7 年，约 30 分钟）
- `update` — 增量更新到最新交易日（秒级）
- `status` — 查看数据库统计

依赖：Tushare Pro token（仅重建时需要）。

## 收益

回测脚本从"等 Tushare 逐只拉数据（分钟级）"变为"一次 SQL 查询（秒级）"，迭代速度提升 10-50 倍。

## ⚠️ 关键陷阱：日期格式

**`trade_date` 在数据库中存储为 `YYYYMMDD` 格式（纯数字，无横线）**。SQL 查询中如果使用 `YYYY-MM-DD` 格式（带横线），字符串比较会出错：

- `'2025-12-31'` < `'20250102'` — 因为 `-` (ASCII 45) < `0` (ASCII 48)
- 结果：带横线的日期条件会**静默排除大量数据**，没有任何报错

**正确写法**：
```python
# ❌ 错误 — 带横线会静默丢数据
df = pd.read_sql("SELECT * FROM daily WHERE trade_date >= '2021-01-01' AND trade_date <= '2025-12-31'", conn)

# ✅ 正确 — 纯数字格式
df = pd.read_sql("SELECT * FROM daily WHERE trade_date >= '20210101' AND trade_date <= '20251231'", conn)
```

**已确认受影响**：2025年全年数据在 `trade_date <= '2025-12-31'` 查询中被完全排除，而 `trade_date <= '20260618'` 反而正常（因为 '20260618' > 所有 2025 日期）。

## ⚠️ 关键陷阱：`etf_daily` 表不会自动更新

**`local_db.py update` 只更新 `daily` 表（A股股票），不更新 `etf_daily` 表。** ETF 模拟盘（如风格轮动 v4）从 `etf_daily` 读取价格数据。如果 `etf_daily` 过期，模拟盘脚本会一直认为"今天 = 最后数据日"，跳过结算。

**症状**：连续多天收益率显示为 0%，`trade_log.csv` 只有表头。

**诊断**：
```python
import sqlite3
conn = sqlite3.connect('local_kline.db')
print(conn.execute("SELECT MAX(trade_date) FROM etf_daily").fetchone())
# 如果日期是几天前 → etf_daily 过期
```

**修复**：`local_db.py` 的 `cmd_update()` 中已新增 `update_etf()` 函数，在增量更新 A 股日线后自动拉取 5 个轮动 ETF 的日线数据。ETF 更新时间使用 `etf_daily` 表自己的最新日期（非 `daily` 表的），确保不会漏补。修复后每日 cron 自动覆盖两者。

**验证修复**：手动运行 `python local_db.py update`，检查 `etf_daily` 最新日期是否更新到最近交易日。

## ⚠️ WSL 跨文件系统性能陷阱

**数据库在 Windows 磁盘（`E:/`）时，SQLite 查询和 pandas pivot 操作会极慢（10-100x）。**

- 症状：`pd.read_sql(...)` 758 秒，`df.pivot()` 超时，逐股因子计算超时
- 原因：WSL 通过 9P 协议访问 Windows NTFS 文件系统，随机 I/O 延迟极高
- 修复：将数据库复制到 Linux 原生文件系统（`/tmp/` 或 `~/`）

```bash
# 回测前先复制到本地
cp "E:/HERMES DOC/quant/local_kline.db" /tmp/local_kline.db

# 脚本中使用 /tmp/ 路径
DB_PATH = '/tmp/local_kline.db'
```

**实测对比**（100 股 pivot + 因子计算）：
- `E:/` 路径：>300 秒超时
- `/tmp/` 路径：9 秒完成

**注意**：生产环境的 cron job 应使用 `E:/` 路径（保证持久化），仅回测/优化脚本需要本地路径。

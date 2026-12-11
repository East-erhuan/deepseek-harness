---
name: quant-data-integrity-check
description: 量化数据库完整性诊断工作流。用于检查本地 SQLite 行情数据库是否完整，识别同步中断、数据缺口、配置变更等异常。触发：用户担心数据不完整、策略回测结果可疑、数据同步后验证。
author: alex_yi
version: 1.0.0
requirements:
  python: 3.7+
  packages:
    - sqlite3（标准库）
---

# 量化数据库完整性检查

系统化诊断本地量化数据库，确认同步是否完整、数据是否有缺口。

## 触发条件
- 用户担心数据不完整（如电脑关机导致同步断点）
- 策略回测异常，怀疑底层数据问题
- 定期巡检

## 检查步骤

### Step 1: 定位并检查文件
```bash
find "E:/HERMES DOC/quant" -name "*.db" | xargs ls -lh
```
记录每个 .db 文件的大小。0 字节文件 = 未初始化/已损坏。

### Step 2: 表结构 + 行数
对每个非零字节数据库：
```sql
SELECT name FROM sqlite_master WHERE type='table';
SELECT COUNT(*) FROM <table>;
```

### Step 3: 日期范围
```sql
SELECT MIN(trade_date), MAX(trade_date), COUNT(DISTINCT trade_date)
FROM daily;
```
确认覆盖预期区间。当前系统基准：2019-01-02 至今。

### Step 4: 每日股票数趋势 — 核心异常检测
这是最关键的检查。数据同步中断的最明显信号：某天股票数骤降。
```sql
SELECT trade_date, COUNT(*) as cnt FROM daily
GROUP BY trade_date HAVING cnt < 5000
ORDER BY trade_date;
```
- 早期天数股票少（2019年70-100只，逐年增长）→ 正常
- **近期某天从5500骤降到几十** → 同步中断
- 最近3个月每天应在5400-5550区间，±100波动正常

### Step 5: 按月汇总
快速定位问题月份：
```sql
SELECT substr(trade_date,1,6) as mon, COUNT(DISTINCT trade_date) days,
       MIN(cnt), MAX(cnt), ROUND(AVG(cnt))
FROM (SELECT trade_date, COUNT(*) as cnt FROM daily GROUP BY trade_date)
WHERE trade_date >= '<6个月前>'
GROUP BY mon ORDER BY mon;
```

### Step 6: 检查其他表（ETF/基金等）
对每个数据表重复 Step 4-5。重点看数据量是否有"断崖"——某天起数量突然从正常值跌到个位数。

### Step 7: 交叉验证同步脚本
若有定时同步任务，查看脚本配置：
- 硬编码标的列表是否匹配数据库内容
- 增量更新的起始日期逻辑
- `meta` 表的 `last_update` 时间

## 常见异常及判读

| 现象 | 判读 | 
|------|------|
| 某天起个股数骤降 | 同步中断（当天关机/网络断开） |
| ETF数从300降到5 | 脚本硬编码了5只核心ETF（如510300等），非bug |
| 0字节数据库 | 从未初始化，或被误删后重建为空 |
| 最近几天数据缺失 | cron未触发，或Tushare限流 |
| 数据整体完整但中间某天少几百只 | 当天网络不稳定，部分批次丢失 |

## 快速诊断一行命令

```bash
cd "E:/HERMES DOC/quant" && python3 -c "
import sqlite3
conn = sqlite3.connect('local_kline.db')
r = conn.execute(\"SELECT MIN(trade_date), MAX(trade_date), COUNT(DISTINCT trade_date), COUNT(*) FROM daily\").fetchone()
print(f'日期: {r[0]}~{r[1]}, {r[2]}天, {r[3]}行')
# 检查最近3个月的日均股票数
for row in conn.execute('''
    SELECT substr(trade_date,1,6) as m, MIN(c), MAX(c), ROUND(AVG(c))
    FROM (SELECT trade_date, COUNT(*) c FROM daily GROUP BY trade_date)
    WHERE trade_date >= \"20260401\" GROUP BY m
'''):
    print(f'  {row[0]}: {row[1]}~{row[2]}, 均值{row[3]}')
conn.close()
"
```

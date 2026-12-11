# 模拟盘执行模型 v5: pending_orders 两阶段消除 look-ahead

> 来源: 2026-07-16 session — qa191 + style 两个策略同时修复
> 文件: `模拟盘/qa191_paper.py`, `模拟盘/style_paper.py`

## Bug: Same-Day Look-Ahead

v4 脚本用 D 日 close 计算信号后，用同一天 D 日 open 执行交易：

```
D日 close 出信号 → D日 open 买入 ← 不可能
```

**影响**: v4 累计 +13.14% 至少一半来自此偏差。例: 7/14 FG 从 6.4 飙升到 47.2，脚本"预知"反弹后回头用开盘价买入，单日 +7.77%。

## Fix: pending_orders 两阶段状态机

```
Phase 1: 执行昨日指令
  └─ 加载 pending_orders.json（昨日 close 计算的信号）
  └─ 用今日 open 执行买卖
  └─ 记录交割单，删除 pending ← 防重放

Phase 2: 计算今日信号  
  └─ 用今日 close 计算 FG + 因子 + 选股
  └─ 保存到 pending_orders.json（下次执行）
```

**运行时间不变 (17:00)，pending 文件桥接两天。**

## 关键设计

| 决策 | 原因 |
|------|------|
| 首次运行不执行 | 只保存信号; 第二天才开始交易 |
| 执行后删除 pending | 防止重复结算 |
| 状态切换 bypass FREQ | 空仓↔持仓必须即时响应 |
| `pos['last_date']` = exec_date | 防止同日重复执行 |

## 状态重置

v5 部署时:
- `position.json` → 初始 100 万
- `trade_log.csv` → 清空
- v4 日志备份 → `trade_log_v4_backup_20260716.csv`
- 旧 corrupted 文件 → 已删除
- 旧子目录 (qa191-0702/csi500) → 已删除

## 相关坑：股票池历史断层

WF 回测使用 all2000_stocks.txt（当前流动性 Top2000），但很多股票 2024 年中才上市，导致 2023-2024 窗口无数据。

**症状**：test=41 行（预期 ~10,000），窗口被跳过。

**修复**：过滤 `first_trade_date <= '2023-03-01'` 只保留老股。

## 相关坑：WF 引擎 dates 类型

`sorted(df['trade_date'].unique())` 返回 Python `list[Timestamp]`。

**症状**：`dates[dates <= train_end]` → TypeError。

**修复**：`pd.DatetimeIndex(dates)` 再做布尔索引。

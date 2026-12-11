# 消除前瞻偏差: pending_orders 两阶段模式

> 适用: 所有"T日收盘信号 → T+1日开盘执行"的模拟盘/回测场景

## 问题

T日close计算信号后，用同一天open执行买入——这是先知交易，不可能。

## 解决方案: pending_orders 桥接模式

```
D日17:00运行:
  Phase 1: 加载pending_orders.json(D-1日信号) → 用今日open执行 → 删pending
  Phase 2: 用今日close算信号 → 保存新pending(D+1日执行)
首次运行: 不执行交易, 仅保存信号
```

## 关键点

- signal_date=最新完整收盘日, exec_date=实际执行日
- 执行后删pending防重放
- 首次无pending, 仅保存信号
- v4旧交割单备份为trade_log_v4_backup_YYYYMMDD.csv

## 影响

QA191修复前累计+13.14%→重置为0。风格轮动v4同样问题，同模式修复。

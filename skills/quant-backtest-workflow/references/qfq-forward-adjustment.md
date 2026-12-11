# 前复权 (Forward Price Adjustment) — A股量化数据的强制性数据卫生

2026-08 发现：整个量化底座（QA191 / Vanguard / 风格轮动 / TRDR CSI500）此前全部使用**不复权价**，这是系统性的数据污染源。

## 为什么必须前复权

Tushare `pro.daily()` 返回**不复权价**。除权日（分红/送转）价格跳空，`pct_change()` 会把跳空误算成真实涨跌：

| 污染点 | 例子 | 严重度 |
|---|---|---|
| 动量因子 (ret_1m/3m/6m, mom_Xd) | 10送10 除权日价格腰斩 → 假 -50% 收益 | 高 |
| fwd_ret 标签（训练目标） | 除权日假跌被当成真实未来收益 | 高 |
| 波动率/偏度因子 (vol/skew) | 假跳空推高 vol、skew | 中 |
| PE/PB 估值因子 | 除权后 close 突变 → 估值跳变 | 中 |
| 回测收益率 | 持仓期跨越除权日，收益算错 | 高 |

高分红的银行股、高送转的中小盘股影响最大。QA191 是全A2000选股，中小盘高送转最多，受污染最重。

## 前复权公式

```
qfq = 原价 × 当日adj_factor / 最新adj_factor
```

- 最新交易日 ratio=1，现价 = 除权收盘价（与 daily_basic 筛选口径一致）
- OHLC 全部转换，`vol` 和 `amount` **不转换**（成交额是相对比值指标，除权影响可忽略）
- `amount` 字段单位是千元，`total_mv` 是万元——勿混用

## 验证方法（每次改数据口径必做）

找一只确定有除权的票（如 600519.SH 茅台 2025-12-19 分红除权日），对比除权日前后跳变：

```python
# 前复权后除权日跳变应 ≈ 真实涨跌（±0.x%），而非 -1.5%/-3.6% 的假跌
d = df.sort_values('trade_date')
i = d.index.get_loc(d[d['trade_date']=='20251219'].index[0])
jump = (d.iloc[i]['close'] / d.iloc[i-1]['close'] - 1) * 100  # 应为 +0.2% 左右
```

不复权时茅台该日跳变 -1.5%，前复权后 +0.21%。用这个已知锚点验证任何复权实现。

## 数据层统一做，不在策略层散落

关键架构决策：**在数据接口层统一前复权，一处修复全链路生效**，而不是逐个策略脚本改。

- `qfq_loader.py`（quant 根目录）：`load_qfq(db_path, codes, start, end, cols)` 公共函数，读 daily + adj_factor，merge 后前复权。Vanguard 系列、TRDR 等直接读库的脚本统一调用它。
- `data/store.py` 的 `get_daily()` 加 `qfq: bool = True` 参数（默认开启），QA191 链路自动生效。

## adj_factor 数据获取

```python
# 横截面接口，单日全市场 0.1s（比逐只拉快两个数量级）
df = pro.adj_factor(trade_date='20260820')  # 字段: ts_code, trade_date, adj_factor
```

首次全量 2019 至今约 900 万行，横截面逐日拉约 75 分钟（含 0.04s sleep 限流）。之后 `local_db.py update` 增量同步（每天 1 天数据秒级）。

## 陷阱：/tmp 副本机制导致旧副本缺新表

QA191 模拟盘 cron 会先 `cp local_kline.db /tmp/local_kline.db` 再跑（避免与 18:10 DB 更新 cron 的锁竞争）。但 /tmp 副本是**上次 cron 运行时的快照**——新增 `adj_factor` 表后，旧副本没有这张表。

症状：`store.get_daily()` 报 `sqlite3.OperationalError: no such table: adj_factor`。

修复（两层）：
1. 立即 `cp` 最新主库到 /tmp 消除旧副本
2. `store.py` 的 get_daily 加容错：读 adj_factor 表失败时回退到主库 `MAIN_DB` 读（`try/except` + 重新 `sqlite3.connect(MAIN_DB)`）

## 前复权后必须重训模型

前复权改变了历史因子值，QA191/Vanguard 的 XGBoost 模型是在旧数据（不复权）上训练的。改造后：

1. 旧模型 + 新数据 = 口径不一致，预测失真
2. 回测数字会变（这才是真实的）
3. 需尽快手动触发一次模型重训，让模型对齐新数据口径

## 性能陷阱：`WHERE ts_code IN (N个占位符)` 慢查询

`load_qfq` 第一版用 `WHERE ts_code IN (?,?,...2000个) AND trade_date >= ...` 读 daily + adj_factor，实测拉 2000 只股票要 **14 分钟**才出数据，看起来像卡死。

根因：SQLite 对 `IN (2000个)` 不做全表扫描，而是对 `idx_code` 索引做 2000 次 B-tree 随机查找。2000 次随机 I/O（且库在 /mnt/e 的 NTFS 经 9p 挂载，随机读更慢）远慢于一次顺序全表扫描。

修复：读全表（只按日期范围过滤），pandas 里 `isin` 过滤：

```python
# 慢（14 分钟）：WHERE IN 2000 个占位符
daily = pd.read_sql(f"SELECT ... FROM daily WHERE ts_code IN ({phs}) AND trade_date >= '{start}'", conn, params=codes)

# 快（58 秒）：日期范围读全表 + pandas isin
code_set = set(codes)
daily = pd.read_sql(f"SELECT ... FROM daily WHERE trade_date >= '{start}'", conn)
adj = pd.read_sql(f"SELECT ts_code, trade_date, adj_factor FROM adj_factor WHERE trade_date >= '{start}'", conn)
daily = daily[daily['ts_code'].isin(code_set)]
adj = adj[adj['ts_code'].isin(code_set)]
```

规则：
- 批量读（>几十只）→ 日期范围读全表 + pandas `isin` 过滤，快 10 倍以上
- 单只股票 → `ts_code=?` 走索引，快
- 判断进程是否卡死：`ps -p <pid> -o pcpu` —— 若 CPU 10% 左右说明在慢 I/O 干活而非死锁，但 14 分钟仍应优化而非干等

## 相关文件

- `quant/qfq_loader.py` — 前复权加载公共函数（load_qfq / load_qfq_single）
- `quant/local_db.py` — 已集成 adj_factor 表 + 增量更新
- `quant/data/store.py` — get_daily(qfq=True) 默认前复权 + /tmp 副本容错

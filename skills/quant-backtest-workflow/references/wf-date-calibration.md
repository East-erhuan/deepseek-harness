# WF窗口日期校准

## 问题

Walk-Forward窗口边界使用硬编码日历日（如 `2024-01-01`、`2025-01-01`），但元旦/春节等假期非交易日，`all_dates` 中无对应条目，导致 `test_dates` 为空，窗口静默跳过。

**实测**：6个WF窗口中有2个（2024H1、2025H1）因元旦假期被跳过，回测只剩4个有效窗口。

## 修复

从DB获取实际交易日列表，用 `_nearest_trade_date()` 校准所有窗口边界：

```python
def _get_trade_dates():
    conn = sqlite3.connect(DB_PATH)
    all_dates = pd.read_sql(
        "SELECT DISTINCT trade_date FROM daily WHERE trade_date >= '20200101' ORDER BY trade_date",
        conn
    )['trade_date'].tolist()
    conn.close()
    return [pd.Timestamp(str(d)) for d in all_dates]

def _nearest_trade_date(target, trade_dates, direction='prev'):
    """direction: 'prev'(≤target) 或 'next'(≥target)"""
    target = pd.Timestamp(target)
    if direction == 'prev':
        candidates = [d for d in trade_dates if d <= target]
        return candidates[-1] if candidates else trade_dates[0]
    else:
        candidates = [d for d in trade_dates if d >= target]
        return candidates[0] if candidates else trade_dates[-1]
```

校准逻辑：
- `train_end`：向前找 ≤ 目标日的最近交易日
- `test_start`：向后找 ≥ 目标日的最近交易日
- `test_end`：向前找 ≤ 目标日的最近交易日

**校准前后对比**：

```
W2: test_start 2024-01-01(元旦) → 2024-01-02(首个交易日)
W4: test_start 2025-01-01(元旦) → 2025-01-02(首个交易日)
W6: test_start 2026-01-01(元旦) → 2026-01-05(首个交易日)
```

## Purge 间隔修复

同日修复了Purge未真正生效的bug。原代码计算了 `purge_end` 但从未应用到测试集过滤：

```python
# ❌ 原代码：purge_end 计算但未使用
purge_end = pd.Timestamp(train_end) + pd.Timedelta(days=PURGE_DAYS)
test_dates = feat_df['trade_date'] >= pd.Timestamp(test_start)

# ✅ 修复后：测试集排除Purge窗口
test_start_effective = max(pd.Timestamp(test_start), purge_end)
test_dates = feat_df['trade_date'] >= test_start_effective
```

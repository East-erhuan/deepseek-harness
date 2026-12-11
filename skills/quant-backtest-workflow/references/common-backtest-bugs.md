# 量化回测常见 Bug 速查

> 基于 B2 策略五版迭代的真实教训

## Bug 1：ret vs next_ret —— 回测收益日期错位

**症状**：所有策略版本都 -60% ~ -96% 年化，但信号抽样显示有正超额。

**根因**：`daily_ret = portfolio.groupby('date')['ret'].mean()` 用了当天收益。策略在 T 日收盘后选股，收益应来自 T→T+1。

**检查**：
```python
df['next_ret'] = df.groupby('ts_code')['ret'].shift(-1)
selected = df[df['selected']]
print(selected['next_ret'].mean())  # 应 > 全市场均值
```

**修复**：所有回测用 `next_ret`。

---

## Bug 2：信号方向反 —— pull_r 加分逻辑错误

**症状**：V2/V3 策略在牛市中选"跌最狠"的股票，年化 -60%。

**根因**：`pull_r = rank(-pull_5)` — pull_5 是一5日跌幅（负数），取负后变正数。跌幅最大的股票 pull_r 最高，被策略选为最优。

**修复思路**：
1. 反转排名方向 → `(1 - pull_r)` 
2. 或加过滤 → 排除跌幅超阈值的
3. 或改为"温和回调"信号 → `rank(abs(pull_5), ascending=False)` 配合反转

**验证**：抽样打印选中股的 `pull_5`，确认选的是温和回调而非暴跌。

---

## Bug 3：过滤太松 —— 假信号淹没真信号

**症状**：日均选中股票少（<5 只）或多而无用（信号质量差）。

**根因**：`uptrend = mom_60 > 0` 太松——大市年化+25%时，涨 0.1% 也算"趋势向上"。

**修复**：提高阈值，如 `mom_60 > 0.02`（60日涨 2%）。

---

## Bug 4：变相过拟合 —— 用同一段数据反复调参

**症状**：调参后回测漂亮，实盘惨不忍睹。

**根因**：所有调整都在同一段历史上做，本质是过拟合。

**预防**：
- 留一段数据做样本外（如用 2020-2023 调参，2024-2025 验证）
- 参数敏感度分析：改 1% 参数，收益是否剧烈变化
- 至少 3 年回测历史，覆盖牛/熊/震荡市

---

## Bug 5：环境与数据问题

### Pandas 3.0 groupby().apply() 丢列
**症状**：`df = df.groupby('date', group_keys=False).apply(func)` 之后 `df.groupby('date')` 报 `KeyError: 'date'`。

**根因**：Pandas ≥ 3.0 的 `groupby().apply()` 可能不保留分组键列。

**修复**：改用 `groupby().rank()` 或 `groupby().transform()` 代替 `apply()`：
```python
# WRONG — may lose 'date' in pandas 3.0:
df = df.groupby('date', group_keys=False).apply(lambda d: d.assign(rank=d['mom'].rank()))

# CORRECT — works in all versions:
df['rank'] = df.groupby('date')['mom'].rank(pct=True, ascending=True)
```

### Tushare Token 未设置
MCP 连通但 `pro.daily()` 返回空。检查 `ts.set_token()`。

### 腾讯 API 前缀错误
- 上海：`sh`（60xxxx, 688xxx）
- 深圳：`sz`（00xxxx, 30xxxx）
- 北交所：`bj`

### 成交量单位
腾讯 API 返回的成交量单位是**手**（1手=100股）。

---

## Bug 6：local_kline.db 数据字段单位陷阱

### amount 单位是千元
`amount` 字段存储的是千元，不是元。茅台一天成交约 500亿 → 数据库值为 ~5,000,000（千元）。

**症状**：`amount > 10000000`（以为在筛 >1000万）实际筛的是 >1000万 千元 = >100亿，只剩 51 只股票。

**修复**：`amount > 10000`（10000 千元 = 1000万元）。

### total_mv 单位是万元
`daily_basic.total_mv` 存储的是万元。平安银行市值 ~3200亿 → 数据库值 ~3.2e7（万元）。

**修复**：市值过滤用万元单位，如 50亿 = 500000 万元。

### debt_to_assets 是百分比值
`fina_indicator.debt_to_assets` 存储的是百分比值（如 46.59 表示 46.59%），不是小数比率（0.4659）。

**症状**：`debt_to_assets <= 0.70` 过滤掉所有股票（所有值都是 1-124 范围）。

**修复**：`debt_to_assets <= 70`。

---

## Bug 7：pandas int Series 被当成整数索引

**症状**：
```python
df['signal'] = (df['cond1'] & df['cond2']).astype(int)  # → 0/1 int64
df[df['signal']]  # KeyError: None of [0, 0, 0...] are in columns
```

**根因**：int64 类型的 Series（0/1）被 pandas 当成整数行标签索引，而不是布尔掩码。

**修复**：
```python
df['signal'] = df['signal'].astype(bool)  # 或直接用 .loc
df.loc[df['signal'].astype(bool)]
```

---

## Bug 8：重复变量定义覆盖

**症状**：模块顶部定义了 `MAX_DEBT_RATIO = 70.0`，几行后又定义了 `MAX_DEBT_RATIO = 0.60`。后面的覆盖前面的，函数读取到的值是 0.60 而非 70.0。

**修复**：全局常量只定义一次。检查所有 `grep -n "VARIABLE_NAME" file.py` 确认无重复。

---

## 调试流程（任何异常回测都按此执行）

```
1. 抽样 3 天 → 打印选中股 + next_ret
2. 选中股 next_ret 均值 vs 全市场均值
3. 如果选中的 > 全市场 → 信号有效，检查收益计算
4. 如果选中的 < 全市场 → 信号方向反了
5. 确认 next_ret 而非 ret
6. 检查过滤条件是否过松/过紧
```

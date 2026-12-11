# 2026-07-06 新策略开发中踩的坑

> 来源：趋势突破、低波质量防御、可转债双低三个策略的构建过程
> 父技能：`quant-backtest-workflow`

## 1. local_kline.db 数据单位陷阱

**`daily.amount` 单位是千元，不是元。**
- 茅台日成交额约50亿 → amount值约500万（千元）
- 过滤条件 `amount > 10000000`（即1000亿千元）会把几乎所有股票排除
- 正确的活跃股过滤：`amount > 10000`（即1000万元）

**`daily_basic.total_mv` 单位是万元，不是元。**
- 平安银行 total_mv ≈ 3.19e7 → 即3192亿（万元为单位合理）
- 市值过滤应写 `total_mv >= 500000`（即50亿 = 50万万元）

## 2. fund_cache 财务数据单位陷阱

**`debt_to_assets` 是百分比值，不是小数比例。**
- 缓存中的值如 46.59 = 46.59%，不是 0.4659
- 过滤 `debt_to_assets <= 0.70` 会把所有股票都排除
- 正确写法：`debt_to_assets <= 70.0`

**基本面缓存是季频数据，不能用日频日期直接匹配。**
- fund_cache 中 trade_date 是季度末（3/31, 6/30, 9/30, 12/31）
- 日频回测时直接用 `fund_df[fund_df['trade_date'] == current_date]` 永远匹配不到
- 解决：用 resample('D').ffill() 前向填充（但500只股票时内存爆炸）；或用最新季度快照作为静态质量池

## 3. pandas int vs bool 索引陷阱

**`df[df['int_column']]` 在 pandas 3.x 中行为不同。**
```python
df['signal'] = (df['a'] & df['b']).astype(int)  # signal 是 int(0/1)
# ❌ df[df['signal']] → KeyError: 被当成整数索引
# ✅ df['signal'] = df['signal_raw'].astype(bool) → df[df['signal']] 正常
```
规则：所有用作布尔掩码的列，显式 `.astype(bool)`。

## 4. 模块级常量重复定义

**Python 的模块级赋值是顺序执行的，后定义覆盖前定义。**
```python
MAX_DEBT_RATIO = 70.0    # 资产负债率<70% (百分比值)
# ... 中间可能有其他代码 ...
MAX_DEBT_RATIO = 0.60    # ⚠️ 覆盖了上面的 70.0！
```
症状：函数用 `MAX_DEBT_RATIO` 时拿到的是 0.60 而不是 70.0。
修复：`grep` 搜所有出现位置，确保每个常量只定义一次。

## 5. Tushare cb_daily 拉取策略

**按 trade_date 逐月拉取不可靠（月初多为假期）。**
- `pro.cb_daily(trade_date='20240101')` → 0条（元旦休市）
- 正确：用 start_date/end_date 按季度批量拉取
- 可转债日线数据稀疏（非每个交易日都有成交），18943条仅覆盖49个交易日

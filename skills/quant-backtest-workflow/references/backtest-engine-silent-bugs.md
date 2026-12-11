# 回测引擎静默 Bug 速查（2026-08 CSI500W 实踩）

两类"无报错但结果全错"的回测引擎 bug，以及一个 pandas 3.0 迁移坑。遇到奇怪的回测结果先查这里。

## 1. price_lookup 的 key 类型不一致 → 持仓收益恒为 0（最阴险）

**场景**：多日持仓回测用 `price_lookup` 按 entry/exit 日期查价格算持仓期收益。

```python
# df['trade_date'] 已转 datetime64
price_lookup = df.set_index(['ts_code', 'trade_date'])['close'].to_dict()
# 查询时却用字符串日期:
entry_p = price_lookup.get((code, last_settle_str))   # last_settle = '20240826'
# key 是 (ts_code, Timestamp), 查询传 str → 全部 miss → None
```

**后果**：`if entry_p and exit_p and entry_p > 0` 全部跳过 → port_ret 恒为 0 → 每次调仓只扣成本。

**症状指纹（一眼识别）**：
- 夏普巨大负数（如 -7.7）但最大回撤很小（如 -6%）
- 胜率 0.0%（因为每次调仓都是 `pnl = 0 - cost < 0`）
- 累计收益 ≈ 调仓次数 × (-平均成本)

**修复**：key 统一为字符串：
```python
price_lookup = {(c, d.strftime('%Y%m%d')): p
                for (c, d), p in df.set_index(['ts_code', 'trade_date'])['close'].items()}
```
所有 `last_settle`/`today_str` 用 `'%Y%m%d'` 格式与之一致。

**同类陷阱**：`last_settle` 存 str 而比较时与 `Timestamp` 列表做 `<` 比较 → `TypeError: '<' not supported between instances of 'str' and 'Timestamp'`。统一口径：要么全 str（`d.strftime('%Y%m%d')`），要么全 Timestamp，绝不混用。

## 2. pandas ≥ 3.0：`df[col] = 0` 生成 int64 列，赋 float 报 TypeError

**场景**：初始化因子列再赋值（如财务因子按 ann_date 对齐）。

```python
feat[col] = 0            # pandas 3.0 → int64 列
feat.loc[mask, col] = far.get(col, 0)   # 赋 float 值 10.1966
# TypeError: Invalid value '10.1966' for dtype 'int64'
```

pandas 2.x 会自动 upcast（int → float），3.0 不再允许，直接抛错。**修复**：初始化为 `0.0`（或 `np.nan`）。

**排查方法**：升级 pandas 到 3.0 后，凡是有"先赋值 0 再填数"模式的代码都要查；`df[col] = 0` 是重灾区。

## 3. 变量被后续代码覆盖（bench 变 Series）

`bench = {...}` 先赋 dict，后面又有 `bench = feat_df.groupby(...).mean()` 覆盖成 Series → `if bench:` 报 `ValueError: The truth value of a Series is ambiguous`。回测脚本改版时，旧的临时变量名常与新增变量冲突。症状是明确报错（比前两个好），但容易在长脚本里困惑。规则：同一脚本内变量名唯一，新增段落后 grep 检查。

## 诊断顺序（回测结果可疑时）

1. 看 `rets.abs().max()` 和胜率：胜率 0% + 夏普巨负 → 查 price_lookup（本文件 #1）
2. 看单次调仓 pnl 是否 ≈ -cost：是 → 持仓收益没算出来
3. 看 trade_log 的 `turnover_sell/turnover_buy`：一直 0 → 持仓/信号集合为空
4. 打印 2-3 个调仓日的 entry/exit 价格字典 key 类型，对比查询用的类型

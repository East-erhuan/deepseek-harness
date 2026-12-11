# data-format-diag.md — get_market_data 返回格式诊断实录

## 症状

策略对所有股票报 "only 6 rows"：
```
Loading 120d data...
  [WARN] 600000.SH: only 6 rows (<60)
  [WARN] 600016.SH: only 6 rows (<60)
  ...
  Valid: 0 stocks
```

## 诊断方法

创建诊断脚本，打印 `type()`, `keys()`, `shape`：

```python
raw = tq.get_market_data(
    field_list=['Open','High','Low','Close','Volume','Amount'],
    stock_list=['600000.SH'], count=-1,
    dividend_type='none', period='1d'
)
print(f"type={type(raw).__name__}")
# → type=dict

print(f"keys={list(raw.keys())}")
# → keys=['Open','High','Low','Close','Volume','Amount']

for k, v in raw.items():
    print(f"  {k}: type={type(v).__name__}, shape={v.shape}")
# → Open: DataFrame, shape=(6326, 1)
```

## 根因

`get_market_data()` 返回 `dict{字段名: DataFrame(N×1)}`。
`len(result)` = 字段数(6)，不是数据行数(6326)。
原代码 `len(df) < 60` 永远为 True。

## 修复

```python
raw = tq.get_market_data(...)
if isinstance(raw, dict):
    df = pd.DataFrame({
        'open':  raw['Open'].iloc[:, 0],
        'high':  raw['High'].iloc[:, 0],
        'low':   raw['Low'].iloc[:, 0],
        'close': raw['Close'].iloc[:, 0],
        'vol':   raw['Volume'].iloc[:, 0],
        'amount': raw['Amount'].iloc[:, 0],
    }, index=raw['Close'].index)
```

# 获取指数成分股（TDX TQ 替代方案）

## 问题

TDX TQ 的 `get_stock_list_in_sector('沪深300')` 在多数版本中返回 "server return none"，
不支持中文板块名称。`get_index_stock()` 也不存在（截至内测版）。

## 解决方案：Tushare index_weight

```python
import tushare as ts
pro = ts.pro_api()

# 获取最新一期 CSI300 权重（月度数据）
iw = pro.index_weight(
    index_code='000300.SH',
    start_date='20260501',
    end_date='20260616'
)
stocks = sorted(iw['con_code'].unique().tolist())
# → ['000001.SZ', '000002.SZ', ..., '688981.SH']  (300只)
```

## 保存为 Python 模块供 TDX 策略导入

```python
# 生成 csi300_stocks.py
out = '# CSI300 components (Tushare index_weight, 2026-06-01)\n'
out += 'CSI300_STOCKS = [\n'
for c in sorted(set(iw['con_code'])):
    out += f"    '{c}',\n"
out += ']\n'
with open('csi300_stocks.py', 'w') as f:
    f.write(out)
```

TDX 策略中使用：
```python
from csi300_stocks import CSI300_STOCKS
stocks = CSI300_STOCKS[:]
```

## 注意事项

- `index_weight` 是月度数据，取最新一期即可（成分股变化很慢）
- 生成的文件需放在 `PYPlugins/user/` 目录下
- 约每季度手动更新一次（或写 cron 自动更新）

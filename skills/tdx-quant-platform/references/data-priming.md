# TQ 数据准备与故障诊断

## 标准数据准备流程

在策略中拉取历史K线之前，必须确保 TQ 插件缓存已刷新：

```python
import time
from tqcenter import tq

tq.initialize(__file__)

# 1. 刷新行情缓存
tq.refresh_cache(force=True)
time.sleep(1)

# 2. 获取股票列表 ...

# 3. 批量刷新K线缓存（每批10只，间隔1秒）
BATCH = 10
for j in range(0, len(stocks), BATCH):
    batch = stocks[j:j+BATCH]
    tq.refresh_kline(stock_list=batch, period='1d')
    time.sleep(1)

# 4. 拉取K线数据（推荐 count=-1 取全量）
df = tq.get_market_data(
    field_list=['Open', 'High', 'Low', 'Close', 'Volume', 'Amount'],
    stock_list=[code], count=-1,          # 不传 start_time=''
    dividend_type='front', period='1d'
)
```

## get_market_data 参数注意事项

- **不要传 `start_time=''`**：空字符串可能导致解析异常，直接用 `count` 即可
- **前复权用 `count=-1`**：取全部可用数据，否则复权基准可能不一致
- **返回格式**：dict，key 是字段名（Open/High/Low/Close/Volume/Amount），value 是 DataFrame

## 诊断模式：批量拉取失败时分类统计

```python
fail_count, none_count, short_count = 0, 0, 0
MIN_ROWS = 20

for code in stocks:
    try:
        df = tq.get_market_data(...)
        if df is None:
            none_count += 1
            if none_count <= 3:
                print(f"  [WARN] {code}: returned None")
            continue
        if len(df) < MIN_ROWS:
            short_count += 1
            if short_count <= 3:
                print(f"  [WARN] {code}: only {len(df)} rows (<{MIN_ROWS})")
            continue
        # 处理正常数据...
    except Exception as e:
        fail_count += 1
        if fail_count <= 3:
            print(f"  [ERR] {code}: {e}")

print(f"  Valid: {ok} stocks (None={none_count} Short={short_count} Error={fail_count})")
```

三种失败类型对应不同的根因：

| 症状 | 根因 |
|------|------|
| 所有股票返回 None | TQ 数据服务未启动或客户端未连接 |
| 所有股票只返回 6 行 | TQ K线缓存未刷新（TDX 图表有数据 ≠ TQ 有缓存） |
| 个别股票数据不足 | 新股上市不满最小天数，或停牌 |
| 抛异常 | 代码格式错误、网络超时等 |

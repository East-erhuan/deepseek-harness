# 策略在 QMT / Ptrade 上的移植

策略核心逻辑（特征计算 + 加权打分）是纯 numpy/pandas，与平台无关。只需适配数据获取层。

## 平台对比

| 组件 | TDX TQ | QMT | Ptrade |
|------|--------|-----|--------|
| 数据获取 | `tq.get_market_data()` → dict | `ContextInfo.get_market_data_ex()` → DataFrame | `get_history()` → DataFrame |
| 返回格式 | ⚠️ dict{字段: DataFrame} | DataFrame | DataFrame |
| 板块操作 | `send_user_block()` | `create_sector()` + `reset_sector_stock_list()` | 无内置，需文件管理 |
| 定时执行 | 手动触发 | `run_daily()` / `run_time()` | `initialize()` + `handle_data()` |
| 环境 | TDX 内置 Python | 独立 Python + QMT 客户端 | 独立 Python + Ptrade 客户端 |

## 迁移要点

### 数据获取层替换（约 20 行）

TDX TQ 版本需要手动合并 dict：
```python
raw = tq.get_market_data(...)
df = pd.DataFrame({
    'open': raw['Open'].iloc[:, 0], ...
}, index=raw['Close'].index)
```

QMT 版本直接拿到 DataFrame：
```python
df = ContextInfo.get_market_data_ex(
    fields=['open', 'high', 'low', 'close', 'volume', 'amount'],
    stock_code=[code], count=250, period='1d'
)
# df 直接就是 DataFrame，不需要合并
```

Ptrade 版本：
```python
df = get_history(250, '1d', 'close', code, fq='pre')
# 需要逐个字段获取后合并，或使用 get_price()
```

### 不动的部分

- `compute_features()` — 完全不改
- `compute_market()` — 完全不改
- 加权打分逻辑 — 完全不改
- `csi300_stocks.py` — 直接复用

## QMT 示例骨架

```python
def init(context):
    from csi300_stocks import CSI300_STOCKS
    context.stocks = CSI300_STOCKS
    run_daily(run_trendrider, '15:00')

def run_trendrider(context):
    all_bars = {}
    for code in context.stocks:
        df = ContextInfo.get_market_data_ex(
            fields=['open', 'high', 'low', 'close', 'volume', 'amount'],
            stock_code=[code], count=-1, period='1d'
        )
        if len(df) > 60:
            all_bars[code] = df
    
    # ... 计算特征、打分、排序 ...
    
    top50 = sorted(scores.items(), key=lambda x: x[1], reverse=True)[:50]
    # 写入 QMT 板块
    context.create_sector('TRDR', [c for c, _ in top50])
```

## 注意事项

- QMT 的 `get_market_data_ex` 字段名是小写 (`open` 不是 `Open`)
- Ptrade 的 `get_history` 单次只能取一个字段，批量时用 `get_price` 更高效
- 两个平台都有 `initialize` 函数，注意不要和 TDX 的 `tq.initialize()` 混淆
- 回测和实盘的历史数据长度可能不同，建议用 `count=-1` 取全量

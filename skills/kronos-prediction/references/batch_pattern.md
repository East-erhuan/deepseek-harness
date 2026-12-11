# Kronos Small vs Mini 批量对比模板

## 核心结构

```python
LOOKBACK, PRED_LEN = 260, 40  # 260天历史, 预测40天
DEVICE = "cuda:0"

# 1. 预加载模型
MODELS = {}
for variant, t_name, m_name, max_ctx in [
    ("small", "NeoQuasar/Kronos-Tokenizer-base", "NeoQuasar/Kronos-small", 512),
    ("mini",  "NeoQuasar/Kronos-Tokenizer-2k",   "NeoQuasar/Kronos-mini",  2048),
]:
    tokenizer = KronosTokenizer.from_pretrained(t_name)
    model = Kronos.from_pretrained(m_name)
    MODELS[variant] = KronosPredictor(model, tokenizer, device=DEVICE, max_context=max_ctx)

# 2. 循环预测
for idx, symbol in enumerate(STOCKS):
    df = pro.daily(ts_code=symbol, start_date="20230101")
    df = df.rename(columns={"trade_date": "date", "vol": "volume"})
    df["date"] = pd.to_datetime(df["date"])
    df = df.sort_values("date").reset_index(drop=True)
    
    x_df = df.iloc[-LOOKBACK-PRED_LEN:-PRED_LEN][["open","high","low","close","volume","amount"]]
    x_ts = df.iloc[-LOOKBACK-PRED_LEN:-PRED_LEN]["date"]
    y_ts = df.iloc[-PRED_LEN:]["date"]
    y_actual = df.iloc[-PRED_LEN:][["open","high","low","close"]].reset_index(drop=True)  # ★ 必须 reset_index
    
    for variant in ["small", "mini"]:
        pred = MODELS[variant].predict(df=x_df, x_timestamp=x_ts, y_timestamp=y_ts,
                                       pred_len=PRED_LEN, T=1.0, top_p=0.9, sample_count=3)
        # ★ 用 .values 避免索引不匹配
        pred_close = pred["close"].values
        actual_close = y_actual["close"].values
        err = np.abs(pred_close - actual_close) / actual_close * 100
        mae = err.mean()
        rmse = np.sqrt((err**2).mean())
        
        # ★ 方向计算也直接用 numpy array
        dir_ok = np.sum(np.sign(np.diff(pred_close, prepend=pred_close[0])) == 
                       np.sign(np.diff(actual_close, prepend=actual_close[0])))
        dir_acc = dir_ok / (PRED_LEN - 1) * 100
```

## ★ 关键坑：pandas 索引不匹配

`predict()` 返回的 DataFrame 以 `y_timestamp` 为 index。
从 `df.iloc` 切片出来的 `y_actual` 保留原始整数 index。
两者做 `==` 或 `.diff()` 比较时报错 "Can only compare identically-labeled Series objects"。

**解决方案：**
```python
y_actual = df.iloc[-PRED_LEN:][[...]].reset_index(drop=True)  # 或
# 所有比较操作都用 .values 转 numpy array
```

## 分类统计

按类别汇总结果时，用 dict 预定义分类：
```python
cat_map = {
    "601288": "银行", "601398": "银行", "600036": "银行",
    "600030": "券商", "300750": "电池", "600519": "白酒",
    # ...
}
```

## 绘图

K 线图用手绘 Rectangle（不用 mplfinance，避免兼容问题）：
```python
from matplotlib.patches import Rectangle
# 蜡烛实体: Rectangle((date-w/2, bottom), w, height, facecolor, edgecolor)
# 影线: ax.plot([date, date], [low, high], color, lw)
# 分界线: ax.axvline(x=split_date, linestyle='--')
```

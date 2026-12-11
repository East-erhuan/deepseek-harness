"""
CatBoost CSI300 选股策略模板 — 通达信 TdxQuant ⚠️ 已修复 dict 陷阱
=========================================================================
每日：拉K线 → 算特征 → 预测 → Top50 → 自定义板块
需先运行 train_model.py 生成模型文件，放到 deploy/ 目录

⚠️ 关键修复 (2026-06): get_market_data() 返回 dict{字段: DataFrame}, 不是 DataFrame
"""
import os, pickle, numpy as np, pandas as pd

MODEL_DIR = os.path.join(os.path.dirname(__file__), "deploy")

# 加载模型和元数据
model = CatBoostRegressor()
model.load_model(os.path.join(MODEL_DIR, "catboost_model.cbm"))
with open(os.path.join(MODEL_DIR, "metadata.pkl"), 'rb') as f:
    meta = pickle.load(f)
FEATURE_COLS = meta['feature_cols']

def compute_features(ohlcv_df):
    """ohlcv_df: columns [open,high,low,close,vol,amount], index=date, sorted asc"""
    df = ohlcv_df.sort_index().reset_index(drop=True)
    c, h, l, o, v = df['close'], df['high'], df['low'], df['open'], df['vol']
    a = df.get('amount', pd.Series(0, index=df.index))
    tr = a / meta['mv_map'].get('TEMP', 1e10) * 100
    dv = a / 1e8
    f = {}
    for d in [3, 5, 8, 10, 15, 20, 30, 40, 50, 60]:
        f[f'mom_{d}'] = c / c.shift(d) - 1
        f[f'ma_{d}'] = c / c.rolling(d).mean() - 1
        f[f'vol_{d}'] = c.rolling(d).std() / c.replace(0, np.nan)
        f[f'max_{d}'] = c / h.rolling(d).max() - 1
        f[f'min_{d}'] = c / l.rolling(d).min() - 1
        f[f'vma_{d}'] = v / v.rolling(d).mean()
        f[f'rsv_{d}'] = (c - l.rolling(d).min()) / (h.rolling(d).max() - l.rolling(d).min() + 1e-10)
        f[f'tr_{d}'] = tr / tr.rolling(d).mean()
        f[f'dv_{d}'] = dv / dv.rolling(d).mean()
        f[f'amt_{d}'] = a / a.rolling(d).mean()
    for s_d, l_d in [(5,20), (10,30), (20,60)]:
        f[f'ma{s_d}x{l_d}'] = c.rolling(s_d).mean() / c.rolling(l_d).mean() - 1
    ret = c.pct_change()
    for d in [10, 20, 60]:
        f[f'corr_{d}'] = ret.rolling(d).corr(np.log(v+1))
    f['hl_ratio'] = (h - l) / c
    f['oc_ratio'] = (c - o) / o
    f['amplitude'] = (h - l) / o
    f['gap'] = o / c.shift(1) - 1
    f['log_dv'] = np.log(dv.clip(0.01))
    f['dv_trend'] = dv.rolling(10).mean() / dv.rolling(30).mean()
    return pd.DataFrame(f, index=ohlcv_df.index)

def run_strategy():
    from tqcenter import tq
    tq.initialize(__file__)
    STOCKS = meta['stocks'][:300]
    
    all_bars = {}
    for code in STOCKS:
        try:
            # ⚠️ get_market_data 返回 dict{字段: DataFrame(N×1)}
            raw = tq.get_market_data(
                field_list=['Open', 'High', 'Low', 'Close', 'Volume', 'Amount'],
                stock_list=[code], count=120,
                dividend_type='front', period='1d')
            
            if raw is None:
                continue
            
            # 合并 dict 为单只股票 DataFrame
            if isinstance(raw, dict) and 'Close' in raw:
                if len(raw['Close']) < 60:
                    continue
                df = pd.DataFrame({
                    'open':   raw['Open'].iloc[:, 0],
                    'high':   raw['High'].iloc[:, 0],
                    'low':    raw['Low'].iloc[:, 0],
                    'close':  raw['Close'].iloc[:, 0],
                    'vol':    raw['Volume'].iloc[:, 0],
                    'amount': raw['Amount'].iloc[:, 0],
                }, index=pd.DatetimeIndex(raw['Close'].index))
            else:
                continue
            
            all_bars[code] = df[['open','high','low','close','vol','amount']]
        except:
            pass
    
    predictions = {}
    for code, bars in all_bars.items():
        try:
            feat = compute_features(bars).iloc[-1:]
            for col in FEATURE_COLS:
                if col not in feat.columns:
                    feat[col] = 0.5 if '_rank' in col else 0
            X = np.nan_to_num(feat[FEATURE_COLS].values, nan=0)
            predictions[code] = model.predict(X)[0]
        except:
            pass
    
    top50 = sorted(predictions.items(), key=lambda x: x[1], reverse=True)[:50]
    stocks = [c for c, _ in top50]
    
    print(f"Top 50: {stocks[:10]}...")
    try:
        tq.send_user_block(block_code='CatTop50', stocks=stocks, show=True)
    except:
        pass
    return top50

if __name__ == '__main__':
    run_strategy()

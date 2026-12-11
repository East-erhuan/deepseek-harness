"""
Alpha191 因子·个股选股 — CatBoost 模板
========================================
从 local_kline.db 读取日线数据 → pandas 计算因子 → CatBoost训练 → 综合评估

核心理念：
- 不走Qlib，pandas直算，完全透明可调试
- 因子覆盖：动量、反转、波动、量价、均线交叉、技术指标、高阶矩
- CatBoost默认参数（已验证最优）
- 体制分段：Pre-924 / Post-924 / Post-0409

使用前：
  1. 确保 /tmp/local_kline.db 存在（从 E:/HERMES DOC/quant/ 复制）
  2. 获取 CSI300 成分股列表写入 /tmp/csi300_stocks.txt
  3. pip install numpy pandas catboost sqlite3

使用：
  python alpha191_catboost_template.py

作者: Hermes Agent
版本: 2.0 (2026-06-22)
"""

import sqlite3, warnings, os, shutil
import numpy as np
import pandas as pd
from catboost import CatBoostRegressor

warnings.filterwarnings('ignore')

# ============================================================
# Config — 修改这里
# ============================================================
DB_PATH = '/tmp/local_kline.db'
DB_SRC = 'E:/HERMES DOC/quant/local_kline.db'  # Windows路径
CSI300_FILE = '/tmp/csi300_stocks.txt'
TRAIN_END = '2024-09-23'
VAL_END = '2025-04-08'
TEST_END = '2026-06-17'
TOP_N = 50        # 每日持仓数
MIN_BARS = 200    # 最少K线数

# ── 因子计算 ──────────────────────────────────────────
WINDOWS = [3, 5, 8, 10, 15, 20, 30, 40, 50, 60]

def compute_stock_factors(group):
    """对单只股票计算所有因子。返回DataFrame。"""
    group = group.sort_values('trade_date').reset_index(drop=True)
    c = group['close'].astype(float)
    h = group['high'].astype(float)
    l = group['low'].astype(float)
    o = group['open'].astype(float)
    v = group['vol'].astype(float)
    a = group['amount'].astype(float)
    
    ret = c.pct_change()
    f = {}
    
    # 动量 / 反转 / 波动 / 振幅 / 均线偏离 / 高低位 / 量比 / 额比
    for d in WINDOWS:
        f[f'mom_{d}'] = c / c.shift(d) - 1
        f[f'vol_{d}'] = ret.rolling(d).std()
        f[f'amp_{d}'] = (h.rolling(d).max() - l.rolling(d).min()) / c.rolling(d).mean()
        f[f'ma_dev_{d}'] = c / c.rolling(d).mean() - 1
        f[f'high_pos_{d}'] = (c - l.rolling(d).min()) / (h.rolling(d).max() - l.rolling(d).min() + 1e-10)
        f[f'vol_ratio_{d}'] = v / v.rolling(d).mean()
        f[f'amt_ratio_{d}'] = a / a.rolling(d).mean()
    
    # RSI
    for d in WINDOWS:
        gain = ret.clip(lower=0); loss = (-ret).clip(lower=0)
        avg_gain = gain.rolling(d).mean(); avg_loss = loss.rolling(d).mean()
        rs = avg_gain / (avg_loss + 1e-10)
        f[f'rsi_{d}'] = 100 - 100 / (1 + rs)
    
    # MACD
    ema12 = c.ewm(span=12, adjust=False).mean()
    ema26 = c.ewm(span=26, adjust=False).mean()
    dif = ema12 - ema26; dea = dif.ewm(span=9, adjust=False).mean()
    f['macd_dif'] = dif / c; f['macd_dea'] = dea / c
    f['macd_bar'] = 2 * (dif - dea) / c
    
    # 均线交叉
    for sw, lw in [(5, 20), (5, 60), (10, 30), (10, 60), (20, 60), (20, 120)]:
        f[f'ma_{sw}x{lw}'] = c.rolling(sw).mean() / c.rolling(lw).mean() - 1
    
    # KDJ (n=9)
    low9 = l.rolling(9).min(); high9 = h.rolling(9).max()
    rsv = (c - low9) / (high9 - low9 + 1e-10) * 100
    k = rsv.ewm(com=2, adjust=False).mean()
    d = k.ewm(com=2, adjust=False).mean()
    f['kdj_k'] = k; f['kdj_d'] = d; f['kdj_j'] = 3*k - 2*d
    
    # 布林带
    for d in [20, 60]:
        mid = c.rolling(d).mean(); std = c.rolling(d).std()
        f[f'bb_pos_{d}'] = (c - mid) / (2 * std + 1e-10)
    
    # 量价相关 / 偏度峰度
    for d in [20, 60]:
        f[f'corr_vp_{d}'] = ret.rolling(d).corr(v)
        r = ret.rolling(d)
        f[f'skew_{d}'] = r.skew(); f[f'kurt_{d}'] = r.kurt()
    
    # 隔夜跳空 / 日内波动
    f['gap'] = o / c.shift(1) - 1
    f['intra_day'] = (h - l) / o
    f['close_vs_open'] = (c - o) / o
    
    result = pd.DataFrame(f, index=group.index)
    return result


# ============================================================
# 综合评估
# ============================================================
def evaluate(returns, name, bench_returns=None, rf=0.025):
    """20+ 指标综合评估"""
    r = returns.dropna()
    if len(r) < 20: return None
    n_y = len(r) / 252
    cum = (1 + r).prod() - 1
    ann = (1 + cum) ** (1 / n_y) - 1
    ann_vol = r.std() * np.sqrt(252)
    sharpe = (ann - rf) / ann_vol if ann_vol > 0 else 0
    downside = r[r < 0].std() * np.sqrt(252) if len(r[r < 0]) > 0 else 0
    sortino = (ann - rf) / downside if downside > 0 else 0
    mdd = ((1 + r).cumprod() / (1 + r).cumprod().cummax() - 1).min()
    calmar = ann / abs(mdd) if mdd != 0 else 0
    win_rate = (r > 0).mean()
    gross_profit = r[r > 0].sum(); gross_loss = abs(r[r < 0].sum())
    profit_factor = gross_profit / gross_loss if gross_loss > 0 else float('inf')
    avg_win = r[r > 0].mean() if len(r[r > 0]) > 0 else 0
    avg_loss = abs(r[r < 0].mean()) if len(r[r < 0]) > 0 else 0
    wl_ratio = avg_win / avg_loss if avg_loss > 0 else float('inf')
    var95, var99 = r.quantile(0.05), r.quantile(0.01)
    cvar95 = r[r <= var95].mean()
    worst_day = r.min()
    monthly = (1 + r).resample('M').prod() - 1
    monthly_win_pct = (monthly > 0).mean() * 100
    
    # 水下天数
    cum_series = (1 + r).cumprod()
    dd_duration = max((cum_series < cum_series.cummax()).astype(int).groupby(
        (cum_series >= cum_series.cummax()).cumsum()).sum()) if len(r) > 1 else 0
    
    # IR / up/down capture
    ir, up_cap, down_cap = 0, 0, 0
    if bench_returns is not None:
        br = bench_returns.dropna()
        aligned = pd.concat([r, br], axis=1, join='inner')
        if len(aligned) > 20:
            excess = aligned.iloc[:,0] - aligned.iloc[:,1]
            ir = excess.mean() / excess.std() * np.sqrt(252) if excess.std() > 0 else 0
            up_cap = aligned.iloc[:,0][aligned.iloc[:,1]>0].mean() / aligned.iloc[:,1][aligned.iloc[:,1]>0].mean() if aligned.iloc[:,1].gt(0).any() else 0
            down_cap = aligned.iloc[:,0][aligned.iloc[:,1]<0].mean() / aligned.iloc[:,1][aligned.iloc[:,1]<0].mean() if aligned.iloc[:,1].lt(0).any() else 0
    
    return {
        'name': name, 'ann_return': ann, 'ann_vol': ann_vol,
        'sharpe': sharpe, 'sortino': sortino, 'calmar': calmar,
        'max_drawdown': mdd, 'win_rate': win_rate,
        'profit_factor': profit_factor, 'avg_win': avg_win,
        'avg_loss': avg_loss, 'wl_ratio': wl_ratio,
        'var95': var95, 'var99': var99, 'cvar95': cvar95,
        'worst_day': worst_day, 'monthly_win_pct': monthly_win_pct,
        'max_dd_duration': dd_duration, 'information_ratio': ir,
        'up_capture': up_cap, 'down_capture': down_cap,
        'skew': r.skew(), 'kurtosis': r.kurtosis(),
        'cumulative_return': cum, 'n_days': len(r),
    }


# ============================================================
# 主流程
# ============================================================
if __name__ == '__main__':
    print("=" * 70)
    print("  Alpha191 个股选股 · CatBoost 模板")
    print("=" * 70)
    
    # 1. 加载
    print("\n[1/5] 加载数据...")
    if not os.path.exists(DB_PATH) or os.path.getsize(DB_PATH) != os.path.getsize(DB_SRC):
        shutil.copy2(DB_SRC, DB_PATH)
    
    with open(CSI300_FILE) as f:
        codes = [l.strip() for l in f if l.strip()]
    
    conn = sqlite3.connect(DB_PATH)
    placeholders = ','.join(['?' for _ in codes])
    df = pd.read_sql_query(
        f"SELECT ts_code,trade_date,open,high,low,close,vol,amount FROM daily "
        f"WHERE ts_code IN ({placeholders}) AND trade_date>='20200101' "
        f"ORDER BY ts_code,trade_date", conn, params=codes)
    conn.close()
    df['trade_date'] = pd.to_datetime(df['trade_date'])
    print(f"  {len(df)}行, {df['ts_code'].nunique()}只股票")
    
    # 2. 因子
    print("\n[2/5] 计算因子...")
    codes_uniq = sorted(df['ts_code'].unique())
    all_features = []
    for i, code in enumerate(codes_uniq):
        if (i+1) % 50 == 0: print(f"  {i+1}/{len(codes_uniq)}")
        stock_df = df[df['ts_code'] == code].copy()
        if len(stock_df) < MIN_BARS: continue
        feat = compute_stock_factors(stock_df)
        feat['ts_code'] = code
        feat['trade_date'] = stock_df['trade_date'].values
        feat['next_ret'] = stock_df['close'].pct_change().shift(-1).values
        feat = feat.replace([np.inf, -np.inf], np.nan)
        all_features.append(feat)
    
    feat_df = pd.concat(all_features, ignore_index=True)
    feat_df['trade_date'] = pd.to_datetime(feat_df['trade_date'])
    factor_cols = [c for c in feat_df.columns if c not in ['ts_code','trade_date','next_ret']]
    print(f"  {len(factor_cols)}个因子")
    
    # 3. 训练
    print("\n[3/5] 训练 CatBoost...")
    def prepare(mask):
        sub = feat_df[mask].dropna(subset=factor_cols + ['next_ret'])
        X = sub[factor_cols]; y = sub['next_ret']
        q = y.quantile(0.995); valid = (y > -q) & (y < q)
        return X[valid], y[valid]
    
    Xt, yt = prepare(feat_df['trade_date'] <= TRAIN_END)
    Xv, yv = prepare((feat_df['trade_date'] > TRAIN_END) & (feat_df['trade_date'] <= VAL_END))
    print(f"  训练: {len(Xt)}, 验证: {len(Xv)}")
    
    model = CatBoostRegressor(
        iterations=500, learning_rate=0.03, depth=6,
        l2_leaf_reg=3, random_strength=1,
        loss_function='RMSE', eval_metric='RMSE',
        random_seed=42, verbose=100, early_stopping_rounds=50)
    model.fit(Xt, yt, eval_set=(Xv, yv))
    print(f"  best_iteration={model.best_iteration_}")
    
    # 4. 回测
    print("\n[4/5] 回测...")
    test_mask = feat_df['trade_date'] > VAL_END
    test_data = feat_df[test_mask].dropna(subset=factor_cols + ['next_ret'])
    preds = model.predict(test_data[factor_cols])
    
    result_df = pd.DataFrame({
        'ts_code': test_data['ts_code'].values,
        'trade_date': test_data['trade_date'].values,
        'pred': preds, 'next_ret': test_data['next_ret'].values})
    
    result_df['selected'] = result_df.groupby('trade_date')['pred'].transform(
        lambda x: x.rank(ascending=False) <= TOP_N)
    
    port_ret = result_df[result_df['selected']].groupby('trade_date')['next_ret'].mean()
    bench_ret = result_df.groupby('trade_date')['next_ret'].mean()
    
    # 5. 多 TopN 对比
    print("\n[5/5] 多 TopN 对比...")
    print(f"\n  {'Top N':<8} {'年化':>10} {'夏普':>7} {'Sortino':>8} {'回撤':>8}")
    print(f"  {'-'*8} {'-'*10} {'-'*7} {'-'*8} {'-'*8}")
    
    bm = evaluate(bench_ret, 'bench')
    print(f"  {'CSI300':<8} {bm['ann_return']:>9.1%} {bm['sharpe']:>6.2f} {'-':>8} {bm['max_drawdown']:>7.1%}")
    
    for tn in [10, 15, 20, 30, 50]:
        result_df['rank'] = result_df.groupby('trade_date')['pred'].rank(ascending=False)
        sel = result_df[result_df['rank'] <= tn]
        pr = sel.groupby('trade_date')['next_ret'].mean()
        em = evaluate(pr, f'Top{tn}')
        if em:
            print(f"  {f'Top{tn}':<8} {em['ann_return']:>9.1%} {em['sharpe']:>6.2f} "
                  f"{em['sortino']:>7.2f} {em['max_drawdown']:>7.1%}")
    
    # IC
    ic = result_df.dropna(subset=['pred','next_ret']).groupby('trade_date').apply(
        lambda g: g['pred'].corr(g['next_ret']))
    print(f"\n  IC均值={ic.mean():.4f}  ICIR={ic.mean()/ic.std() if ic.std()>0 else 0:.2f}  "
          f"IC>0={(ic>0).mean():.1%}")
    
    print("\n完成。")

import subprocess, json, time
import numpy as np
import pandas as pd

# ============================================================
# 通用 A 股量化策略回测模板
# 用法：替换 STOCKS 列表和 strategy_signals(df) 函数即可
# 数据源：优先 Tushare，失败则用腾讯 API
# ============================================================

# ---------- 配置区 ----------
STOCK_POOL_SIZE = 50          # 股票池大小
TOP_N = 10                    # 每日持仓数
WARMUP_DAYS = 90              # 信号预热天数
START_DATE = '20240101'
END_DATE = '20251231'

# ---------- 股票池 ----------
# 可从 tushare 动态获取，或手动指定
STOCKS = [
    # 格式: (腾讯代码, 名称)
    ('sh600519','茅台'), ('sz300750','宁德'), ('sz000333','美的'),
    # ... 添加更多
]


def fetch_kline_tencent(code):
    """腾讯财经 K 线 API（免费，无需 token）"""
    url = f"https://web.ifzq.gtimg.cn/appstock/app/fqkline/get?param={code},day,,,800,qfq"
    r = subprocess.run(["curl","-sL","--max-time","15","-H","User-Agent: Mozilla/5.0",url],
        capture_output=True, text=True, timeout=20)
    d = json.loads(r.stdout)
    return d.get('data', {}).get(code, {}).get('qfqday', [])


def fetch_kline_tushare(pro, ts_code):
    """Tushare Pro K 线（需要 token）"""
    df = pro.daily(ts_code=ts_code, start_date=START_DATE, end_date=END_DATE)
    if df is None or len(df) == 0:
        return []
    df = df.sort_values('trade_date')
    return [[r['trade_date'], r['open'], r['close'], r['high'], r['low'], r['vol']]
            for _, r in df.iterrows()]


def load_data(stocks, use_tushare=False):
    """加载股票池日线数据"""
    if use_tushare:
        import tushare as ts
        pro = ts.pro_api()
    
    all_data = []
    for i, (code, name) in enumerate(stocks):
        try:
            if use_tushare:
                ts_code = code.replace('sh','').replace('sz','') + ('.SH' if 'sh' in code else '.SZ')
                klines = fetch_kline_tushare(pro, ts_code)
            else:
                klines = fetch_kline_tencent(code)
            
            if len(klines) >= 200:
                for row in klines:
                    all_data.append({
                        'ts_code': code, 'name': name,
                        'date': row[0], 'close': float(row[2])
                    })
            if (i+1) % 10 == 0:
                print(f"  [{i+1}/{len(stocks)}]")
        except Exception as e:
            print(f"  {name}: {str(e)[:40]}")
        time.sleep(0.25)
    
    df = pd.DataFrame(all_data)
    df['date'] = pd.to_datetime(df['date'])
    return df.sort_values(['ts_code', 'date']).reset_index(drop=True)


def compute_base_signals(df):
    """计算基础信号"""
    df['ret'] = df.groupby('ts_code')['close'].pct_change()
    # ⚠️ 关键：收益计算用 next_ret，不是 ret
    df['next_ret'] = df.groupby('ts_code')['ret'].shift(-1)
    return df


def strategy_signals(df):
    """
    ====================================================
    在此处编写你的策略信号
    返回：df 增加 'score' 列，分数越高越好
    ====================================================
    """
    # 示例：60日动量 + 温和回调
    df['mom_60'] = df.groupby('ts_code')['close'].transform(
        lambda x: x.pct_change(60))
    df['pull_5'] = df.groupby('ts_code')['close'].transform(
        lambda x: x.pct_change(5))
    
    # 排名
    df['mom_r'] = df.groupby('date')['mom_60'].rank(pct=True)
    df['pull_r'] = df.groupby('date')['pull_5'].abs().rank(
        pct=True, ascending=False)
    
    # 综合得分
    df['score'] = df['mom_r'] * 0.6 + (1 - df['pull_r']) * 0.4
    
    # 过滤条件
    df['pass_filter'] = (df['mom_60'] > 0.02) & (df['pull_5'] > -0.10)
    df.loc[~df['pass_filter'], 'score'] = -999
    
    return df


def run_backtest(df, top_n=TOP_N, warmup=WARMUP_DAYS):
    """执行回测"""
    df_v = df[df['date'] >= df['date'].min() + pd.Timedelta(days=warmup)].copy()
    
    # 选股
    df_v['rank'] = df_v.groupby('date')['score'].rank(ascending=False)
    df_v['selected'] = df_v['rank'] <= top_n
    
    # ⚠️ 关键：使用 next_ret
    portfolio = df_v[df_v['selected']]
    daily_ret = portfolio.groupby('date')['next_ret'].mean().dropna()
    bench_ret = df_v.groupby('date')['next_ret'].mean().dropna()
    
    common = daily_ret.index.intersection(bench_ret.index)
    daily_ret, bench_ret = daily_ret[common], bench_ret[common]
    
    return compute_metrics(daily_ret, bench_ret)


def compute_metrics(daily_ret, bench_ret):
    """计算回测指标"""
    n_y = (daily_ret.index[-1] - daily_ret.index[0]).days / 365.25
    
    total = (1 + daily_ret).prod() - 1
    ann = (1 + total) ** (1 / n_y) - 1
    btotal = (1 + bench_ret).prod() - 1
    bann = (1 + btotal) ** (1 / n_y) - 1
    
    cum = (1 + daily_ret).cumprod()
    mdd = ((cum - cum.cummax()) / cum.cummax()).min()
    
    ex = daily_ret - 0.025 / 252
    sh = np.sqrt(252) * ex.mean() / daily_ret.std()
    
    w = daily_ret[daily_ret > 0]
    l = daily_ret[daily_ret < 0]
    wr = len(w) / len(daily_ret)
    pf = abs(w.mean() / l.mean()) if len(w) and len(l) and l.mean() != 0 else 0
    
    monthly = daily_ret.resample('ME').apply(lambda x: (1 + x).prod() - 1)
    yearly = daily_ret.resample('YE').apply(lambda x: (1 + x).prod() - 1)
    by = bench_ret.resample('YE').apply(lambda x: (1 + x).prod() - 1)
    
    return {
        'ann_ret': ann, 'bench_ann': bann, 'alpha': ann - bann,
        'sharpe': sh, 'max_dd': mdd, 'vol': daily_ret.std() * np.sqrt(252),
        'win_rate': wr, 'profit_factor': pf,
        'pos_months': f"{(monthly>0).sum()}/{len(monthly)}",
        'n_days': len(daily_ret), 'n_years': n_y,
        'yearly': yearly, 'bench_yearly': by,
        'monthly': monthly,
        'daily_ret': daily_ret, 'bench_ret': bench_ret,
    }


def print_results(m):
    """打印回测结果"""
    print("\n" + "=" * 60)
    print("                    回 测 结 果")
    print("=" * 60)
    print(f"  区间: {m['daily_ret'].index[0].date()} ~ {m['daily_ret'].index[-1].date()}")
    print(f"  天数: {m['n_days']} | {m['n_years']:.1f}年\n")
    print(f"  策略年化:   {m['ann_ret']*100:+8.2f}%")
    print(f"  基准年化:   {m['bench_ann']*100:+8.2f}%")
    print(f"  超额:       {m['alpha']*100:+8.2f}%\n")
    print(f"  夏普:       {m['sharpe']:+6.2f}")
    print(f"  最大回撤:   {m['max_dd']*100:+6.2f}%")
    print(f"  胜率:       {m['win_rate']*100:5.1f}%")
    print(f"  盈亏比:     {m['profit_factor']:+6.2f}")
    print(f"  正收益月:   {m['pos_months']}\n")
    print("  年度:")
    for y in m['yearly'].index:
        s = m['yearly'][y]; b = m['bench_yearly'].get(y, 0)
        print(f"    {y.strftime('%Y')}: {s*100:+6.1f}% vs {b*100:+6.1f}%  {'✓' if s>b else '✗'}")


# ============================================================
if __name__ == '__main__':
    # 加载数据
    df = load_data(STOCKS)
    # 计算基础信号
    df = compute_base_signals(df)
    # 计算策略信号
    df = strategy_signals(df)
    # 运行回测
    metrics = run_backtest(df)
    # 输出结果
    print_results(metrics)

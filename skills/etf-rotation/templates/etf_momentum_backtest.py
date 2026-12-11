"""
ETF 动量轮动回测模板
====================
策略：计算所有ETF的M日涨幅 → 选涨幅最高的K只等权持有 → 每N日调仓
ETF池：从 etf_pool.py 加载（由 etf_screener.py 生成）
"""
import warnings
warnings.filterwarnings('ignore')
import numpy as np
import pandas as pd
import time

# ============================================================
# 参数（可调）
# ============================================================
MOMENTUM_PERIOD = 20       # 动量周期（日）
TOP_K = 3                  # 持仓数
REBALANCE_FREQ = 5         # 调仓频率（交易日）
MA_FILTER = 60             # MA过滤（0=不过滤）
MAX_WEIGHT = 0.40          # 单只最大权重
START_DATE = '20240101'
END_DATE = '20251231'
COMMISSION = 0.00015       # 万1.5（ETF佣金）

def load_data(codes_set):
    """拉取ETF日线（注意：fund_daily只能逐只调用）"""
    import tushare as ts
    pro = ts.pro_api()
    codes = list(codes_set)
    
    all_data = []
    for yr in [2023, 2024, 2025]:
        for code in codes:
            try:
                df = pro.fund_daily(ts_code=code,
                                   start_date=f'{yr}0101', end_date=f'{yr}1231',
                                   fields='ts_code,trade_date,close,amount')
                if df is not None and len(df) > 0:
                    all_data.append(df)
            except:
                pass
            time.sleep(0.05)
        print(f"  {yr} done")
    
    daily = pd.concat(all_data, ignore_index=True)
    daily['trade_date'] = pd.to_datetime(daily['trade_date'])
    daily = daily.sort_values(['ts_code', 'trade_date'])
    close = daily.pivot(index='trade_date', columns='ts_code', values='close')
    amount = daily.pivot(index='trade_date', columns='ts_code', values='amount')
    return close, amount

def backtest(close, amount):
    """执行回测"""
    # 动量排名
    momentum = close.pct_change(MOMENTUM_PERIOD)
    
    # MA过滤
    ma_ok = pd.DataFrame(True, index=close.index, columns=close.columns)
    if MA_FILTER > 0:
        ma_ok = close > close.rolling(MA_FILTER).mean()
    
    # 流动性过滤（amount单位：千元，3000万 = 30000）
    liquid_ok = amount.rolling(20).mean() > 30000
    
    rank = momentum.rank(axis=1, ascending=False)
    selected = (rank <= TOP_K) & ma_ok & liquid_ok
    
    # 区间过滤
    m = (close.index >= pd.Timestamp(START_DATE)) & (close.index <= pd.Timestamp(END_DATE))
    ret = close.pct_change()[m]
    selected = selected[m]
    
    # 调仓日持仓
    rebal = ret.index[::REBALANCE_FREQ]
    pos = pd.DataFrame(0.0, index=ret.index, columns=ret.columns)
    
    for i, dt in enumerate(rebal):
        if dt not in selected.index:
            continue
        sel = selected.loc[dt]
        if sel.sum() == 0:
            continue
        w = min(1.0/sel.sum(), MAX_WEIGHT)
        w_vec = sel.astype(float) * w
        end = rebal[min(i+REBALANCE_FREQ, len(rebal)-1)]
        for d in ret.loc[dt:end].index:
            if d in pos.index:
                pos.loc[d] = w_vec
    
    port = (pos.shift(1) * ret).sum(axis=1)
    bench = ret.mean(axis=1)
    
    # 成本
    turnover = []
    prev = None
    for dt in rebal:
        if dt in pos.index:
            cur = pos.loc[dt]
            if prev is not None:
                turnover.append((cur - prev).abs().sum() / 2)
            prev = cur
    
    avg_to = np.mean(turnover) if turnover else 0.5
    cost = avg_to * COMMISSION * 2 / REBALANCE_FREQ
    port_net = port - cost
    
    return port_net, port, bench, avg_to

def metrics(p_net, p_gross, bench):
    """计算回测指标"""
    ny = (p_net.index[-1] - p_net.index[0]).days / 365.25
    def s(r):
        t = (1+r).prod()-1
        a = (1+t)**(1/ny)-1 if ny>0 else 0
        d = ((1+r).cumprod()/(1+r).cumprod().cummax()-1).min()
        sh = (a-0.025)/(r.std()*np.sqrt(252)) if r.std()>0 else 0
        w = r[r>0]; l = r[r<0]
        wr = len(w)/len(r) if len(r)>0 else 0
        pf = abs(w.mean()/l.mean()) if len(w) and len(l) and l.mean()!=0 else 0
        return a, t, d, sh, wr, pf
    ag, tg, dg, sg, wg, pg = s(p_gross)
    an, tn, dn, sn, wn, pn = s(p_net)
    ab, tb, db, _, _, _ = s(bench)
    return {
        'ann_gross': ag, 'ann_net': an, 'ann_bench': ab,
        'total_gross': tg, 'total_net': tn, 'total_bench': tb,
        'max_dd': dn, 'sharpe': sn, 'win_rate': wn, 'profit_factor': pn,
    }

if __name__ == '__main__':
    from etf_pool import ETF_POOL
    codes = {c for c,_,_ in ETF_POOL}
    print(f"ETF池: {len(codes)} 只")
    close, amount = load_data(codes)
    pn, pg, bench, to = backtest(close, amount)
    m = metrics(pn, pg, bench)
    print(f"年化(含成本): {m['ann_net']*100:.2f}% | 夏普: {m['sharpe']:.2f} | 回撤: {m['max_dd']*100:.2f}%")
    print(f"基准年化: {m['ann_bench']*100:.2f}% | 换手: {to*100:.0f}%/调仓")

"""
TRDR 模拟交易系统 — 从 quant/paper_trade.py 精简的模板
四个命令: pick / settle / auto / status
可替换策略逻辑后复用于任何每日选股策略
"""
import sys, os, time, json, warnings
import numpy as np
import pandas as pd
from datetime import datetime, timedelta
warnings.filterwarnings('ignore')

# 配置 - 修改此处适配不同策略
BASE_DIR = './'
POSITION_FILE = f'{BASE_DIR}/paper_position.json'
LOG_FILE = f'{BASE_DIR}/paper_trade_log.csv'
TOP_N = 50

import tushare as ts
pro = ts.pro_api()

def get_stocks():
    """股票池 - 按策略修改"""
    iw = pro.index_weight(index_code='000905.SH', start_date='20260501', end_date='20260616')
    return sorted(iw['con_code'].unique().tolist())

def run_strategy(stocks, target_date):
    """策略逻辑 - 按策略修改，返回 [(code, score), ...]"""
    start_d = (datetime.strptime(target_date, '%Y%m%d') - timedelta(days=180)).strftime('%Y%m%d')
    all_data = []
    for i in range(0, len(stocks), 50):
        batch = stocks[i:i+50]
        try:
            df = pro.daily(ts_code=','.join(batch), start_date=start_d, end_date=target_date,
                          fields='ts_code,trade_date,close')
            if df is not None and len(df) > 0: all_data.append(df)
        except: pass
        time.sleep(0.05)
    
    daily = pd.concat(all_data, ignore_index=True)
    daily['trade_date'] = pd.to_datetime(daily['trade_date'])
    daily = daily.sort_values(['ts_code', 'trade_date']).reset_index(drop=True)
    
    scores = {}
    for code in stocks:
        d = daily[daily['ts_code'] == code]
        if len(d) < 60: continue
        d = d.sort_values('trade_date')
        mom20 = d['close'].iloc[-1] / d['close'].iloc[-21] - 1
        mom60 = d['close'].iloc[-1] / d['close'].iloc[-61] - 1
        scores[code] = mom20 * 0.4 + mom60 * 0.6
    
    return sorted(scores.items(), key=lambda x: -x[1])[:TOP_N]

def cmd_auto():
    """一键执行：结算今日 + 生成明日候选"""
    today = datetime.now().strftime('%Y%m%d')
    
    # 结算今日
    if os.path.exists(POSITION_FILE):
        with open(POSITION_FILE) as f: pos = json.load(f)
        if pos.get('stocks'):
            codes = list(pos['stocks'].keys())
            td = pro.daily(ts_code=','.join(codes), trade_date=today, fields='ts_code,pct_chg')
            if td is not None and len(td) > 0:
                daily_ret = td['pct_chg'].mean()
                cumulative = pos.get('cumulative_return', 0)
                cumulative = (1 + cumulative) * (1 + daily_ret/100) - 1
                pos['cumulative_return'] = cumulative
                pos['daily_returns'] = pos.get('daily_returns', [])
                pos['daily_returns'].append({'date': today, 'ret': daily_ret})
                print(f"结算 {today}: {daily_ret:+.2f}% | 累计: {cumulative*100:+.2f}%")
    
    # 生成明日候选
    stocks = get_stocks()
    top_n = run_strategy(stocks, today)
    pos = {
        'date': today,
        'stocks': {c: round(s*100, 2) for c, s in top_n},
        'cumulative_return': pos.get('cumulative_return', 0) if os.path.exists(POSITION_FILE) else 0,
        'daily_returns': pos.get('daily_returns', []) if os.path.exists(POSITION_FILE) else [],
    }
    with open(POSITION_FILE, 'w') as f: json.dump(pos, f)
    print(f"候选: {len(top_n)} 只 | 累计: {pos['cumulative_return']*100:+.2f}%")

if __name__ == '__main__':
    cmd_auto()

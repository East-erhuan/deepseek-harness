"""
ETF池筛选脚本
==============
从全市场ETF中筛选出适合轮动策略的池子。
标准：份额≥2亿份 | 日均成交≥3000万 | 成立≥半年
"""
import time, warnings
import numpy as np
import pandas as pd
warnings.filterwarnings('ignore')

import tushare as ts

# ============================================================
# 配置
# ============================================================
TUSHARE_TOKEN = 'YOUR_TOKEN_HERE'  # 替换为实际 token
MIN_SHARE = 20000          # 2亿份（单位：万份）
MIN_AMOUNT = 30000         # 3000万元（fund_daily amount单位：千元）
MAX_LIST_DATE = '20251231' # 成立至少半年

def main():
    ts.set_token(TUSHARE_TOKEN)
    pro = ts.pro_api()

    # 1. ETF列表
    print("Step 1: ETF列表...")
    df = pro.fund_basic(market='E', fields='ts_code,name,list_date,fund_type')
    df = df[df['list_date'].notna() & (df['list_date'] < MAX_LIST_DATE)]
    df = df[~df['fund_type'].isin(['债券型', '货币型'])]
    codes = df['ts_code'].tolist()
    print(f"  {len(codes)} 只")

    # 2. 份额
    print("Step 2: 份额...")
    share_map = {}
    for i in range(0, len(codes), 200):
        batch = codes[i:i+200]
        try:
            d = pro.fund_share(ts_code=','.join(batch), fields='ts_code,fd_share')
            if d is not None and len(d) > 0:
                for _, r in d.iterrows():
                    share_map[r['ts_code']] = r['fd_share']
        except:
            pass
        time.sleep(0.3)
        if (i+200) % 600 == 0:
            print(f"  {min(i+200, len(codes))}/{len(codes)}")

    # 3. 成交额（5日单日快照）
    print("Step 3: 成交额...")
    amt_map = {}
    for td in ['20260616', '20260615', '20260612', '20260611', '20260610']:
        try:
            d = pro.fund_daily(trade_date=td, fields='ts_code,amount')
            if d is not None:
                for _, r in d.iterrows():
                    code = r['ts_code']
                    amt_map.setdefault(code, []).append(r['amount'])
        except:
            pass
        time.sleep(0.5)
    amt_avg = {k: np.mean(v) for k, v in amt_map.items()}

    # 4. 过滤+分类
    print("Step 4: 过滤...")
    results = []
    for _, row in df.iterrows():
        code = row['ts_code']
        share = share_map.get(code, 0)
        amt = amt_avg.get(code, 0)
        if share < MIN_SHARE or amt < MIN_AMOUNT:
            continue
        name = row['name']
        if any(kw in name for kw in ['沪深300','中证500','上证50','创业板','科创','A500']):
            cat = '宽基'
        elif any(kw in name for kw in ['恒生','纳指','标普','日经','港股']):
            cat = '跨境'
        elif any(kw in name for kw in ['黄金']):
            cat = '商品'
        else:
            cat = '行业/主题'
        results.append({'code': code, 'name': name, 'share': share,
                       'avg_amount': amt, 'category': cat})

    results.sort(key=lambda x: -x['avg_amount'])
    print(f"\n  入选: {len(results)} 只")
    for cat in ['宽基', '行业/主题', '跨境', '商品']:
        cnt = sum(1 for r in results if r['category'] == cat)
        print(f"    {cat}: {cnt}")

    # 保存
    out = 'etf_pool.py'
    with open(out, 'w', encoding='utf-8') as f:
        f.write(f"# ETF轮动池 | {len(results)}只\nETF_POOL = [\n")
        for r in results:
            f.write(f"    ('{r['code']}', '{r['name']}', '{r['category']}'),\n")
        f.write("]\n")
    print(f"\n保存: {out}")
    return results

if __name__ == '__main__':
    main()

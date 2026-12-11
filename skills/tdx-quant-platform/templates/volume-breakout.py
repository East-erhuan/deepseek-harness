# 放量异动选股模板 — 自动加入自选股

# ============================================================
# 策略：放量异动选股 → 自动加入通达信自选股
# 条件：昨日成交量 ≥ 5日均量 × N
# 范围：沪深主板(600/000/001/002) + 创业板(300/301) + 科创板(688)
# 排除：北交所(92/83/87)、新三板(4开头)、ST/*ST
# ============================================================

import pandas as pd
from datetime import datetime, timedelta
from tqcenter import tq

# ==================== 初始化 ====================
tq.initialize(__file__)

# ==================== 参数（按需修改） ====================
VOLUME_RATIO = 3.0    # 放量倍数阈值
MA_PERIOD = 5         # 均量周期
DAYS_BACK = 12        # 往前取多少天数据（含非交易日留余量）

# ==================== 1. 获取全A股，过滤无效标的 ====================
print("[1/4] 获取并过滤股票列表...")

all_stocks = tq.get_stock_list(market='5')  # 5 = 沪深A股

def is_valid(code):
    """True=保留，False=剔除"""
    c = code.upper()
    num = c.split('.')[0] if '.' in c else c
    if num[:2] in ('92', '83', '87'):   # 北交所
        return False
    if num[:1] == '4' and len(num) == 6:  # 新三板
        return False
    if c.endswith('.BJ') or c.endswith('.NQ'):
        return False
    return True

stocks = [c for c in all_stocks if is_valid(c)]

# ---------- 获取名称，过滤 ST ----------
stock_names = {}
try:
    raw = tq.get_stock_list(market='5', list_type=1)
    for item in raw:
        if isinstance(item, str) and ',' in item:
            code, name = item.split(',', 1)
            stock_names[code.strip()] = name.strip()
        elif isinstance(item, dict):
            stock_names[item.get('Code', '')] = item.get('Name', '')
        elif isinstance(item, (list, tuple)) and len(item) >= 2:
            stock_names[str(item[0])] = str(item[1])
except:
    print("    ⚠ 无法获取名称，跳过ST过滤")

final_stocks = []
for c in stocks:
    if 'ST' in stock_names.get(c, '') or '*ST' in stock_names.get(c, ''):
        continue
    final_stocks.append(c)

print(f"    全A: {len(all_stocks)} → 过滤后: {len(final_stocks)}")

if not final_stocks:
    print("❌ 无有效股票")
    exit()

# ==================== 2. 获取成交量数据 ====================
print(f"[2/4] 获取近{DAYS_BACK}日成交量...")

end_dt = datetime.now()
start_dt = end_dt - timedelta(days=DAYS_BACK)

raw = tq.get_market_data(
    field_list=['Volume'],
    stock_list=final_stocks,
    start_time=start_dt.strftime('%Y%m%d'),
    end_time=end_dt.strftime('%Y%m%d'),
    period='1d',
    dividend_type='none',
    fill_data=False
)
vol_df = tq.price_df(raw, 'Volume', column_names=final_stocks)
print(f"    数据: {vol_df.shape[0]} 行 × {vol_df.shape[1]} 列")

# ==================== 3. 筛选放量信号 ====================
print(f"[3/4] 筛选放量 ≥ {VOLUME_RATIO:.0f}x {MA_PERIOD}日均量...")

vol_ma5 = vol_df.rolling(MA_PERIOD).mean()
yesterday_vol = vol_df.iloc[-1]
yesterday_ma5 = vol_ma5.iloc[-1]

ratio = yesterday_vol / yesterday_ma5.replace(0, float('nan'))
hits = ratio[ratio >= VOLUME_RATIO].dropna().sort_values(ascending=False)
print(f"    命中: {len(hits)} 只")

# ==================== 4. 输出 + 加入自选股 ====================
if len(hits) > 0:
    print(f"\n{'='*65}")
    print(f"  📊 放量异动 {datetime.now().strftime('%Y-%m-%d')}")
    print(f"{'='*65}")
    for code, r in hits.items():
        name = stock_names.get(code, '')
        print(f"  {code:<14} {yesterday_vol[code]:>12.0f}手  {r:>5.1f}x  {name}")

    print(f"\n[4/4] 加入自选股...")
    tq.send_user_block(block_code='ZXG', stocks=hits.index.tolist(), show=True)
    print(f"    ✅ 已将 {len(hits)} 只加入 [自选股]")
else:
    print(f"\n[4/4] ⚠ 今日无符合条件的放量股票")

print(f"\n  完成 — {datetime.now().strftime('%Y-%m-%d %H:%M:%S')}")

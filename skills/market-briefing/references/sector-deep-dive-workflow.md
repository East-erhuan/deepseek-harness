# Sector Deep-Dive Investment Analysis Workflow

Full workflow for multi-sector investment opportunity analysis, as done on 2026-07-13.

## Steps

### 1. Market-Level Overview
```
moneyflow_mkt_dc(trade_date=date)
→ close_sh, pct_change_sh, close_sz, pct_change_sz
→ net_amount, net_amount_rate
→ buy_elg_amount, buy_lg_amount, buy_md_amount, buy_sm_amount
```
Single call gives: index closes, total institutional/retail flows, and flow rate.

### 2. Industry-Level Ranking
```
moneyflow_ind_dc(trade_date=date, content_type='行业')
→ 496 sub-industries with net_amount, pct_change, 4-tier breakdown
```
⚠️ Response is ~250KB. Use `fields` param to reduce payload if needed.
Sort by net_amount ascending for outflows, descending for inflows.
Key sectors to watch: 电子, 半导体, 通信, 计算机, 机械设备, 军工, 中药, 银行, 石油石化.

### 3. Individual Stock Data (batch by board)
```
daily(ts_code=list_of_codes, start_date=date, end_date=date)
→ open/high/low/close/pre_close/change/pct_chg/vol/amount
```
Batch SH codes and SZ codes in separate calls (e.g., 688xxx in one, 002xxx/300xxx in another).
Typical watchlist: 15-25 stocks across 算力/光模块/华为链/半导体设备/半导体材料/AI芯片/存储/信创/机器人.

### 4. Moneyflow for Key Stocks
```
moneyflow(ts_code=list, trade_date=date)
→ 4-tier net amounts per stock (buy_sm/sell_sm, buy_md/sell_md, buy_lg/sell_lg, buy_elg/sell_elg)
```
Key signal: stocks with positive net_mf_amount on down days = institutional accumulation.

### 5. Technical Factors (last 3 trading days)
```
stk_factor(ts_code=list, start_date=date-3, end_date=date)
→ MACD (dif/dea/bar), KDJ (k/d/j), RSI (6/12/24), BOLL (upper/mid/lower), CCI
```
B2 scoring criteria:
- MACD golden cross (+MACD bar) = strong buy
- KDJ_J < 0 = oversold bounce candidate
- KDJ_J > 100 = overbought, avoid chasing
- CCI < -100 followed by recovery = potential reversal
- Price at BOLL lower band + MACD converging = bottom signal

### 6. Cross-Reference & Synthesize
For each sector: which stocks held up (anti-fragile) vs which got crushed (panic).
Rank by: MACD direction + moneyflow direction + relative strength.

## Key Red Flags
- Stock with KDJ_J > 100 AND negative moneyflow = distribution
- Entire sector with unified massive outflow (>100亿) = systemic rotation, not stock-specific
- Only defensive sectors showing positive flow = risk-off day

## Key Green Flags
- Stock with positive moneyflow on sector-down day = smart money buying
- MACD golden cross + moneyflow confirmation = high-conviction B2
- KDJ deep oversold (J < -10) + price holding above BOLL lower = potential bounce

## Data Accuracy
Every numeric value MUST come from actual API return data. Never fabricate or recall from memory.
If API response is truncated, save to file and parse — do not guess.

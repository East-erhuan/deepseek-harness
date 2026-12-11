# Backtest Data Sources

## Primary: Eastmoney Historical K-line API (no token, longest history)

**Recommended for all backtesting. 2000 bars ≈ 8 years — sufficient for 60/200-day lookbacks.**

```bash
# secid: 1.{code} for SH (60/68), 0.{code} for SZ
# klt=101: daily, fqt=1: 前复权, lmt up to 2000
curl -sL --max-time 15 \
  -H "User-Agent: Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/120.0.0.0" \
  -H "Referer: https://quote.eastmoney.com/" \
  "https://push2his.eastmoney.com/api/qt/stock/kline/get?secid=1.600000&fields1=f1,f2,f3,f4,f5,f6&fields2=f51,f52,f53,f54,f55,f56,f57,f58,f59,f60,f61&klt=101&fqt=1&end=20500101&lmt=2000"
```

**Response:** `data.klines` = array of comma-separated strings:
```
"2020-01-02, open, close, high, low, volume(手), amount, amplitude%, chg%, chg_amt, turnover%"
```

**Python parser:**
```python
parts = row.split(',')
date=parts[0], open=float(parts[1]), close=float(parts[2]),
high=float(parts[3]), low=float(parts[4]), volume=float(parts[5])  # 手
```

**Index data** uses same API: `secid=1.000001` for 上证指数, `secid=0.399001` for 深证成指.

## Secondary: tushare pro API (token required, most comprehensive)

```python
import tushare as ts
ts.set_token('your_token')
pro = ts.pro_api()

# Daily data
df = pro.daily(ts_code='000001.SZ', start_date='20240101', end_date='20250601')
# Returns: ts_code, trade_date, open, high, low, close, pre_close, change, pct_chg, vol, amount

# Financial data (quarterly)
fin = pro.fina_indicator(ts_code='000001.SZ', start_date='20240101')
```

## Backup: Tencent Finance K-line API

No token required. Good for quick backtests when tushare is unavailable.

```bash
# URL format
https://web.ifzq.gtimg.cn/appstock/app/fqkline/get?param={market}{code},day,,,{days},{fq}

# market: sh (Shanghai) or sz (Shenzhen)
# fq: qfq (前复权), leave empty for no adjustment
# days: max ~800

# Example
curl "https://web.ifzq.gtimg.cn/appstock/app/fqkline/get?param=sh600519,day,,,800,qfq"
```

**Response format:**
```json
{
  "code": 0,
  "data": {
    "sh600519": {
      "qfqday": [
        ["2026-04-29", "54.830", "54.990", "55.080", "54.200", "591509.000"]
      ]
    }
  }
}
```

**K-line fields:** `[date, open, close, high, low, volume(手)]`

Note: volume is in 手 (100 shares), divide by 100 for shares.

## Backup: 新浪财经 API (full market sorting)

```bash
# All A-shares sorted by turnover
curl "https://vip.stock.finance.sina.com.cn/quotes_service/api/json_v2.php/Market_Center.getHQNodeData?page=1&num=80&sort=amount&asc=0&node=hs_a"
```

Returns: symbol, code, name, trade, changepercent, amount(元), volume(股), turnoverratio, mktcap, per, pb

Best for: finding the most active stocks, market-wide rankings.

## Rate Limiting

- **tushare**: 200 calls/min for free tier, 2000/min for paid
- **Tencent**: ~5 calls/sec, 300 calls/minute before temporary block
- **Sina**: ~3 calls/sec, polite delay recommended
- Add `time.sleep(0.3)` between calls as minimum courtesy

## Code Prefix Rules

| Exchange | Tencent prefix | tushare suffix | Example |
|----------|---------------|----------------|---------|
| Shanghai main | sh | .SH | sh600519 → 600519.SH |
| STAR (科创板) | sh | .SH | sh688981 → 688981.SH |
| Shenzhen main | sz | .SZ | sz000001 → 000001.SZ |
| ChiNext (创业板) | sz | .SZ | sz300750 → 300750.SZ |
| BSE (北交所) | bj | .BJ | bj920808 → 920808.BJ |

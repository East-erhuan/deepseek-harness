# East Money push2 API Reference

The `push2.eastmoney.com` API is an unauthenticated, reliable source for same-day A-share board/stock data. Use via `browser_console` in cron mode (execute_code is blocked).

## Base URL
```
https://push2.eastmoney.com/api/qt/clist/get
```

## Common Parameters

| Param | Value | Description |
|-------|-------|-------------|
| pn | 1 | Page number |
| pz | 10-500 | Page size |
| po | 0/1 | Sort order: 0=descending, 1=ascending |
| np | 1 | ? |
| fltt | 2 | ? |
| invt | 2 | ? |
| fid | f3 | Sort field (f3 = pct_change) |
| fs | varies | Filter string (see below) |
| fields | comma-sep | Which fields to return |

## Filter Strings (fs parameter)

| fs value | What it returns |
|----------|----------------|
| `m:90+t:3` | Concept boards (概念板块) |
| `m:90+t:2` | Industry boards (行业板块) |
| `m:0+t:6,m:0+t:80,m:1+t:2,m:1+t:23` | All A-shares (沪深A股) |

## Key Field Mappings

| Field | Description |
|-------|-------------|
| f2 | Latest/close price |
| f3 | Pct change (already as percentage, e.g. 4.51 means +4.51%) |
| f4 | Change amount |
| f12 | Code (e.g. "BK1623" for boards, "600000" for stocks) |
| f14 | Name (Chinese) |
| f104 | Up count (上涨家数, board-level) |
| f105 | Down count (下跌家数, board-level) |
| f128 | Lead stock name (领涨股, board-level) |
| f129 | Lead stock code (领涨股代码, board-level) |
| f140 | Lead stock ts_code |
| f141 | Lead stock limit-up flag (1=涨停) |

## Sorting

- `po=1&fid=f3`: Ascending by pct_change → for TOP gainers, get the last items
- `po=0&fid=f3`: Descending by pct_change → for TOP losers, get the first items

## Usage Pattern (in browser_console)

```javascript
// Get concept board data
const resp = await fetch(
  'https://push2.eastmoney.com/api/qt/clist/get' +
  '?pn=1&pz=10&po=1&np=1&fltt=2&invt=2&fid=f3' +
  '&fs=m:90+t:3&fields=f2,f3,f14'
);
const data = await resp.json();
const boards = data.data.diff;
// boards[0].f14 = name, boards[0].f3 = pct_change
```

## Gotchas

- "昨日打二板以上表现" and similar special stats boards appear in concept board results. Filter them out — they're not real concepts.
- The API returns pct_change already scaled as percent (4.51 = +4.51%), no division needed.
- Total item count is in `data.data.total`.
- No authentication or rate limiting observed.
- Response is always UTF-8 JSON.

---

# 北向资金 / 沪深港通 API

## 实时数据 API（当日盘中）

```
GET https://push2.eastmoney.com/api/qt/kamt/get
  ?fields1=f1,f2,f3,f4,f5,f6,f7,f8,f9,f10,f11,f12,f13
  &fields2=f51,f52,f53,f54,f55,f56,f57,f58,f59,f60,f61,f62,f63
  &lmt=1
```

返回 JSON，`data` 下一级结构：

| 键 | 含义 |
|----|------|
| `sh2hk` | 沪股通（北向-沪） |
| `sz2hk` | 深股通（北向-深） |
| `hk2sh` | 港股通-沪（南向） |
| `hk2sz` | 港股通-深（南向） |

每个 Market 下的关键字段：

| 字段 | 含义 | 单位 |
|------|------|------|
| `buyAmt` | 买入金额 | 万元 |
| `sellAmt` | 卖出金额 | 万元 |
| `buySellAmt` | 成交总额（买+卖） | 万元 |
| `netBuyAmt` | **净买额（买-卖）** | 万元 |
| `allNetAmtIn` | 历史累计净流入 | 万元 |
| `dayNetAmtIn` | 当日额度已用 | 万元（盘中实时） |

**⚠️ 注意：实时 API 只返回当日数据，无法拉历史。**

## ⛔ 历史 K 线 API（不可用于拉历史净额）

```
GET https://push2his.eastmoney.com/api/qt/kamt.kline/get
  ?fields1=f1,f2,f3,f4
  &fields2=f51,f52,f53,f54
  &klt=101  (或 klt=1)
  &lmt=5
```

**这个 API 返回的是每日额度数据，不是实际成交净额！**

每条记录格式：`date,quota_used,quota_remaining,cumulative_quota`

- `quota_used` 每天固定 4,200,000（沪/深股通各 420亿额度）
- 这表示额度用完，不代表实际净买入等于 420亿
- **不要用这个 API 拉历史净额——数据是错的**

## Tushare vs 东方财富 对比

| 项 | Tushare `moneyflow_hsgt` | 东方财富实时 API |
|----|--------------------------|-----------------|
| 历史数据 | ✅ 支持 | ❌ 仅当日 |
| 单位标注 | 文档写"亿元"（❌错误） | 明确标注万元 |
| 实际单位 | **万元** | 万元 |
| 净额/总额 | `north_money` = 净流入 | `netBuyAmt` = 净买额 |
| 可靠性 | 港交所源数据，可靠 | 东方财富源数据，可靠 |

**结论：拉北向历史净额用 Tushare `moneyflow_hsgt`，当天实时看净额用东方财富实时 API。**

## 网页验证

东方财富北向页面：`https://data.eastmoney.com/hsgt/index.html`
- 页面默认显示南向（港股通），需往下滚动找北向板块
- 或直接看 `sh2hk`/`sz2hk` 实时 API 的 `netBuyAmt` 字段

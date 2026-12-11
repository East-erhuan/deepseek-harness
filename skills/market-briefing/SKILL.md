---
name: market-briefing
description: "Generate daily market briefings in Chinese — A-share and US markets, with index data, money flow, sector heat, and one-line summaries."
version: 1.0.0
author: Hermes Agent (consolidated from a-share-market-briefing, us-market-briefing)
metadata:
  hermes:
    tags: [market-briefing, A-share, US-market, daily-report, cron, tushare, eastmoney, sina-finance]
---

# Market Briefings — A-Share & US Markets

Unified skill for generating daily Chinese-language market briefings. Two variants share the same template structure but target different markets with different data sources.

## Common Output Format

```
📊 **[Market]市场简报**（YYYY年MM月DD日 周X）

一、**大盘表现**  — index table + total turnover
二、**资金动向**  — money flow
三、**板块热度**  — top/bottom sectors
四、**情绪指标**  — limit up/down counts
五、**一句话总结** — ≤30 Chinese chars
```

- Chinese text, data-driven, no fabrication
- Missing data: explicitly "数据暂缺"
- One screen maximum
- Highlight large moves (>1% A-share, >2% US) with emoji
- Cron mode: `execute_code` is BLOCKED, use terminal + browser_navigate

---

## Section 1: A-Share Market Briefing (A股简报)

### Triggers
- Cron: "生成一份当日 A 股市场简报"
- User: "A股简报" / "今天A股怎么样"

### 1. Check Trading Day
`mcp_tushareMcp_trade_cal` with `exchange=SSE`. If `is_open=0`, reply "今日A股休市。"

### 2. Index Data
**Use `dc_index` (概念板块) or `rt_idx_k` (real-time) — NOT `index_daily`.** `index_daily` frequently returns `[]` for same day. `dc_index` with `idx_type='行业板块'` returns all sector pct_change+up/down counts for today. `moneyflow_ind_dc` with `content_type='行业'` adds fund flow. Both verified working on 2026-06-29.
Query: `ts_code=000001.SH,399001.SZ,399006.SZ,000688.SH` (上证, 深证, 创业板, 科创50) for `rt_idx_k` only.

### 3. Money Flow
`mcp_tushareMcp_moneyflow_hsgt` for north-bound. T+1 delay common — use most recent available date.

**⚠️ North-bound field ambiguity**: `north_money` always equals `hgt + sgt` numerically. Tushare docs label `north_money` as "北向资金净流入" and `hgt`/`sgt` as "买入成交金额" — contradictory. In practice, treat as **net north-bound flow** (净额). Unit is 万元: `361519.21` → 36.15亿. If user questions accuracy, acknowledge the labeling ambiguity and offer to verify with East Money live page. East Money `push2.eastmoney.com/api/qt/kamt/get` provides same-day live data with explicit `dayNetAmtIn` field for verification; historical daily data from East Money requires a different endpoint not yet confirmed.

### 4. Sector Heat & Flow (推荐方式)
**Preferred: `moneyflow_ind_dc` with selected fields** — returns both sector-level pct_change AND net_amount in one compact call. Use reduced fields to avoid truncation:

```
moneyflow_ind_dc(content_type='行业', trade_date='YYYYMMDD', 
  fields=['trade_date','ts_code','name','pct_change','net_amount','net_amount_rate'])
```

Sort by `net_amount` desc for top inflows, asc for top outflows. Response is compact (~100KB for 496 sub-industries vs 250KB+ with default fields).

**Fallback: `dc_index` with `idx_type='行业板块'`** — returns pct_change + up/down counts but NO fund flow data. Response with all default fields frequently exceeds 150KB and gets truncated. Use only when flow data isn't needed.

**Avoid `dc_index` for briefing use** — it provides up/down counts and leading stock info but is redundant with `moneyflow_ind_dc` which gives the more actionable fund flow data in a more compact response.

### 5. Limit Up/Down Stats
Attempt in order: `limit_list_d` → `limit_list` → East Money pagination → mark "数据暂缺"
Rate limit: 1 call/min, escalates to 1/hr.

### A-Share-Specific Pitfalls

**🚨 DATA ACCURACY IRON RULE**: Every price, date, percentage, ratio, or numeric figure MUST come from actual API return data. NEVER fabricate, guess, or recall from memory. If an API response is truncated or saved to a temp file, always read the file before citing any number. A fabricated number (e.g., claiming a stock hit 430 when real max was 395) is the highest-severity error. If actual data contradicts memory, use actual data and flag the correction.

**Data source reliability for same-day:**
- `index_daily` for today: almost always `[]`. Use `rt_idx_k` or `moneyflow_mkt_dc` instead.
- **`moneyflow_mkt_dc`**: best single call for same-day market overview — returns Shanghai/Shenzhen close, pct_change, and all four tier net amounts (elite/large/mid/retail) in ONE call. Also gives total market net_amount and net_amount_rate.
- **`moneyflow_ind_dc` with `content_type='行业'` + reduced fields**: BEST for sector briefing. Returns ~496 sub-industries with pct_change + net_amount. With fields limited to 5-6 columns, response is ~100KB and almost never truncates. Sort by net_amount for inflow/outflow ranking.
- **`dc_index` with `idx_type='行业板块'`**: returns pct_change + up/down counts but NO fund flow. Default fields cause 150KB+ output that frequently truncates. Deprioritize for briefings — use `moneyflow_ind_dc` instead.
- `tdx_*`, `ths_*`, `kpl_list`, `cls_index`: may return 40203 for basic accounts.
- `limit_list_d` and `limit_list` for today: can return `[]` depending on ingestion pipeline.
- MCP server: after 3 consecutive failures, auto-blocks ~45s. Spread calls.

**Parsing truncated moneyflow responses**: When `moneyflow_ind_dc` output is too large and saved to a temp file, the outer format is `{"result": "[escaped JSON array]"}`. Parse with:
```python
outer = json.loads(content)
inner = json.loads(outer['result'])  # inner is list of dicts
ranked = sorted(inner, key=lambda x: x['net_amount'])  # asc = outflow
```

**Sector deep-dive workflow** (for investment analysis, not daily briefings):
1. Pull `moneyflow_mkt_dc` → get market-level flow + index close
2. Pull `moneyflow_ind_dc` → rank all 496 sub-industries by net_amount
3. Pull `daily` for 10-20 key stocks (parallel batch calls by board)
4. Pull `stk_factor` for top picks (MACD/KDJ/RSI/CCI/BOLL for last 3 days)
5. Pull `moneyflow` for individual stocks on the day
6. Cross-reference technical signals with sector-level flows
7. Synthesize into B2-scoring framework

See `references/eastmoney-apis.md`, `references/tushare-coverage.md`, `references/sector-deep-dive-workflow.md`, `references/north-bound-data.md`, and `references/etf-national-team-monitoring.md` for details.

**Truncated MCP responses**: `moneyflow_ind_dc` with default fields or `dc_index` with all fields frequently exceeds 250KB. When truncated, Hermes auto-saves to `/tmp/hermes-results/call_*.txt` with a `<persisted-output>` wrapper. Use `execute_code` to parse: `json.loads(outer) → json.loads(outer['result']) → process`. **Better**: use `moneyflow_ind_dc` with reduced fields (5-6 columns) to avoid truncation entirely (~100KB response).

**ETF 国家队监测**: When the user asks about 国家队/中央汇金/机构托市/护盘 signals, load `references/etf-national-team-monitoring.md`. Core workflow: pull `fund_share` for 510300/510310/510050/588000/510500/159915 over 30-60 days, identify crash-day share spikes (>3% single-day increase on index drop >1.5%), cross-reference with `moneyflow_mkt_dc` net amounts, estimate capital scale via share_change × estimated_NAV.

---

## Section 2: US Market Briefing (美股简报)

### Triggers
- Cron: "生成一份前一个交易日的美股市场简报"
- User: "美股简报" / "美股昨天怎么样"

### 1. Check Trading Day
`mcp_tushareMcp_us_tradecal` for yesterday. If `is_open=0`, reply "昨晚美股休市。"

### 2. Data Collection — PRIMARY: Sina Finance
**One curl call for all US indexes + stocks.** Free, no API key, reliable.

```bash
curl -s 'https://hq.sinajs.cn/list=gb_$dji,gb_$ixic,gb_$inx,gb_vxx,gb_nvda,gb_aapl,gb_msft,gb_tsla,gb_googl,gb_baba,gb_pdd,gb_bidu' \
  -H 'Referer: https://finance.sina.com.cn' \
  -H 'User-Agent: Mozilla/5.0' \
  | iconv -f gbk -t utf-8
```

Symbols: gb_$dji (道琼斯), gb_$ixic (纳斯达克), gb_$inx (标普500), gb_vxx (VIX proxy), gb_nvda, gb_aapl, gb_msft, gb_tsla, gb_googl (tech), gb_baba, gb_pdd, gb_bidu (中概股)

### FALLBACK: Tushare
`mcp_tushareMcp_us_daily` requires level 3+ permissions — most accounts get 40203. Test one stock first.

### US-Specific Pitfalls
- **Sina encoding**: Always GBK. Pipe through `iconv -f gbk -t utf-8`.
- **Tushare `us_daily` 40203**: Most free accounts can't access. Use Sina.
- **`us_daily_adj` rate limit**: 1 call/min → 1/hr after first call.
- **`index_global` returns `[]`** for recent dates.
- **VIX**: Not directly available. Use VXX ETF as proxy.
- **Cron mode**: `execute_code` blocked. Save curl to file then `python3 -c` for processing.
- See `references/sina-us-stock-format.md` for field layout.

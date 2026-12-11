# Tushare Interface Coverage for Same-Day A-Share Data

This documents which Tushare MCP interfaces return data on the SAME trading day (2026-06-12 tested). Most batch/DW interfaces have T+1 ingestion delay.

## ✅ WORK for same-day data

| Interface | What it returns | Notes |
|-----------|----------------|-------|
| `trade_cal` | Trading calendar | Works for any date, current or future |
| `rt_idx_k` | Real-time index daily K | Returns closing data by ~15:30. Use instead of `index_daily`. Supports multiple ts_code comma-separated. |
| `rt_k` | Real-time stock daily K | Same-day stock OHLCV. Supports wildcards like `6*.SH`. |
| `moneyflow_hsgt` (previous day) | North-bound money flow | Current day often returns `[]` or 0.00. Previous day data is available. Use `start_date`/`end_date` spanning multiple days and pick the latest non-zero record. |

## ❌ Return `[]` on same day (T+1 delay)

| Interface | What it returns | Workaround |
|-----------|----------------|------------|
| `index_daily` | Index daily OHLCV | Use `rt_idx_k` instead |
| `index_dailybasic` | Index PE/PB/turnover | Wait for next day |
| `daily_info` | Market-level stats (turnover, PE, counts) | Previous day data available via `trade_date=prev_day` |
| `limit_list_d` | Limit up/down/break stats | Wait for next day, or use East Money fallback |
| `top_list` | Dragon-tiger board (龙虎榜) | Wait for next day |
| `margin` | Margin trading summary | Wait for next day |
| `moneyflow` | Individual stock money flow | Wait for next day |

## ❌ Permission errors (40203) — require higher Tushare points

| Interface | What it returns | Fallback |
|-----------|----------------|----------|
| `dc_index` | East Money concept board index | East Money push2 API |
| `dc_concept` | East Money concept board lists | East Money push2 API |
| `dc_daily` | East Money concept/industry board OHLCV | East Money push2 API |
| `tdx_daily` | TDX board OHLCV | East Money push2 API |
| `tdx_index` | TDX board info | East Money push2 API |
| `ths_index` | THS board info | East Money push2 API |
| `ths_daily` | THS board OHLCV | East Money push2 API |
| `kpl_list` | KaiPanLa limit-up lists | East Money push2 API |
| `moneyflow_mkt_dc` | Market-level money flow (East Money src) | N/A |
| `cls_index` | CLS concept boards | East Money push2 API |

## ⚠️ Rate-limited interfaces

| Interface | Rate limit | Escalation |
|-----------|-----------|------------|
| `limit_list_d` | 1 call/minute | 1 call/hour after repeated calls |
| `limit_list` | Returns 40101 (wrong interface name) | Don't use |

## ⚠️ MCP server fragility

After ~3 consecutive failures (any interface), the Tushare MCP server enters a 45-second cooldown where ALL calls return "unreachable after 3 consecutive failures". Spread interface calls across at least 15s intervals, and never retry the same failed interface more than twice.

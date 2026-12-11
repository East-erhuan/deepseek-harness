# Example Off-Peak Schedule (quant pipeline)

DeepSeek peak/valley pricing (updated 2026-08): peak = Beijing **9:00-12:00 AND 14:00-18:00**; all other hours off-peak (half price).
User convention: ALL Hermes cron jobs run off-peak, preferred slot **18:10-19:00** (evening — data settled, machine awake, no sleep risk).

Reference layout used for the 2026-08-14 migration (dependency-ordered):

| Time (Beijing) | Job | Cadence | Why |
|---|---|---|---|
| 18:10 | Local kline DB update | Mon-Fri | First — downstream jobs need fresh data (Tushare settles ~17:30) |
| 18:15 | National-team ETF monitor | Mon-Fri | API call, no CPU contention; WeChat deliver |
| 18:20 | QA191 daily signals | Mon-Fri | After DB update |
| 18:22 | QA191 paper trading | Mon-Fri | Uses signals/DB |
| 18:24 | Style rotation v4 paper | Mon-Fri | Uses DB |
| 18:26 | Vanguard v3 rebalance | Mon-Fri | Uses DB; monthly logic inside script |
| 18:45 | Daily email report | Mon-Fri | After all paper runs finish |
| 18:55 | Quant log → Obsidian sync | Daily | After reports written (no_agent script) |
| 18:30 | WeChat article batch fetch | Wed | Non-trading dependency |
| 18:30 | Memory/skills prune check | Fri | WeChat deliver, low priority |
| 18:10 | QA191 monthly retrain | Sat | Long job → start of off-peak, cheapest |

Ordering rules that generalize:
- Data producers first, consumers after.
- Report/sync jobs last in the chain.
- WeChat-delivered jobs in the evening slot (~18:15-18:30) — less iLink congestion than daytime peak.
- Long/expensive jobs early in the off-peak window.
- `no_agent` script jobs (model: null) only need schedule changes, not model pinning.

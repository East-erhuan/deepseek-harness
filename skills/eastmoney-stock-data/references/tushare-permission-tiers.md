# Tushare 积分权限速查（8120积分实测，2026-07-13）

| 接口 | 8120积分 | 用途 | 备注 |
|------|:---:|------|------|
| `daily` | ✅ | 日K线 | 当日数据常返回[]，需T+1 |
| `stk_factor` | ✅ | MACD/KDJ/RSI/BOLL/CCI | 基础版(非pro)可用 |
| `moneyflow` | ✅ | 个股四档资金流 | 小/中/大/超大单拆解 |
| `fina_indicator` | ✅ | 财务指标 | ROE/毛利率/周转率等 |
| `disclosure_date` | ✅ | 财报预约/实际披露日 | |
| `forecast` | ✅ | 业绩预告 | 预增/预减/扭亏等 |
| `express` | ✅ | 业绩快报 | 收入/利润/资产快报 |
| `moneyflow_mkt_dc` | ✅ | 大盘资金流(东财) | |
| `moneyflow_ind_dc` | ✅ | 行业/概念板块资金流 | |
| `dc_index` | ✅ | 东财行业板块指数 | |
| `limit_list_d` | ✅ | 涨跌停明细 | |
| `index_daily` | ✅ | 指数日线 | 当日返回[]，T+1正常 |
| `bak_daily` | ✅ | 备用行情 | |
| `daily_basic` | ✅ | 每日指标 | PE/PB/总市值等 |
| `cyq_perf` | ❌ | 筹码分布 | 返回[]，可能需更高积分 |
| `stk_factor_pro` | ❌ | 技术因子专业版 | 返回[] |
| `anns_d` | ❌ | 全量公告列表 | 40203，替代方案见下方 |
| `irm_qa_sh/sz` | ❌ | 投资者互动问答 | 40203 |
| `research_report` | ❌ | 券商研报 | 40203 |
| `dc_concept` | ❌ | 东财概念列表 | 40203 |
| `ths_index` | ❌ | 同花顺指数 | 返回[] |
| `rt_idx_k` | ❌ | 实时指数行情 | 40203 |

## anns_d 替代方案：上交所浏览器爬取

见 `references/sse-announcement-scraping.md`。

## 关键注意

1. `index_daily` 和 `daily` 的当日数据经常返回[]，这是Tushare数据入库延迟问题，不是权限问题。用T+1日期查询即可。
2. `moneyflow` 必须拉连续2天数据对比，单日数据无法判断趋势。
3. `stk_factor` 连续3天才有趋势意义。MACD/KDJ的交叉至少需要前后各一天确认。

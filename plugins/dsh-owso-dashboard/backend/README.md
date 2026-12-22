# dsh-owso-dashboard 的配套后端（0.2.0，2026-12-22）

这里是 `dsh-owso-dashboard` 0.2.0 「短线增强 · 同花顺 × 本地」的**配套源码副本**。
插件运行时只读 `out/snapshot_<date>.json`，不直接跑这些文件；没有它们，面板仍能渲染（短线增强卡片为空）。

## 文件放在哪

| 本目录 | 本机工作区位置 |
|---|---|
| `market-dashboard/short_term.py` | `E:\Deepseek Harness Doc\05-选股策略\market-dashboard\short_term.py` |
| `market-dashboard/build.py` | `…\market-dashboard\build.py` |
| `market-dashboard/fetch.py` | `…\market-dashboard\fetch.py` |
| `market-dashboard/auto_update.py` | `…\market-dashboard\auto_update.py` |
| `market-dashboard/template.html` | `…\market-dashboard\template.html` |
| `market-dashboard/README.md` | `…\market-dashboard\README.md`（短线增强口径与日更说明） |
| `quant-scripts/ths_supplement_sync.py` | `E:\Quant\scripts\ths_supplement_sync.py` |

`market-dashboard\` 的其余文件（`web_fallback.py`、`vendor/echarts.min.js`、`dashboard.db`、`out/`、`logs/`）以及
`E:\Quant\data` 的本地库 / `ths_extra.db` **不在仓库里**：含数据与个人环境，按原 `market-dashboard` 项目部署即可。
`auto_update.py` 里的默认路径是原工作区的绝对路径；移植时改 `KLINE_DB` / `BASIC_DB` / `LIMIT_DB` / `THS_SCRIPT` /
`short_term.py` 的 `THS_DB` / `REF_DB` / `KLINE_DB` / `BASIC_DB`，或在插件 config 里用 `dir` 指向看板工程。

## 跑起来需要什么

- `E:\Quant\data\ths_extra.db`（同花顺增补库：`ths_limit_up_pool`、`ths_hot_rank_history`、`ths_index_daily`、
  `ths_index_catalog`）与 `ref.db`（`ths_member`）。由 `ths_supplement_sync.py` 维护。
- `hithink-finance` CLI（OAuth 登录；`sync-daily` 用 `special hot-stock-history` / `special limit-up-pool` /
  `index history-batch`）。
- Tushare token（`fetch.py` 拉 `top_list` / `top_inst` 等；路径在文件顶部 `TOKEN_FILE`）。
- Python 3.9+（`pandas` / `numpy`；`auto_update.py` 需要 `tushare`）。

## 日更顺序

```
auto_update.py
  ├─ 补 K 线缺口（本地 local_kline.db）
  ├─ fetch.py             ← 含龙虎榜 lhb / lhb_inst 落 dashboard.db
  ├─ ths_supplement_sync.py sync-daily --workers 4 --budget 100   ← 只补新交易日的 THS 数据
  └─ build.py             ← short_term.short_block() 写 payload.short → out/index.html + snapshot_*.json
```

`--no-ths` 或 `OWSO_SKIP_THS=1` 可关掉 THS 步骤；同花顺上游不可达时它在预算内失败并继续 build，
短线区块沿用最近一次 THS 数据并标「滞后 N 日」。

## 数据口径（摘要）

详见 `market-dashboard/README.md` 的「短线增强」一节与 `docs/UPGRADE-0.2.0.md`。

- 看板日期、THS 日期、龙虎榜日期分别展示；THS 落后写 `short.lag`。
- THS 涨停池含 ST；本地 `limit_d` 非 ST。
- 连板晋级：`1进2` = 昨日 `continue_day_cnt=1` 今日续板 / 昨日首板；`连板晋级` = 昨日 ≥2 板今日续板 / 昨日 ≥2 板；
  `昨停溢价` = 昨日涨停股今日平均涨跌幅。
- 强势板块按 5 日涨幅：概念成交额 ≥50 亿、行业 ≥20 亿；涨停家数 / 龙头按 `ref.ths_member` 成分匹配 THS 涨停池（剔 ST）。
- 龙虎榜：同股多个理由取 `l_amount` 最大主榜；机构 = `exalter='机构专用'`；活跃席位剔除非营业部口径。

## 未上传

- 任何 `*.db`、`out/`、`logs/`、token、`.env`、`_preview.html` / `_ssr.html`。
- `E:\Quant\scripts` 中与 THS 无关的其余脚本（日更流水线等）。

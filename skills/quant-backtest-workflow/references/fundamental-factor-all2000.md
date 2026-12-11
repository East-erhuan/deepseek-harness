# 基本面因子·全A2000池 集成结果

> 日期: 2026-07-02 | QA191-0702 | XGBoost MSE | 全A2000池 | Purge 5d

## 配置

- 因子: 25 OHLCV (降维后) + 20 基本面 = 45因子
- 基本面来源: Tushare fina_indicator (季频) + daily_basic (日频)
- 时间对齐: ann_date 前向填充
- 数据缓存: parquet 格式，`cache/fund_lookup.parquet`

## Walk-Forward 结果 (6窗口, 2023.7~2026.6)

| 指标 | QA191-2000 (25 OHLCV) | +基本面 (45因子) | 变化 |
|------|----------------------|-----------------|------|
| WF 夏普 | 4.88 | **5.20** | +6.6% |
| Pre-924 夏普 | 1.33 | **2.03** | **+52.6%** |
| Post-0409 夏普 | 6.32 | 6.38 | +0.06 |
| Calmar | 29.28 | **36.58** | +25% |
| 最大回撤 | -14.8% | **-11.9%** | 改善 2.9pp |
| 胜率 | 32.6% | 34.9% | +2.3pp |

## 特征重要性

基本面因子贡献 **44.4%** 的特征重要性（CSI500版仅15%）。全A2000池中大盘股更多，基本面信号更强。

**Top 5 基本面因子:**
1. tr_yoy (营收同比增长率) — 0.0269
2. bps (每股净资产) — 0.0264
3. turnover_rate (换手率) — 0.0261
4. quick_ratio (速动比率) — 0.0249
5. or_yoy (营业利润同比增长率) — 0.0240

## 完整因子列表

**OHLCV (25个):** mom/ma_dev/vol/amp/pos/vr/ar × 6窗口 + rsi × 4 + macd × 2 + ma_cross × 3 + dd/up × 3 + skew × 2 + gap + intraday + co_ratio

**基本面 (20个):** roe, roa, grossprofit_margin, netprofit_margin, debt_to_assets, current_ratio, quick_ratio, tr_yoy, or_yoy, basic_eps_yoy, bps, cfps, pe, pb, ps, dv_ratio, turnover_rate, total_mv, circ_mv, ln_mv

## 核心认知

1. **基本面是正常市场稳定器** — Pre-924改善巨大(+52.6%)，Post-0409基本不变。说明基本面在极端行情中信号被淹没，但在正常市场中显著提高选股质量
2. **池子越大基本面越强** — 全A2000版权重44% vs CSI500版15%，大盘股的基本面数据更完整
3. **与OHLCV因子低相关** — 基本面因子在特征重要性中与量价因子均匀分布，无单一因子主导
4. **不需离散化** — 连续值直接输入MSE回归即可，与OHLCV因子无缝融合

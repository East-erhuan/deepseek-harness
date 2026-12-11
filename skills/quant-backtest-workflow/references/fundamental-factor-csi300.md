# Vanguard Strategy: Fundamental-Driven CSI300 Monthly Rebalance

## Evolution Summary

| Version | Pool | Factors | Key Innovation | CAGR | Sharpe | MaxDD |
|---------|------|---------|---------------|------|--------|-------|
| v1 | CSI300 | 13 (7F+6T) | Equal-weight scoring | 4.1% | 0.07 | -35.6% |
| v2 | CSI300 | 14 (+估值) | Neutralization + XGBoost + QVM + Timing | 7.2% | 0.30 | -17.6% |
| v3 | CSI300 | 7 (IC-filtered) | IC analysis + IC_IR weights + expanding XGBoost | 8.3% | 0.34 | -11.3% |
| CSI800 | CSI800 | 7 | Expanded pool (CSI300+CSI500) | 4.2% | 0.13 | -14.0% |

**Best version: v3 (CSI300, 7 IC-filtered fundamental factors, expanding XGBoost, 200-day MA macro timing)**

## Key Findings

### 1. Momentum Factors FAIL on Monthly CSI300
Cross-sectional Rank IC analysis (2021-2026, 40 rebalance dates):

| Factor | IC_IR | Status |
|--------|-------|--------|
| debt_to_assets | +0.435 | ✅ Strongest |
| ocf_to_debt | +0.239 | ✅ |
| pb_inv (B/P) | +0.208 | ✅ |
| dd_60d | +0.164 | ✅ Reversal signal |
| pe_inv (E/P) | +0.142 | ✅ |
| rev_yoy | +0.114 | ✅ |
| roe | +0.081 | ⚠️ Weak but positive |
| ret_6m | +0.040 | ❌ |
| atr_pct | +0.029 | ❌ |
| gross_margin | -0.016 | ❌ Negative! |
| vol_chg | -0.099 | ❌ |
| ret_1m | -0.165 | ❌ Actively harmful |
| ret_3m | -0.216 | ❌ Actively harmful |

**Implication**: All price momentum factors should be tested for IC before inclusion in monthly fundamental strategies. On CSI300, they are noise at best, actively harmful at worst.

### 2. Factor Neutralization is Essential
Industry + market-cap cross-sectional regression neutralization reduced volatility from 29.3% to 17.7% (-40%). Without it, the portfolio concentrated in a few industries (白酒/半导体 in v1).

### 3. XGBoost Expanding Window > Periodic Retraining
Training XGBoost on ALL historical data every period (expanding window) outperformed retraining every 12 months. Minimum training samples: 300-500.

### 4. Dynamic Position Sizing Failed
Confidence-based tiered sizing (25/50/75/100%) performed WORSE than binary (100%/0%). Fixed 75% sizing also worse than 100%. The 200-day MA timing already provides sufficient downside protection.

### 5. CSI800 Diluted Alpha
Expanding from CSI300 to CSI800 halved the Sharpe (0.34→0.13). Mid-cap fundamental data quality is lower; fundamental factors that work on large caps don't translate to mid caps.

## Strategy Architecture (v3)

### Factor Pipeline
1. **Data**: CSI300 fundamentals (Tushare fina_indicator + income), daily prices (local_kline.db)
2. **Fundamental factors**: roe, gross_margin, ocf_to_debt, debt_to_assets, rev_yoy, np_yoy
3. **Valuation factors**: pe_inv (E/P), pb_inv (B/P) — computed from close/eps, close/bps
4. **Technical factors**: ret_1m/3m/6m, atr_pct, dd_60d, vol_chg (all later DROPPED per IC analysis)
5. **Neutralization**: Industry dummies + log(market_cap) cross-sectional regression per period
6. **Processing**: Winsorize (1%/99%) → Neutralize → Z-score (clip ±3σ)

### Scoring
- XGBoost prediction: 60% weight
- IC_IR composite: 25% weight (7 factors, weights: debt_to_assets=0.315, ocf_to_debt=0.173, pb_inv=0.150, dd_60d=0.119, pe_inv=0.103, rev_yoy=0.082, roe=0.059)
- QVM binary: 15% weight

### Risk Management
- 200-day MA on CSI300: below → full cash
- 20-day return < -10%: full cash
- Position: Top 30 stocks, equal weight, monthly rebalance

### Costs
- Buy: 0.03%, Sell: 0.13% (万3/万13)
- Monthly turnover: ~30%

## Scripts
- `vanguard_v1.py`: Baseline equal-weight (参考)
- `vanguard_v2.py`: +估值 + 中性化 + XGBoost + QVM + 择时
- `vanguard_v3.py`: +IC分析 + IC_IR加权 + 每期重训 (当前最佳)
- `vanguard_v4.py`: 动态仓位实验 (失败)
- `vanguard_csi800.py`: CSI800扩展实验 (失败)
- `dl_csi300_financials.py`: CSI300财务数据批量下载

All in `E:\HERMES DOC\quant\`

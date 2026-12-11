---
name: quant-backtest-workflow
description: "End-to-end quantitative strategy backtesting: signal construction, iterative debugging, common pitfalls, and performance evaluation. Use when building or debugging any quant strategy from scratch."
version: 1.17.0
author: Hermes Agent
metadata:
  hermes:
    tags: [quant, backtest, strategy, debugging, A-stock]
    category: investing
---

# Quantitative Strategy Backtesting Workflow

End-to-end workflow for building, debugging, and validating quantitative trading strategies in Python. Covers signal construction, iterative refinement, the most common pitfalls, and performance evaluation standards.

## When This Skill Activates

Use when the user:
- Wants to build or test a quantitative trading strategy
- Wants to compare custom factors against Alpha158 baseline
- Asks "does my factor improve Sharpe" or "对比基线"
- Gets suspicious backtest results and needs to debug
- Asks "why is my strategy losing money" or "is my backtest correct"
- Wants to validate a strategy before live trading
- Asks "哪里有成熟的策略或代码" (where to find established strategies)

## Before You Build: Prefer Mature Frameworks

**User preference**: Defer to established, high-star quant frameworks before building from scratch. Building a strategy from raw signals requires solving data fetching, backtesting engine, cost modeling, parameter optimization, and out-of-sample validation — all of which existing frameworks handle.

**Real example (B2 strategy)**: After 5 iterations and 6 improvements, a self-built momentum+pullback strategy achieved 39% annual returns without costs but only 18% after costs. In sideways markets, costs flipped returns from +6.4% to -10.1%. The strategy was ultimately abandoned in favor of Qlib + WorldQuant 101 Alpha.

**Recommended starting points** (see `references/mature-quant-resources.md` for full list):
- **QuantLab** (自建) — 统一回测框架，backtrader适配 + A股费率 + 因子评估 + 资金流因子。直接使用 `quantlab.py`/`qa191_v3_optimized.py`/`etf_rotation_v5.py`。详见 `references/quantlab-framework.md`
- **Backtrader** (已安装) — 事件驱动回测引擎，源码在 `quant/backtrader/`，venv在 `~/.hermes-docx-venv/`。171个py核心文件，50+内置指标
- **efinance** (已复制) — 东方财富免费数据API，`quant/efinance/`。龙虎榜/资金流向/季报，无需Tushare积分
- **Qlib** (44k⭐): 19 baseline models + 158 standardized factors — run `run_all_model.py` for instant baseline
- **WorldQuant 101 Alpha** (807⭐): 101 proven alpha factors, ready to use

**Rule of thumb**: Before writing a new strategy from scratch, check whether an existing framework already solves 80% of the problem. If yes, extend it rather than reinventing.

**Finding repos when `web_search` is down**: Use `gh` CLI to search GitHub directly:
```bash
gh search repos "keywords" --language=python --sort=stars --limit=10
gh repo view owner/repo --json stargazerCount,pushedAt,description --jq '.'
gh api repos/owner/repo/contents/path --jq '.[].name'  # explore dir structure
```
This pattern was used to discover Riskfolio-Lib (★4.4K), evaluate Qlib model_zoo, and filter zvt (★4.2K, skipped due to Tushare overlap).

**DL Model Layer & Portfolio Optimization (2026-07)**: The `quant/model/` directory now includes:
- `dl_models.py` — DoubleEnsemble (feature-shuffle ensemble on XGBoost/LightGBM) + TabNetRegressor (sparse-attention DL for tabular data)
- `portfolio.py` — HRP (Hierarchical Risk Parity), ERC (Equal Risk Contribution), MaxDiversification — all pure numpy/scipy
- Benchmark script: `quant/FLRT/qa191_benchmark.py` — 6-window WF comparison of XGBoost vs Ensemble vs TabNet + weight allocation comparison
See `references/dl-models-and-portfolio.md` for API docs and usage.

**Verified baseline (2026-06)**: LightGBM + Alpha158 on CSI300 achieves Sharpe 1.339, Annual Return +35.52% (2017-2020 test period), Max Drawdown -20.02%. This is the starting benchmark for any new A-share factor.

**⚠️ Alpha158 is already comprehensive**: The 158 factors encode momentum (Ref/ROC), pullback (Max/close ratio), volume patterns (Corr/Std/Sum) across 5/10/20/30/60-day windows. Adding naive price/volume factors (e.g., B2-style momentum + pullback + vol_ratio) is typically **redundant** — it adds noise and degrades performance. Verified: B2 → Sharpe dropped from 1.339 to 1.266 (-5.8%). See `references/qlib-pitfalls.md` for details and better approaches.

## Qlib Quickstart (WSL / editable install)

**Correct init pattern (tested 2026-06):**
```python
import sys
sys.path.insert(0, 'E:/HERMES DOC/quant/Qlib数据/qlib')  # required for editable install
from qlib import init  # NOT qlib.init
from qlib.constant import REG_CN
init(provider_uri='~/.qlib/qlib_data/cn_data', region=REG_CN)
```

Common import mistakes:
- `qlib.init(...)` → AttributeError. Use `from qlib import init; init(...)`
- Forgetting `sys.path.insert(0, ...)` → ImportError for editable installs
- Using `from qlib.config import C` → works but verbose. Prefer `from qlib import init`

**MLflow:** must export `MLFLOW_ALLOW_FILE_STORE=true` before importing qlib, or MLflow crashes on `FileStore`. Qlib's `R.start()` also runs `git diff --cached` which can spam stderr with git help text — skip MLflow for quick experiments, or run from a directory without a git repo.

## Core Workflow

### Step 1: Start Simple

Build the simplest version of your strategy first. One factor, one rule. Don't do multi-factor scoring or ML until the single-factor version makes sense.

```python
# Minimal viable backtest
df['ret'] = df.groupby('ts_code')['close'].pct_change()
df['signal'] = df.groupby('ts_code')['close'].transform(lambda x: x.pct_change(60))
df['rank'] = df.groupby('date')['signal'].rank(pct=True)
df['selected'] = df['rank'] >= 0.8  # top 20%

# CRITICAL: use next_ret, NOT ret
df['next_ret'] = df.groupby('ts_code')['ret'].shift(-1)
daily_ret = df[df['selected']].groupby('date')['next_ret'].mean()
```

### Step 2: The Most Critical Bug — `ret` vs `next_ret`

**THE #1 BACKTEST BUG:** Using same-day return (`ret`) instead of next-day return (`next_ret`) for portfolio evaluation.

**Why this happens:**
1. Strategy computes signals using data up to day T's close
2. Portfolio is formed at T's close (or T+1's open)
3. The return earned is from T to T+1 → `next_ret` (or `ret.shift(-1)`)
4. Using `ret` on day T (T-1 → T) is WRONG — it uses the return that occurred BEFORE the portfolio was formed

**Impact:** This single-line bug can flip annualized returns from +31% to -65%. All versions of a strategy will appear to lose catastrophically, even if the signal itself is modestly predictive.

**Fix:**
```python
# WRONG:
daily_ret = portfolio.groupby('date')['ret'].mean()

# CORRECT:
df['next_ret'] = df.groupby('ts_code')['ret'].shift(-1)
daily_ret = portfolio.groupby('date')['next_ret'].mean()
```

**Verification for any new strategy:**
```python
# Signal quality check
selected = df[df['selected']]
all_stocks = df
print(f"Selected next-day return: {selected['next_ret'].mean()*100:.3f}%")
print(f"All stocks next-day return: {all_stocks['next_ret'].mean()*100:.3f}%")
# If selected < all_stocks, signal is reverse-direction
```

### Step 3: Iterative Bug Fixing — The 5-Version Pattern

When a strategy produces terrible results, debug in this order:

1. **Check return date direction** (Step 2 above) — fixes 80% of "strategy loses everything" cases
2. **Check signal direction** — is your factor scored in the right direction? (e.g., pullback should SELECT small dips, not large ones)
3. **Check filter logic** — are your filters too loose? (e.g., "uptrend > 0%" includes sideways stocks)
4. **Check weighting** — are factor weights sensible? Does one factor dominate?
5. **Check lookahead bias** — are you using future data to compute today's signal?

**Debug pattern:** Pick 2-3 specific dates and print what stocks were selected, their factor values, and their NEXT-DAY returns. This reveals whether the signal is actually working.

```python
# Debug: trace one day's selections
target_date = df['date'].unique()[-10]
day = df[df['date'] == target_date]
selected = day[day['rank'] <= 5]
for _, r in selected.iterrows():
    print(f"{r['name']}: mom60={r['mom_60']*100:+.1f}%  "
          f"pull5={r['pull_5']*100:+.1f}%  "
          f"next_ret={r['next_ret']*100:+.2f}%")
```

**Strategy Logic Must Explain Itself** (see below) before writing code. Use `scripts/baseline_runner.py` as the starting template for factor comparison experiments — it handles handler creation, training, backtest, and metric computation in one script.

## Verified Experiment Results (2026-06)

**Model baseline (LightGBM + Alpha158 on CSI300)**: Sharpe 1.339, Annual Return +35.52%, MaxDD -20.02%.

**Factor experiments** — none beat the baseline:

| # | Experiment | Sharpe | vs Baseline | Key Finding |
|---|-----------|--------|-------------|-------------|
| 1 | Alpha158 Baseline | **1.339** | — | Starting point |
| 2 | +B2 additive (12 factors) | 1.266 | -5.8% | Redundant — Alpha158 already covers OHLCV patterns |
| 3 | +B2 interaction (8 factors) | 1.301 | -2.8% | Interactions also subsumed by Alpha158 |
| 4 | CSI500 instead of CSI300 | 0.934 | — | Large caps work better for momentum factors |
| 5 | +Fundamentals (688 stocks) | IC≈0 | — | Daily frequency mismatch — fundamentals need quarterly+ |
| 6 | +Market momentum | IC 0.007 | — | Severe overfitting — market beta has zero persistence |

**Model comparison** (default parameters, same Alpha158 features):

| # | Model | Sharpe | Return | MaxDD | Notes |
|---|-------|--------|--------|-------|-------|
| 7 | LightGBM (default) | 0.914 | +22.80% | -23.37% | Default params much worse than tuned (1.339) |
| 8 | XGBoost | 1.181 | +30.22% | -23.60% | Best Sharpe in default comparison |
| 9 | CatBoost | 1.176 | +30.97% | -22.65% | Best drawdown and return in default comparison |

**完整实验记录**：`references/experiment-results.md` — 12 次实验的完整数据（因子实验6次、模型对比6次、2020-2025回测），含每项实验的 Sharpe/Return/MaxDD 和核心结论。

**市场特征（恐贪指数/活跃市值）**：`references/market-timing-features.md` — 从OHLCV构建Fear-Greed指数的具体方法、如何作为模型特征使用（不是择时）、2024-2025年验证结果。市场特征占模型权重的43%，但对择时信号（阈值规则）反而贡献负alpha。

**因子构建教训**：`references/factor-lessons-learned.md` — 为什么 6 类因子全部失败（冗余/频率不匹配/过拟合），什么时候因子才可能有用，以及 4 个特征计算陷阱（DataFrame索引对齐、sort_values遗忘reset_index、Qlib/Tushare代码格式转换、prepare()参数类型）。

**Key insight**: Alpha158's 158 factors already exhaust daily OHLCV signal. Custom factors from the same data source add noise. The real lever is model architecture and hyperparameter tuning — the gap between tuned LightGBM (1.339) and default (0.914) is 46%. Market-level features (fear-greed, active cap) improve selection by informing stock preference switching, but simple threshold rules for position sizing destroy alpha.

### Verified P0 Foundation Experiments (2026-07)

**Methodology validation** — 3 experiments testing whether LightGBM, Purged Walk-Forward, and main-board-only filtering improve the QA191 baseline (XGBoost WF Sharpe 4.88 on all-A 2000 pool):

| Experiment | Pool | Model | Purge | WF Sharpe | Δ |
|-----------|------|-------|-------|----------|---|
| v3 baseline | all-A 2000 | XGBoost | none | 4.88 | — |
| P0-A2 | all-A 2000 | LightGBM | none | 5.00 | +0.12 |
| P0 combined | main-board 1115 | LightGBM | 5d | 4.89 | +0.01 |

**Key finding**: All three P0 improvements combined moved Sharpe by only +0.01. The framework has no structural flaw (purge costs only -0.11 Sharpe). The real bottleneck is in P1 (main-wave labeling + lambdarank loss), not in model choice or data hygiene. 95%+ of returns come from the Post-924 extreme bull run; pre-924 annualized return is only 28.6%.

See `references/p0-foundation-experiments.md` for full results.

### Verified P1 Core Improvements (2026-07-02)

Three experiments tested alternative training objectives on the QA191 factor pool (25 OHLCV, all-A 2000, XGBoost MSE baseline WF Sharpe 4.88):

| Experiment | Approach | WF Sharpe | vs Baseline |
|-----------|---------|----------|-------------|
| Lambdarank + quintile | LightGBM Ranker, 5-quantile labels | 3.77 | -22.7% ❌ |
| Main-wave binary | LGBM Classifier, 5d>3% threshold | 3.41 | -30.1% ❌ |
| **+Fundamentals** | **XGBoost MSE, 20 fundamental factors** | **5.20** | **+6.6% ✅** |

**Key finding**: Any form of label discretization (quintile or binary) degrades cross-sectional stock selection because it discards return magnitude information. MSE regression on continuous forward returns is the optimal training objective for this task. The only P1 improvement that worked was adding new information sources (fundamentals), which boosted Pre-924 Sharpe from 1.33 to 2.03 and contributed 44.4% feature importance.

See `references/lambdarank-pitfall.md` and `references/fundamental-factor-all2000.md`.

### Verified 2020-2025 Results (126 features, 300 CSI300 stocks)

| Model | Sharpe | Return | MaxDD | Notes |
|-------|--------|--------|-------|-------|
| LightGBM | 1.686 | +46.93% | -18.44% | Tuned (leaves=128, depth=8) |
| XGBoost | 1.422 | +42.24% | -17.73% | Default params — tuning opportunity |
| **CatBoost** | **1.837** | **+55.15%** | **-16.17%** | 🏆 Best (depth=6, lr=0.03) |

**Key insight from 126-feature comparison**: CatBoost dominates when feature count is high (126) because its Ordered Boosting resists overfitting. LightGBM was stronger with 27 features (1.860) but degrades with more features. XGBoost underperforms both in this regime — its L1/L2 regularization is less effective than CatBoost's permutation-based approach for noisy factor pools.

**⚠️ CatBoost default params are near-optimal**: A 24-combo grid search (depth × l2_reg × lr × random_strength) on 31 features found that tuning **degrades** test performance (Sharpe 1.534 → 1.120, -27%). CatBoost's Ordered Boosting is designed to prevent overfitting — aggressive tuning defeats this. Use defaults (depth=6, l2_leaf_reg=3, random_strength=1, lr=0.03) for production.

**Feature count heuristic**: <30 factors use LightGBM; 30-100 use XGBoost (CatBoost underfits at this scale); >100 use CatBoost. Verified: CatBoost 5-iteration early stop at 151 factors vs XGBoost 300-iteration normal training at 78 factors.

**🏆 FINAL BEST MODEL (119 features, industry + liquidity + market)**: CatBoost default params → Sharpe **2.081**, Return +69.3%, MaxDD -19.1%. Trained 2020-2022, tested 2024-2025 on 300 CSI300 stocks. Key enablers: `daily_basic` for turnover/market cap, `stock_basic` for industry mapping, industry-relative features (mom_5_ind, mom_20_ind), and market features (cap_ratio, ad_ratio, mkt_ret_Nd). Unlike prior experiments, industry and liquidity features DID add value when processed by CatBoost (not LightGBM). CatBoost default params are optimal — grid search degrades performance (confirmed twice).

**Alpha191 五版实验 (Post-0409, 2026-06-22)** — 见 `references/alpha191-experiment.md` 和 `references/fundamental-factor-csi500.md`
- v1: 纯OHLCV(151因子) + CatBoost(RMSE) → Top10 夏普 2.71
- v2: +市场特征 → ❌ 夏普 0.89（市场吞噬96.7%）
- v3: +行业特征 → ❌ 行业0%贡献
- v4: 5日/YetiRank → ❌ 夏普 1.33
- **v5: +基本面31因子 + XGBoost → CSI300 Top10 夏普 4.57, Alpha 124%**
- **CSI500版**: 切换到CSI500 + Top20 → 夏普 10.83, IC 0.061
- **v2 prod (2026-06-29)**: FREQ=2 + W=[5,10,20,40,60,120] + real costs → Post-0409 Calmar 11.44, Sharpe 3.30, DD -12.9%
- Key findings: fundamentals are catalyst (15% imp → 69% Sharpe gain), CSI500 >> CSI300, 2d freq > 1d

**TdxQuant 实战部署**：`references/tdxquant-deployment.md` — 从训练到通达信上线的完整流程，含特征兼容性处理（行业特征简化、市值近似）和关键注意事项。

### Step 4: Strategy Logic Must Explain Itself

- "60-day momentum: stocks trending up continue trending up" (momentum effect)
- "5-day mild pullback: buying dips in uptrend, but NOT buying crashes"

Examples of BAD logic (signals that will systematically lose):
- "Stocks that fell the most recently → buy them" (picks falling knives in bull markets)
- Weighting pullback and momentum equally (they fight each other — momentum wants recent winners, pullback wants recent losers)

### Step 5: Performance Metrics — Comprehensive Multi-Dimensional

**⚠️ NEVER evaluate a strategy by Sharpe alone.** Sharpe is one dimension (return/volatility). A complete evaluation requires at least four dimensions with 20+ metrics. See `references/comprehensive-evaluation.md` for the full framework.

**Minimum required metrics (use all of these):**

| Category | Metric | Threshold | Notes |
|----------|--------|-----------|-------|
| Return | Annual return | > benchmark | Must beat buy-and-hold |
| Risk-adjusted | Sharpe | > 1.0 acceptable, > 1.5 good | Basic risk-adjusted return |
| Risk-adjusted | Sortino | > Sharpe | If Sortino << Sharpe, downside risk is high |
| Risk-adjusted | Calmar | > 3.0 | Return per unit of max drawdown |
| Drawdown | Max drawdown | < 25% acceptable, < 15% good | Worst peak-to-trough |
| Win/Loss | Win rate | > 30% OK for momentum | Low win rate is normal for momentum |
| Win/Loss | Profit Factor | > 1.5 | Gross profit / gross loss |
| Win/Loss | Avg win / Avg loss | > 1.5x | Win size must exceed loss size |
| Tail | 95% VaR, 99% VaR, CVaR | — | Tail thickness is critical |
| Tail | Worst day | < -5% | Single-day disaster check |
| Consistency | Monthly win % | > 65% | How many months are positive |
| Consistency | Worst drawdown duration | — | Days spent underwater |
| Benchmark | Information Ratio | > 1.0 | Stability of alpha vs benchmark |
| Benchmark | Up/Down capture | Up > 80%, Down < 50% | Asymmetric capture is ideal |
| Execution | Annual turnover | — | Friction cost baseline |
| Execution | Cash % (if market-timing) | — | Capital utilization rate |

**Yearly breakdown is essential.** A strategy that wins in bull markets but loses in bear markets needs a market-timing overlay.

**Regime-segmented evaluation is now mandatory.** Run the full metrics matrix on EACH regime, not just the full period. See `references/structural-regime-breaks.md`.

**Implementation template:** `E:\\HERMES DOC\\quant\\FLRT\\comprehensive_eval.py`

### Step 5a: Factor IC Analysis — Before Model Training

**When you have 10+ candidate factors, run cross-sectional Rank IC analysis before feeding them to any model.** This step reveals which factors actually predict forward returns and which are noise.

**Method:**
```python
from scipy.stats import spearmanr
for factor in all_factors:
    ics = []
    for date in factor_panel['date'].unique():
        sub = factor_panel[(factor_panel['date']==date) & factor_panel[factor].notna() & factor_panel['fwd_ret'].notna()]
        if len(sub) < 30: continue
        ic, _ = spearmanr(sub[factor].rank(), sub['fwd_ret'].rank())
        ics.append(ic)
    ic_mean, ic_std = np.array(ics).mean(), np.array(ics).std()
    ic_ir = ic_mean / ic_std  # Information Coefficient IR
    win_rate = (np.array(ics) > 0).mean() * 100
```

**Filtering rules:**
- IC_IR > 0.10 → Keep: reliable predictor
- IC_IR 0.05~0.10 → Borderline
- IC_IR < 0.05 → Drop: adds noise
- IC mean negative → Drop: predicts WRONG direction

**Weight by IC_IR:** Normalize filtered factors' IC_IR to sum=1 for factor weights.

**⚠️ CRITICAL FINDING: Price momentum factors have NEGATIVE IC on CSI300 monthly frequency.**
Vanguard v1-v3 experiments (2026-07) on CSI300 月度调仓:
- `ret_1m` IC_IR = **-0.165**, `ret_3m` IC_IR = **-0.216**, `ret_6m` IC_IR = +0.040
- `vol_chg` IC_IR = -0.099 (成交量放大=坏信号)
- Only effective technical factor: `dd_60d` (回撤反转, IC_IR=+0.164)
- **Fundamental factors dominate:** `debt_to_assets` (+0.435), `ocf_to_debt` (+0.239), `pb_inv` (+0.208)

**Rule:** On fundamental-driven monthly strategies, always IC-test ALL momentum/volume factors. They may be actively harmful, not just irrelevant.

See `references/fundamental-factor-csi300.md` for the full Vanguard v1-v3 evolution case study.

### Step 6: Market Regime Contextualization — MANDATORY

**⚠️ CRITICAL USER PREFERENCE:** When presenting backtest results, always overlay market regime context. Do NOT just say "Sharpe is low, strategy is bad." Instead: pull the annual returns of relevant indices (CSI300, CSI500, CSI1000, ChiNext), identify which years favored large-cap vs small-cap vs growth, and explain the strategy's performance in terms of regime fit. The user explicitly pushed back on bare-number interpretation — they want regime-aware analysis.

**TWO-LEVEL regime analysis is now required:**

1. **Annual style regime** (CSI300 vs CSI500 dominance, growth vs value) — see `references/market-regime-rotation.md`
2. **Structural regime breaks** (fundamental changes in market drivers) — see `references/structural-regime-breaks.md`

**How to do it (annual style):**
1. After computing backtest metrics, pull `index_daily` for CSI300/CSI500/ChiNext for the same period
2. Create a side-by-side table: Year | Strategy Return | CSI300 Return | CSI500 Return | Regime
3. Classify each year: Large-cap dominant / Small-cap dominant / Bear market / Rotation
4. Interpret: which regimes does the strategy excel in? Which does it fail in?
5. If the strategy fails in large-cap years but excels in small-cap years, suggest an adaptive pool-switching approach

**How to do it (structural breaks):**
1. Identify structural break points: policy pivots, external shocks, narrative shifts (2024-09-24, 2025-04-09)
2. Segment backtest into Pre-Break and Post-Break regimes
3. Run identical parameters in each segment — DO NOT average results across regimes
4. Observe internal signal behavior (FG, weight distributions) per regime
5. Optimize parameters on current-regime data, validate on adjacent-regime data
6. NEVER use full-period average parameters for current-market deployment — they're the average of two different markets

**Real example (2026-06):** Style Rotation v3 had full-period Sharpe 2.63 (2021-2026). Segmented analysis revealed Pre-924 Sharpe 2.14 vs Post-0409 Sharpe 4.98. Full-period optimization produced FG_THRESHOLD=40 calibrated for the old regime. Post-0409 re-optimization found FG=45, mom=[5,10], temp=0.5, freq=2d → post-0409 Sharpe 8.49. Even Pre-924 Sharpe improved from 2.14 to 4.61 — the full-period average had produced a compromise that was suboptimal in BOTH regimes.

## Pitfalls Checklist

Before declaring a strategy "works":

- [ ] **回测前必须验证 DB 月度覆盖完整性（数据缺口静默污染一切）** — local_kline.db 曾因 `local_db.py rebuild` 按年拉取触发 Tushare `pro.daily` 单批 6000 行上限（50只×1年=12500行超限），静默只返回最近~120交易日 → **每年 1-6 月数据缺失且无任何报错**（2025-01 仅 613 行 vs 正常 10 万+），505万→846万行才补齐。后果：QA191 WF 的 2024H1/2025H1 验证段空白、回测结论（4.88 vs 修复后 3.58）失真。**修复**：①回测前必跑 `SELECT substr(trade_date,1,4), substr(trade_date,5,2), COUNT(*) FROM daily GROUP BY 1,2`，缺月(<5万行)立即报警；②Tushare 批量拉取按**月**分批（50只×21日≈1050行<6000）；③`local_db.py rebuild` 已按月分批，新增 `local_db_fix_h1.py` 可补拉缺失月份。详见 `references/local-kline-db.md`。
- [ ] **A股日线必须前复权（qfq）——不复权价是系统性污染源** — Tushare `pro.daily()` 和本地 `local_kline.db` 的 `daily` 表都是**不复权价**。除权日价格跳空会被 `pct_change()` 误算成真实涨跌，污染动量因子、fwd_ret 标签、PE/PB 估值和回测收益（10送10除权日假 -50%）。修复：数据层统一前复权 `qfq = 原价 × 当日adj_factor / 最新adj_factor`，公共函数 `quant/qfq_loader.py::load_qfq()`，`data/store.py::get_daily(qfq=True)` 默认开启。验证锚点：茅台 2025-12-19 除权日跳变应从 -1.5% 修正为 +0.2%。**前复权后必须重训模型**（旧模型+新数据口径不一致）。详见 `references/qfq-forward-adjustment.md`。

- [ ] **SQLite 大表 `WHERE ts_code IN (N个)` 慢查询 → 读全表 + pandas 过滤** — 对 900 万行的 `adj_factor` 表做 `WHERE ts_code IN (2000个占位符)` 触发 2000 次索引查找，实测 14 分钟（qfq_loader.py 首版加载 2000 只股票，像卡死）。改「按日期范围读全表 → pandas `df.isin(codes)` 过滤」后 58 秒，快 14 倍。`daily` 表（500万行）同理。判断是否卡死：`ps -p <pid> -o pcpu` 约 10% 说明在慢 I/O 干活而非死锁。详见 `references/qfq-forward-adjustment.md` 的性能陷阱节。

- [ ] **训练脚本日期/期间硬编码 → 数据静默滞后** — 训练脚本里的 `TRAIN_END`、`daily_basic(trade_date=...)`、财报 `periods` 列表常被硬编码，导致训练截止日、估值快照、财务因子静默滞后，且无任何报错。实测：QA191 `periods` 写死到 2025Q1，2025Q2 之后的财务因子（roe/roa 等）全是旧值 ffill，模型财务维度失真；`TRAIN_END` 写死 2026-03-31 落后 5 个月。修复：`TRAIN_END` 动态取 `SELECT MAX(trade_date) FROM daily`；估值快照复用 TRAIN_END；`periods` 定期补到最新财报期（A股中报 8 月底、年报 4 月底前披露完毕；部分披露的按 `ann_date` 对齐不会引入未来函数）。重训脚本里所有日期参数一律动态化或定期更新。

- [ ] Using `next_ret` not `ret` for portfolio returns
- [ ] Signal direction verified (higher score = better future return)
- [ ] **更多信号 ≠ 更好** — 三信号融合实测 Sharpe 0.15，远差于单信号的 Sharpe 2.73。每加一个信号就引入一个噪声源。拥挤度过滤器对宽基ETF动量策略同样反效果——在AI驱动的趋势市场中，"拥挤"=趋势强度确认。
- [ ] **ETF风格轮动：动量周期越短越好** — A股5宽基ETF风格轮动中，动量周期[2,3]夏普5.52 > [5,10] 4.74 > [10,20] 4.20，回撤-10.5%→-20.7%单调恶化。A股风格切换<3天。优化时优先扫描动量周期+FG灵敏度联合网格，而非微调单参数。详见 `references/style-rotation-wf.md` 和 `references/non-ml-wf-and-signal-scan.md`。
- [ ] **固定参数策略也要做WF验证** — 无ML训练的策略（如ETF轮动）不能因"参数少"跳过WF。扩展窗口参数扫描检验全周期过拟合。风格轮动实测：FG=46三窗零漂移，最优动量[2,3]+快速FG(MA10)+FG=43，夏普+25.5%回撤-48%。详见 `references/style-rotation-wf.md`。
- [ ] **策略落地必须同步三处** — 参数变更时：①修改模拟盘脚本 ②创建/更新 VERSION_LOG.md ③追加优化日志+同步Obsidian。风格轮动v5.3落地为基准范例。
- [ ] **新策略上线必须同步 daily_report.py** — 每新增一个模拟盘策略（cron+paper script），必须同时在 `模拟盘/daily_report.py` 中添加该策略的报告段。QA191和风格轮动是权重制（复用 `estimate_mtm`），Vanguard v3 是股数制（需独立 SQL 查询最新价+entry_prices）。忽略此步骤会导致邮件报告中策略"消失"，用户误以为模拟盘未运行。Vanguard v3 自 2026-07-29 运行但直到 2026-08-09 才入报告，近两周缺失。详见 `references/daily-email-report.md`。
- [ ] **新因子验证：先小后大** — 先用小样本（手工精选20-50只）验证因子逻辑（IC方向、分层效果、与动量因子的相关性），确认有效后再扩展到全A。反面案例：供应链因子手工44只IC=0.04分层有效→行业代理500只年化-98%。正面案例：知止策略先108组合参数扫描确认信号→精简到5σ单层。规则：IC>0、分层G5/G1差距显著、|corr(自身,动量)|<0.8（独立性）三项全过才规模化。
- [ ] **Multi-layer signal frameworks need layer-by-layer removal testing** — When adding risk-management layers (macro direction, crowding filter) to an existing strategy, test removing one layer at a time. 知止案例：三层(宏观+拥挤+动量) → 两层(宏观+动量) → 一层(纯拥挤). 宏观层71%时间与动量方向不一致，最终仅保留拥挤度单一附加层。规则：每加一层，验证它独立贡献正alpha。如果一层在>50%时间给出错误方向，它就是噪音。
- [ ] **仓位信号必须验证预测力 — 情绪指标≠择时信号** — 任何用作仓位管理的信号上线前必须做IC + t检验 + 分区间收益验证。FG实测：IC=0.01、p=0.854（无预测力），且收益呈微笑曲线（FG<25胜率53.8%最高）。传统"恐慌空仓"恰好反向。v3反转逻辑（FG<25满仓/25-44半仓/≥44满仓）最终跑赢旧版FG<44二元+6.9%。详见 `references/position-sizing-backtest.md`。

- [ ] **Market features are POISON for cross-sectional stock selection** — 市场特征(cap_ratio/ad_ratio/mkt_ret/fg_index)对所有股票取值相同，模型会学会"市场涨我就涨"这个简单模式而停止学习个股分化。实测：市场特征吞噬96.7%的特征重要性，个股因子只剩3.3%，模型退化为市场择时器而非选股器。市场特征仅适用于ETF轮动或择时模型，不可用于个股截面选股。详见 `references/fundamental-factor-integration.md`。
- [ ] **Parameter plains, not peaks** — 网格搜索找到的最优参数，必须验证周围区域是否为高原。如果Top 20搜索组合全部挤在同一个参数点（如FG=45），可能是过拟合。用等距取点法扫描关键参数（如FG阈值36→55步长=1），确认高性能区是否至少覆盖3+个参数值。详见 `references/parameter-plains.md`。
- [ ] **全A流动性过滤池优于单一指数池** — QA191 v3实测：从CSI500(500只)扩展到全A2000只(价格>3元+流动性Top2000)，Post-0409回测年化从185.9%→4165.9%（含幸存者偏差），夏普3.77→9.12。更多股票=更大alpha池=更强的Top20区分力。构建方法：取最新日所有非ST/非BJ股票，按成交额取Top2000，保存为`all2000_stocks.txt`。注意回测存在幸存者偏差（当前活跃股票避开了历史退市股），实盘前需在模拟盘中验证。
- [ ] Factor weights don't cancel each other out
- [ ] Filters tested at boundaries (too loose → false signals, too tight → no signals)
- [ ] No lookahead bias (future data used in signal computation)
- [ ] No survivorship bias (only currently-listed stocks)
- [ ] Rolling-window test (not just one full-sample backtest) — **See `references/walkforward-validation.md`: QA191 single-split Sharpe 9.12 was inflated to Walk-Forward 4.88 (-4.2 points). Single-split overfit to Post-924 bull market. Walk-forward is mandatory before production deployment.**
- [ ] Yearly performance analyzed (not just cumulative return)
- [ ] **Transaction costs modeled** — Also run a cost sensitivity sweep (see `references/etf-cost-sensitivity.md`). ETF vs stock cost structures are fundamentally different (ETF: no stamp duty, no transfer tax — single-side cost ~万1.5~5.5 vs stock: 卖万7.6+买万2.6, round-trip ~千1.02 at 2023.8.28 rates). The real cost risk for small accounts is the 5元 minimum commission, not the percentage rate. If total portfolio < 25万, the minimum commission dominates.
- [ ] **模块级 global 声明非法（Python）** — 在 `if __name__ == '__main__':` 块里修改模块级变量（如把 `DB_PATH` 切换到 /tmp 副本）时，**不能**写 `global DB_PATH`：模块顶层赋值本身就是全局作用域，写 `global` 会报 `SyntaxError: name 'X' is assigned to before global declaration`（第一次写还会报 "used prior to global declaration"）。直接 `DB_PATH = TMP_DB` 即可，函数内读取的仍是更新后的值。已验证（2026-08 池子对比脚本连续两次因此报错）。
- [ ] **池子对比回测必须先验证数据源覆盖率** — 缓存因子面板（如 `cache/qa191_latest.parquet`）可能只覆盖部分股票和部分时间窗。实测：该 parquet 仅含 2025-01 起数据且缺 124 只 CSI500 成分股（500 只中只有 376 只在缓存里）。做"同引擎换池子"对比时，直接用 `local_kline.db`（全历史全股票）从零算因子，不要依赖可能过期的缓存。验证方法：`len(set(池子) & set(缓存股票))` 求交集数量。
- [ ] **回测结果合理性验证（防 lookahead/异常极值）** — 任何得出极端收益的回测，下结论前先跑三项检查：①单日收益 `rets.abs().max()` 必须 <10%（>10% 说明上游信号有 lookahead 或单位错误）；②逐月收益 `nav.resample('ME').last().pct_change()` 检查是否有单月 >100% 的不可信值；③抽查调仓日的买卖成本量级。全A2000 半年 +323% 的回测通过了这三项检查才敢下结论（单日最大 9.8%）。
- [ ] **池子对比用同一引擎只换 POOL_FILE** — 回答"池子 A vs 池子 B 谁更好"时，必须保持模型、因子集、参数（FREQ/TopN/成本/EMA/bonus）完全一致，只替换股票池文件。实测 QA191：同引擎下 CSI500 半年 +17.9%（夏普1.09）vs 全A2000 +322.9%（夏普6.76），差异来自池子宽度（全A2000 含创业板/科创板，成长风格市弹性更大）。复现脚本 `quant/模拟盘/qa191/qa191_pool_compare_halfyear.py`，结果见 `references/pool-comparison-csi500-vs-all2000.md`。
- [ ] **Pandas int列伪装bool → KeyError** — `df['signal'] = (cond1 & cond2).astype(int)` 产生 int64 列。`df[df['signal']]` 被 pandas 解释为整数行索引而非布尔掩码，报 `KeyError: "None of [Index([0, 0, ...]] are in the [columns]"`。修复：`.astype(bool)` 强制为布尔。所有用于行筛选的信号列必须保持 bool 类型。
- [ ] **数据字段单位验证（每次接入新数据源必做）** — `amount`(daily表)单位是**千元**（茅台日成交50亿→~5,000,000）。`total_mv`(fund_cache)单位是**万元**。`debt_to_assets`是**百分比**（46=46%非0.46）。写过滤器前必须用已知标的（如600519.SH）反推验证单位。一个单位错误可能导致过滤掉99%的数据而没有任何报错。
- [ ] **重复常量定义静默覆盖** — 同一文件两个 `MAX_DEBT_RATIO = 70.0` 和 `MAX_DEBT_RATIO = 0.60`，后者静默覆盖前者，过滤全错但无任何警告。改常量后用 `grep -n` 检查唯一性。
- [ ] **季频数据不要逐股 resample('D').ffill()** — 500只股票×900天逐股日频填充→百万级记录+可能OOM。替代方案：(a)取最新季频快照作为全期质量池 (b)用 `merge_asof` 按需对齐 (c)直接用季频调仓节奏。
- [ ] **Evaluated by more than Sharpe** — User explicitly confirmed that multi-dimensional evaluation is required: Sharpe, Sortino, Calmar, IR, win rate, profit factor, VaR/CVaR, max drawdown duration, up/down capture, monthly consistency, skew, kurtosis, turnover. See `references/comprehensive-evaluation.md` for the full 20+ metric framework. The rule: if ANY metric deteriorates in a strategy upgrade, there's a trade-off that needs explaining.
- [ ] **SQLite `trade_date` 格式** — 本地 `local_kline.db` 中 `trade_date` 存储为 `YYYYMMDD`（纯数字，无横线）。SQL 查询中使用 `YYYY-MM-DD`（带横线）会因字符串比较（`-` ASCII 0x2D < `0` 0x30）静默排除数据。已验证：`'2023-12-31'` 排除了全部 2023 年数据 → test=0 rows → 窗口静默跳过。修复：`str(date).replace('-', '')`。所有 SQL 查询（`load_stock_bulk`/`load_etf_data`/`AShareData.from_sqlite`/`load_and_factorize`）都必须做此转换。详见 `references/local-kline-db.md`。
- [ ] **`etf_daily` 表需单独更新** — `local_db.py update` 只更新 `daily` 表（A股股票）。ETF 模拟盘（风格轮动/ETF轮动）读取的是 `etf_daily` 表。如果不调用 `update_etf()`，ETF 数据会过期，模拟盘每天跳过结算（收益率显示 0%）。`local_db.py` 已在 `cmd_update()` 中集成 `update_etf()`，每次增量更新自动拉取 5 个轮动 ETF。详见 `references/local-kline-db.md`。
- [ ] **Cron FG 竞争条件** — 模拟盘脚本和DB更新cron共享同一数据库文件时，FG计算可能使用过期数据。症状：position.json中所有日期的FG值相同，`is_cash`始终为false。修复：①脚本优先读 `/tmp/` 副本（避免与17:00 DB更新cron竞争）；②`compute_fg()` 返回 `(fg_val, fg_date, stale_warning)` 三元组，检查数据新鲜度；③日志打印FG数据日期。详见 `references/paper-trade-system.md`。
- [ ] **振荡器信号单日剧烈摆动** — 基于日度的涨跌比/量比的阈值信号（如FG恐贪指数）会因单日方向变化摆动30-50分。症状：阈值附近频繁空仓-持仓切换，每次换手100%浪费成本。修复：EMA平滑（α=0.5，半衰期2天），persist平滑值到position.json。实测：6天内避免2次假空仓（¥800成本），真实熊市仅延迟1-2天触发。详见 `references/signal-smoothing-fg.md`。
- [ ] **多策略共享同一市场过滤器的相关性风险** — 当双策略（如风格轮动ETF + 个股QA191）共用同一个FG阈值（如FG=44）时，下行市中两策略必同步空仓，FG贡献约50%的双策略同步率。这破坏了"不相关策略组合"的资产配置逻辑——熊市来时两个策略一起停，回撤无分散效果。修复：给每个策略独立的FG阈值（如ETF用44，个股用40），使空仓节奏错开。详见 `references/dual-strategy-coupling.md`。
- [ ] **多日持仓回测不用 next_ret** — `next_ret` 仅反映 T→T+1 单日收益。FREQ=2（2日频）的回测中持仓持有2天，必须用 entry/exit 日期查价格算持仓期收益。修正：构建 `price_lookup = df.set_index(['ts_code','trade_date'])['close'].to_dict()` → `entry_p/lookup((code,from_date))` → `exit_p/lookup((code,to_date))` → `ret = exit_p/entry_p - 1`。详见 `references/alpha191-experiment.md`。
- [ ] **Pandas groupby().apply() avoided for ranking** — In pandas ≥ 3.0, `df.groupby('date', group_keys=False).apply(func)` can silently drop the grouping column, causing `KeyError: 'date'` on subsequent groupby calls. Use `groupby().rank()` as transform instead:
- [ ] **`pd.DataFrame(f, index=df['trade_date'])` checked for index alignment** — When building a DataFrame from a dict of Series that have a default RangeIndex (e.g., from rolling/shift operations on sorted+reset data), passing a DatetimeIndex as `index=` causes pandas to align by label. Since RangeIndex labels (0,1,2...) don't match DatetimeIndex labels → ALL NaN. Fix: build DataFrame first, then assign index. See `references/qlib-pitfalls.md` for the full pattern.
- [ ] **XGBoost `feature_names` mismatch：列顺序与列缺失同样致命** — XGBoost 的 `inplace_predict` 会严格校验 `feature_names` 的**顺序**和**内容**。即使所有因子列都存在，但 DataFrame 中列的排列顺序与模型训练时不同，仍会抛出 `ValueError: feature_names mismatch`。症状：错误信息中两组列名完全相同，但模型期望 `['vol_5d', 'amp_5d', 'roe', 'pe', ...]` 而因子面板产出 `['vol_5d', 'amp_5d', 'pe', 'roe', ...]`。修复：`factor_cols = [c for c in trainer.factor_cols if c in latest.columns]` — 以 `trainer.factor_cols` 为权威顺序取列，而非以面板的列顺序过滤。同理，`pd.concat` 后的全局面板列顺序由第一个子面板决定，不同 stock 的 `qa191_factors` 输出顺序一致但因 `pd.concat` 可能打乱，必须在预测前显式对齐。详见 `references/daily-pipeline-feature-mismatch.md`。
- [ ] **目标列已从因子列中排除** — 当在 compute_stock_factors 循环中新增目标列（如 `ret_5d`）时，必须从 factor_cols 中显式排除。仅排除 `next_ret` 不够——每加一个新目标列就需要检查过滤列表。否则目标列会变成特征，造成致命的未来数据泄露（表现为年化 24,954%、ICIR 2.82 等不可能数字）。
- [ ] **市场特征未直接输入截面选股模型** — 当 mkt_ret_Nd、cap_ratio、fg_index 等市场特征作为模型特征输入时，它们会占据 96%+ 的特征重要性，因为所有股票同一天获得相同的市场特征值。模型退化为市场择时器，失去个股区分力。已验证：加市场特征后 Top10 夏普从 2.58 暴跌到 0.89。正确用法：市场特征只用于头寸管理/过滤，不参与排序。详见 `references/market-feature-pitfall.md`。
- [ ] **CatBoostRanker 的 Pool/group_id API** — YetiRank 只能用 CatBoostRanker（不是 CatBoostRegressor），必须用 Pool 对象传 group_id，group_id 数据必须预先按组排序，`get_feature_importance()` 需要传 `data=train_pool` 参数。详见 `references/catboost-ranking.md`。
- [ ] **Pandas int列伪装bool导致索引错误** — `df['signal'] = (cond1 & cond2).astype(int)` 产生 int64 列，`df[df['signal']]` 被解释为整数行索引，报 `KeyError: "None of [Index([0, 0, ...]] are in the [columns]"`。修复：`.astype(bool)` 将信号列强制为布尔类型。
- [ ] **local_kline.db 数据单位陷阱** — `amount` 字段单位是**千元**（茅台日成交50亿→存5,000,000千元）。`total_mv` 在 fund_cache 中单位是**万元**。`debt_to_assets` 是**百分比值**（46=46%，非0.46）。过滤阈值必须匹配实际单位。
- [ ] **重复常量定义静默覆盖** — 同一文件写 `MAX_DEBT_RATIO = 70.0` 和 `MAX_DEBT_RATIO = 0.60`，后者静默覆盖前者，过滤全错。修改常量后用 `grep` 检查唯一性。
- [ ] **季频基本面用 merge_asof 而非逐股 resample** — 500只股票 × 900天逐股 `resample('D').ffill()` 产生百万级记录且可能内存爆炸。用 `merge_asof` 或直接取最新快照即可。
- [ ] **`sort_values` always followed by `reset_index(drop=True)` before `shift()`/`rolling()`** — Tushare returns data in descending date order. `sort_values('trade_date')` sorts rows but preserves the original (unsorted) index. `shift()` uses index labels, not positions, so shifted values will map to wrong dates or disappear entirely. Must reset the index to a clean RangeIndex after sorting.
- [ ] **`pro.fund_daily()` 不支持多代码批量** — 传入逗号分隔的多个 ts_code 返回空 DataFrame。必须逐只调用。对比 `pro.daily()` 支持批量。ETF 数据量大时优先用 `trade_date=` 单日快照（一次拉全市场当日数据）。
- [ ] **`pro.fund_basic()` 的 ts_code 过滤参数无效** — 传参后仍返回空。正确做法：不加 ts_code 参数全量拉取（约 2800 条），然后用 pandas 本地筛选。
- [ ] **IC ≈ 0 does not mean the strategy is worthless** — A model can have near-zero daily IC (ICIR < 0.1) but still deliver strong alpha through stratification. The top/bottom quantile separation matters more than the mean correlation. Verified: Alpha191 CatBoost had IC=0.0016 (ICIR=0.01, IC>0 ratio=46.9%) yet produced Sharpe 1.32, Top10 Sharpe 2.58, IR 2.17. If daily IC is near zero but TOP_N concentration produces significant excess return, the model is capturing fat-tail events, not mean regression. Don't throw away a strategy just because the IC table looks bad — check the layered backtest first.
- [ ] **版本管理和目录结构** — 策略迭代需用子目录隔离版本（如 `qa191-csi500/`、`qa191-2000/`、`qa191-0702/`），维护 `VERSION_LOG.md` 记录每次升级的池子/模型/参数/切换日期。避免变量名误导（如 `CSI500_FILE` 实际指向全A2000池）。详见 `references/version-management.md`。
- [ ] **lambdarank + 离散标签 < MSE 回归（截面选股场景）** — LightGBM Ranker + 五分位离散化在日频400-500只股票截面上夏普退步22.7%（3.77 vs 4.88）。原因：①五分位丢失尾部信息（涨20%和涨0.1%同标"第5档"）；②lambdarank需要>1000文档/query的场景才有效；③MSE回归保留了连续信号的全部区分力。结论：截面选股用MSE回归，排序损失仅在超大universe(>2000只)或有明确binary label的场景考虑。详见 `references/lambdarank-pitfall.md`。
- [ ] **CatBoost early-stopping at <10 iterations = severe factor redundancy** — When CatBoost stops at 5 iterations (out of 500 planned), the factor pool is almost entirely redundant. 151 OHLCV-derived factors on CSI300 caused this; the model found all meaningful signal in the first 5 trees. Compare: the 119-feature version (with industry + market features) trained normally. Solution: remove redundant factors or add non-price features.
- [ ] **OHLCV因子冗余降维** — 日频OHLCV因子池中约60%是冗余的（|r|>0.85）。实测：QA191从80因子降到43因子，Post-0409 Calmar从11.44→17.88（+56%），最大回撤从-12.9%→-9.9%。方法：计算因子相关性→对高相关对保留importance更高的→重训验证。基本面因子不参与相关性剔除。详见 `references/factor-reduction.md`。
- [ ] **IC半衰期 ≠ 排名稳定性** — IC（全市场平均相关性）能撑到10天，但Top20排名在3天后就散了。IC是平均值，排名是极端值，极端值的衰减总是更快。IC半衰期用于指导调仓频率是必要的但不充分——必须回测验证排名稳定性。QA191实测：IC半衰期10.4天→理论最优FREQ=5.2天，但FREQ=5实际灾难。详见 `references/ic-halflife.md`。
- [ ] **换手率软控制（EMA平滑+持仓偏好）优于硬降频** — 传统降换手方法全部失败：FREQ=3（年化-45pp）、FREQ=5（年化-132pp）、TopN=25（换手反增）、3日收益目标（全面恶化）。有效的做法是预测EMA平滑（alpha=0.7）叠加持仓偏好惩罚（bonus=0.15×std）。实测：换手79%→66%（-13pp），同时年化176.4%→185.9%（+9pp），夏普3.52→3.77，Calmar 17.88→24.64。这两个是\"软控制\"——不强制限换手，而是让系统自然倾向于保留好持仓。详见 `references/turnover-control.md`。\n- [ ] **换手率有物理下限，取决于因子结构** — QA191经过10+种方法尝试（EMA/偏好/FREQ/TopN/目标周期/正则化/信念阈值/成本感知/集成），换手率最低收敛到66%。这不是参数问题，是策略基因——日频OHLCV因子的排名变动天然产生这个级别的换手。超出下限的降换手必然以alpha损失为代价（成本感知v2: 换手63%但年化-16pp）。接受下限，通过组合低换手策略来稀释整体换手，而非强行压单一策略。详见 `references/turnover-control.md`。\n- [ ] **成本感知训练（cost-aware training）需差异化成本，均匀惩罚无效** — v1（所有非持仓股票扣相同成本）：95%样本同罚=全体平移=排名不变，换手75%→75%。v2（流动性加权成本）：流动性越差成本越高，换手63%但年化186%→170%。核心问题：成本感知改变了模型学到的方向（偏好流动性→偏好大盘→丢失小盘alpha）。XGBoost无法内化交易成本权衡——它学的是\"什么涨\"而非\"什么值得交易\"。详见 `references/cost-aware-training.md`。\n- [ ] **信念阈值（conviction threshold）对高IC模型无效** — 当模型IC>0.04时，Top20预测值自然有足够区分度，阈值从0.3到1.0从不触发。信念阈值适用于弱信号模型（IC~0.01），对我们已经优化过的模型无增量。\n- [ ] **多模型集成（median ensemble）不减换手** — 3个XGBoost中位数集成：换手67%（vs单模型66%），Post-0409年化179.5%（vs单模型185.9%）。中位数降低预测方差≈降低信号强度，alpha损失大于噪音减少收益。\n- [ ] **Tushare stk_mins 双层限流** — 分钟K线接口限制：1次/分钟 + 1次/小时。单次最多拉 2 周数据。MCP 工具和直接 API 共享配额。批量拉取方案：按月循环，月间 sleep 65 秒。完整历史回测需 cron 分批执行。详见 `references/vpin-analysis.md`。 — 研究论文声称moneyflow IC=0.04-0.06，实测CSI500上IC≈0（5因子均为不显著）。margin_detail的fin_buy_chg IC=0.065但T=1.38仅30天样本。**任何新数据源接入前必须：①拉1-3个月样本数据 ②计算Rank IC及T值 ③至少3个因子IC显著（|T|>2）才值得全量拉取。** 不要因为论文/社区说某个数据源有效就直接全量接入。详见 `references/new-data-evaluation.md`。
- [ ] **⚠️ Market features DESTROY cross-sectional stock selection** — Adding the same market-level features (cap_ratio, fg_index, mkt_ret_Nd) to every stock in a cross-sectional model causes the model to learn market timing instead of stock differentiation. Verified: v2 experiment — market features consumed 96.7% of CatBoost importance, Top10 Sharpe dropped from 2.58 to 0.89. The model sees "mkt_ret_20d=+1%" and ranks all stocks the same. Fix: NEVER add market features to cross-sectional stock ranking models. If market timing is desired, use a separate two-stage approach (market timer → position sizing), not mixed features.
- [ ] **Industry-relative features are noise at daily frequency** — Industry momentum/rotation is a weekly/monthly phenomenon. Adding industry-relative features (stock factor - industry mean) to a daily-frequency model produces 0% feature importance. Verified: v3 experiment — 12 industry features all had 0.0 importance.
- [ ] **Fundamental data time alignment uses ann_date not end_date** — 季频财务数据通过 `ann_date`（公告日期）而非 `end_date`（报告期截止日）前向填充到日频。例如 2024 年报截止日 2024-12-31，公告日可能 2025-03-15，在 3/15 之前不应该使用 2024 年报数据而应该用 Q3 数据。使用 `fina_indicator` 的 `ann_date` 字段匹配。
- [ ] **XGBoost > CatBoost when factors < 100 and noisy** — 78 因子 OHLCV+基本面规模下，CatBoost 训练 5 轮即早停（欠拟合），XGBoost 训练 300 轮正常完成。CatBoost 的 Ordered Boosting 在噪音因子多时表现极端欠拟合。规则：<30 因子用 LightGBM，30-100 用 XGBoost，>100 用 CatBoost。
- [ ] **变量名覆盖 (Variable Shadowing)** — 因子计算函数中常用单字母变量表示价格序列（c=close, h=high, l=low, o=open, v=vol）。后续循环中若使用相同单字母变量（如 `for s, l in [(5,20),...]`），会覆盖价格序列导致后续因子（KDJ等）报错 `AttributeError: 'int' object has no attribute 'rolling'`。修复：循环变量使用双字母（`sw, lw`）。
- [ ] **Walk-Forward窗口日期必须用实际交易日而非硬编码日历日** — WF窗口边界如 `2024-01-01` 是元旦假期，`all_dates` 中没有该条目 → `test_dates` 为空 → 窗口静默跳过。2026-07-03 实测：6个窗口中有2个因元旦假期被跳过(W2/W4)。修复：从DB获取实际交易日列表 → `_nearest_trade_date(target, direction)` 校准所有窗口边界（train_end向前找≤，test_start向后找≥）。详见 `references/wf-date-calibration.md`。
- [ ] **股票池文件会过期 — 必须做生存者验证** — `main_board_stocks.txt` 按代码排序取前500只，实测465/500只在2025年已无数据（退市）。`all2000_stocks.txt` 同样问题 — 前500只中仅35只有2025H1数据。症状：回测某窗口只有7个交易日 → 被跳过。修复：用 `GROUP BY ts_code HAVING COUNT trade_date >= N` 建生存者池，或按总交易日排序取Top500。2026-07-03 已生成 `survivor_pool.txt`（269~601天/只，覆盖完整2023-2026）。生产池重建用 `AVG(close * vol * 100)` 排序（⚠️ `amount` 字段单位不一致，比值约1006倍，不可直接用于排序）。详见 `references/pool-survivorship.md`。
- [ ] **新因子验证：重要性为0的因子应直接剔除** — 8个新资金流因子中，5个重要性排名在64-71（vol_surge/vol_signal/vol_up_5d/vol_down_5d/divergence_top/divergence_bottom），其中 divergence_bottom 重要性=0 完全无用。这些噪声因子不提供增量信号但增加模型维度、延长训练时间、可能引入过拟合。规则：新因子接入后检查特征重要性，重要性<1%且排名末尾的直接移除，保留 Top 3（amt_trend/amihud_20d/liquidity_change）。
- [ ] **生产管线新增因子需三处代码修改** — ①因子计算函数中添加新因子 ②OHLCV列识别模式 `c.startswith(...)` 需扩展以捕获新因子名称 ③`factor_reduce.json` 降维会过滤掉未在白名单的新因子，需在降维后手动加回。详见 `references/factor-production-integration.md`。
- [ ] **变量名与实际数据源不一致**
- [ ] **Pandas 频率字符串 'M' → 'ME' (pandas ≥ 3.0)** — `pd.date_range(..., freq='M')` 在 pandas 3.0+ 报错 `ValueError: 'M' is no longer supported`。用 `freq='ME'`（Month End）替代。同理 'MS' 替代 'M'（Month Start）。已踩坑：vanguard_robustness.py 中 `freq='M'` 导致回测脚本崩溃，修复后正常。

**VPIN 信息风险分析**: `references/vpin-analysis.md` — VPIN 概念验证完整记录，含 Tushare stk_mins 限流应对（1次/分钟+1次/小时双层限流）、VPIN 算法、2024年1月暴跌预警效果、对 FG/QA191/风格轮动的潜在应用方向。

**风格轮动信号优化**: `references/style-rotation-signal-optimization.md` — 动量周期 × FG 灵敏度联合扫描方法论，含 504 次向量化回测的核心发现（[2,3] 最优、快速 FG(MA10) 优于标准 FG(MA20)、回撤减半）和落地注意事项（三处代码同步修改）。

**组合优化**: 见 `references/dl-models-and-portfolio.md`

**DL 模型**: 见 `references/dl-models-and-portfolio.md` — `CSI500_FILE = '/path/to/all2000_stocks.txt'` 这类命名会在几周后误导自己（明明用全A2000池，变量名却说CSI500）。实测：用户两天后坚持"我用的是CSI500不是全A"，因为变量名就是那样写的。修复：变量名必须反映实际内容（`POOL_FILE` 或 `ALL2000_FILE`），并加注释说明。 — `CSI500_FILE = '/path/to/all2000_stocks.txt'` 这类命名会在几周后误导自己（明明用全A2000池，变量名却说CSI500）。实测：用户两天后坚持"我用的是CSI500不是全A"，因为变量名就是那样写的。修复：变量名必须反映实际内容（`POOL_FILE` 或 `ALL2000_FILE`），并加注释说明。
- [ ] **WF 引擎: sorted(dates) 返回 Python list 非 DatetimeIndex** — `dates = sorted(df['trade_date'].unique())` 返回 list，`dates[dates <= end]` 会报 TypeError。修复：`pd.DatetimeIndex(dates)` 再做布尔索引。
- [ ] **回测也要 open 执行，不能 close→close** — 回测用"信号日收盘价成交"(close→close) 假设收盘即能成交，实盘做不到，会系统性高估收益。实测量化：QA191(2日频) close→close WF 夏普 3.58 → open执行 1.59，**虚高 2.0 点**；CSI500W(周度) 1.53 → 1.61 几乎不变。规律：**调仓越频繁 look-ahead 虚高越严重（牛市窗口最甚，追涨票次日高开），周度低频天然免疫**。正确做法：pending 两阶段——信号日 close 算信号 → 次日 open 执行（买入/卖出都用 open 价），且加"信号日必须严格早于执行日"的边界保护（防止补跑时同日 open 执行 = 时光倒流）。回测与模拟盘统一用此口径。
- [ ] **模拟盘执行: 信号日≠执行日（pending_orders 两阶段模式）** — open→open 仍可能含同日偏差：信号用 D 日 close + 同脚本中执行 D 日 open = 时光倒流。正确做法：脚本通过 `pending_orders.json` 桥接两天，Phase 1 执行昨日信号于今日 open → Phase 2 计算今日信号存 pending。执行后删除 pending 防重放。详见 `references/paper-trade-execution-model.md`。
- [ ] **因子代码使用生产级官方实现** — 手写因子公式存在计算错误风险。WorldQuant 101 应从 GitHub 克隆 laox1ao/Alpha101-WorldQuant（626行完整实现），Qlib Alpha158 应从 microsoft/qlib 提取并翻译表达式。国泰君安 191 无公开标准实现，自研版本需覆盖主要技术指标类别。零依赖手写方案仅作为网络不可用时的 fallback。
- [ ] **股票池历史断层: 当前流动性池含 2024+ 新股** — all2000 是"当前"成交量 Top2000，回测时 2023-2024 窗口无数据（这些股票当时未上市）。修复：过滤 `first_trade_date <= '2023-03-01'` 只保留老股。
- [ ] **融合脚本模块级代码被 import 触发** — `from fusion import func` 会运行整个 benchmark。修复：所有可复用模块的 benchmark 代码包裹 `if __name__ == '__main__':`
- [ ] **零依赖手写因子** — PEP 668 阻止系统 pip + GitHub 不可达时，用 uv venv + numpy/pandas 手写全部因子公式。仅作 fallback，优先用官方 repo 克隆。
- [ ] **子 Agent 模型配置** — `delegate_task` 默认用 Kimi 可能在 VPN 下受限。设置 `hermes config set delegation.provider deepseek` + `hermes config set delegation.model deepseek-v4-pro` 切换到 DeepSeek。
- [ ] **模拟盘"收益几天不变"诊断协议** — 用户报告收益冻结时，按顺序检查：①position.json 的 entry_prices 是否缺失（现金转出时常见 bug）②trade_log 最后结算日③FREQ×交易日历→预期下次结算日（FREQ=2+周末可造成 5+天无结算）④cron 执行状态⑤DB 数据新鲜度。根因通常是 entry_prices 丢失或 FREQ 间隔设计行为，非数据问题。日报应增加盯市估算（entry_prices×当日收盘价）避免用户困惑。详见 `references/paper-trade-troubleshooting.md`。
- [ ] **模拟盘 entry_prices 丢失 = DB 竞争条件** — QA191 cron(17:05) 依赖 DB更新 cron(17:00)。DB 未就绪时 `today_open` 为空→`entry_prices` 空写入→收益冻结。修复：①脚本开头加 DB 就绪等待（`COUNT > 100`，最多 60s）②手动回填脚本见 `references/paper-trade-troubleshooting.md`。
- [ ] **FG 穿越阈值时必须 bypass FREQ** — FREQ=2 在正常持仓期生效，但空仓↔持仓切换时必须强制执行。否则"周五 FG 穿到持仓区→周末→周一 FREQ=1 跳过→周二才结算"，7 天无更新。修复：FG 先于 FREQ 检查计算，`state_switched` 时跳过 FREQ。详见 `references/paper-trade-execution-model.md`。
- [ ] **标注过期是技术债信号** — 变量名/注释如果写了已经过期的信息（如 `CSI500_FILE` 指向 `all2000_stocks.txt`），说明上次改动时只改了核心逻辑没扫周边。每次变更后用 grep 扫描关键词，顺手修正。
- [ ] **A股纯价值策略是价值陷阱** — PE/PB/PS/股息率等传统价值因子在A股长期失效（2020-2026累计-53%）。便宜的股票持续便宜，贵的持续贵。注册制下壳价值崩溃，低估值不再等于安全边际。价值策略仅在做多动量/成长的市场环境中可以作为辅助对冲层，不可作为独立策略。如要使用，必须叠加质量过滤(ROE>10%、经营现金流为正)和动量确认(价格在MA200之上)。已建回测脚本：`quant/FLRT/value_quality_backtest.py`。
- [ ] **基本面因子定位: 正常市场稳定器** — 基本面因子在CSI500版贡献15%重要性(+69%夏普)，全A2000版贡献44.4%(+6.6%夏普)。核心价值在Pre-924：夏普1.33→2.03(+52.6%)。不提高天花板(Post-0409不变)，但大幅提高地板。基本面因子分散在多个因子中，整体"投票"效应>单个信号。详见 `references/fundamental-factor-all2000.md`。
- [ ] **rolling().apply() → NaN → .astype(int)** — 连涨连跌类因子用 `ret.rolling(d).apply().astype(int)` 时，前 d-1 个滚动窗口返回 NaN，`astype(int)` 无法转换 NaN → `IntCastingNaNError`。修复：先 `.fillna(0)` 或保留 float 类型。
- [ ] **逐年收益数值溢出** — `(1+ret).groupby(year).prod()-1` 在日收益序列含极端值时（如回测逻辑错误导致单日 >100%），累积积指数溢出为天文数字（逐年收益显示 `1.3e+75%`）。根因：策略日收益出现不可能值（检验：`strategy_ret.abs().max()` 是否 >1.0），问题在上游信号计算而非统计公式。修复：先用 `strategy_ret.describe()` 检查是否有异常极值，回溯数据流定位根因，确认修复后用 `np.clip(ret, -0.5, 0.5)` 做安全截断兜底。
```python
# WRONG (pandas 3.0 may lose 'date' column):
df = df.groupby('date', group_keys=False).apply(lambda d: d.assign(rank=d['mom'].rank()))

# CORRECT (works in all pandas versions):
df['rank'] = df.groupby('date')['mom'].rank(pct=True, ascending=True)
```

## Data Sources

**PRIMARY (no token, longest history): Eastmoney K-line API**
```python
# secid: 1.{code} for SH (60/68), 0.{code} for SZ
# klt=101: daily, fqt=1: 前复权, lmt up to 2000
url = (
    'https://push2his.eastmoney.com/api/qt/stock/kline/get?'
    f'secid=1.600000&fields1=f1,f2,f3,f4,f5,f6'
    '&fields2=f51,f52,f53,f54,f55,f56,f57,f58,f59,f60,f61'
    f'&klt=101&fqt=1&end=20500101&lmt=2000'
)
# Returns JSON: data.klines = ["2020-01-02,open,close,high,low,vol,amount,...", ...]
# Fields: date, open, close, high, low, volume(手), amount(元), amplitude%, chg%, chg_amt, turnover%
# 2000 bars ≈ 8 years of history — sufficient for 60/200-day lookbacks
```

**FALLBACK (no token, shorter history): Tencent Finance K-line API**
```python
url = f"https://web.ifzq.gtimg.cn/appstock/app/fqkline/get?param=sh600000,day,,,800,qfq"
# ⚠️ LIMIT: only ~800 bars (~3 years). Insufficient for strategies needing 60+ day lookbacks
# with training sets going back to 2020. Prefer Eastmoney API for backtesting.
```

**TUSHARE (token required):** `pro.daily()` for full history with `ts_code` format.

See `references/backtest-data-sources.md` for detailed API specifications.

**回测脚本模板**：`scripts/backtest_template.py` — 可直接替换策略逻辑使用。包含数据加载（腾讯/Tushare双源）、信号计算框架、回测引擎、指标输出。

**Alpha191因子+CatBoost模板**：`scripts/alpha191_catboost_template.py` — pandas直算因子+CatBoost训练+多TopN对比+20指标评估。可直接修改config运行。

**基线对比脚本**：`scripts/baseline_runner.py` — 标准的 Alpha158 基线对比流程。

**Qlib 专属坑**：`references/qlib-pitfalls.md` — 17 个实际踩过的坑（import路径、API变更、Alpha158因子格式、MLflow噪声、冗余因子退化、Qlib/Tushare代码格式转换、prepare()参数、数据下载提速、基本面日频不匹配、Tushare批量拉取、行业动量过拟合等），每个都有修复代码。遇到 Qlib 报错先查这个文件。

**市场特征构建**：`references/market-timing-features.md` — 从OHLCV数据计算恐贪指数和活跃市值比的具体代码，以及为什么不用于择时而用于特征增强。

**常见 Bug 速查**：`references/common-backtest-bugs.md` — 5 个真实 bug 案例（ret vs next_ret、信号方向、过滤阈值、过拟合、数据源），附带调试流程。

**策略优化框架**：`references/strategy-improvements.md` — 六大改进方向（行业/市值中性化、参数优化、择时、手续费、样本外验证）及真实回测影响数据。

**回测降解案例**：`references/trendrider-degradation.md` — TrendRider 训练 Sharpe 2.08 → 样本外 0.44 的完整分析。

**基本面因子集成**：`references/fundamental-factor-integration.md` — Tushare数据源、时间对齐（ann_date）、核心发现（15%催化剂/CSI500>>CSI300/换手率+市值对数最强）、常见坑（NaN/comp_type/估值快照）。

**因子降维**：`references/factor-reduction.md` — OHLCV因子相关性分析+冗余剔除工作流。QA191实测：80→43因子，Calmar +56%，回撤 -3pp。

**零依赖因子库**：`references/factor-library-zero-dep.md` — 无网络环境下用 numpy/pandas 手写 Alpha158/WorldQuant101/国泰君安191 三套因子体系。含 16 个原子算子、函数式设计、逐股计算方法、WF 回测对比结果。**实测: QA191-46 在完整 WF 中 IC=0.19 最优，WQ101 在小池中 IC=0.05 但大池优势未释放。**

**因子体系回测对比**：`references/factor-benchmark-results.md` — 四套因子体系 (QA191/WQ101/Alpha158/GTJA191) 的 WF 回测结果，含 IC/夏普/年化对比和后续方向建议。

**技术底座架构**：`references/tech-base-architecture.md` — 统一量化基础设施 (data/ → factorlib/registry → backtest/WF → model/trainer)。零外部依赖, 逐层独立, 因子注册表+IC追踪。

**换手率控制**：`references/turnover-control.md` — EMA预测平滑+持仓偏好惩罚。QA191实测：换手79%→66%，年化+9pp，夏普3.52→3.77，Calmar 17.88→24.64。含完整参数扫描表、换手率物理下限分析（10+方法收敛到66%）。

**IC半衰期分析**：`references/ic-halflife.md` — Rank IC衰减曲线测量方法。QA191实测半衰期10.4天，但Top20排名在3天后已发散——IC≠排名稳定性。

**Walk-Forward 验证**：`references/walkforward-validation.md` — 滚动窗口严格样本外验证方法。QA191实测：单次切分夏普9.12被高估4.2点到4.88。真正问题不是幸存者偏差而是过拟合到Post-924极端行情。生产部署前必做。

**策略组合候选**：`references/strategy-portfolio-options.md` — 6个低换手率候选策略（可转债双低、红利低波、月频价值+质量、短期均值回归、指数调仓套利、业绩超预期），含夏普/换手率/相关性/数据需求，及推荐4策略组合架构。

**成本感知训练**：`references/cost-aware-training.md` — 均匀成本惩罚(v1)和流动性加权成本(v2)两次失败的完整记录。核心教训：XGBoost回归学的是"预测准确"而非"交易获利"，成本感知应做在post-hoc而非训练目标。

**策略改进路线图**：`references/strategy-improvement-roadmap.md` — 全网搜索(68次)整合的完整三阶段改进方案。含AurumQ-RL开源项目发现、P0/P1/P2优先级矩阵、Purged Walk-Forward/DSR/PBO方法论、LightGBM替代XGBoost等10+具体改进建议。

**新数据源评估**：`references/new-data-evaluation.md` — IC先行的评估工作流。Tushare moneyflow/hk_hold/margin_detail/stk_holdertrade实测结果。铁律：先拉1-3个月样本算IC，|T|>2才值得全量。

**综合评估框架**：`references/comprehensive-evaluation.md` — 20+指标的完整评估体系（四层八类），含Sortino、Calmar、VaR/CVaR、上下行捕获率、月度一致性等。策略升级必须用全维度对比，不能只看夏普。

**CatBoost 排序坑**：`references/catboost-ranking.md` — CatBoostRanker vs Regressor 差异、YetiRank 的 Pool/group_id 要求、get_feature_importance 参数、YetiRank vs RMSE 在弱信号下的对比。

**市场特征陷阱**：`references/market-feature-pitfall.md` — 市场特征（mkt_ret, cap_ratio, fg_index）作为截面选股模型输入会摧毁个股区分力。96.7% 特征重要性被市场特征占据。正确用法：市场特征只做头寸管理，不参与排序。

**ETF 轮动参考**：`references/etf-rotation.md` — 五种主流ETF轮动策略的逻辑、参数、ETF池和回测表现。

**A股交易成本速查**：`references/trading-costs.md` — 2023.8.28印花税减半后的个股/ETF成本明细，含模拟盘成本公式和修正前后对比。

**风格轮动 v3**：`etf-rotation` 技能的 `references/style-rotation-v3.md` — 3天调仓 + 超短动量的完整优化过程、参数敏感性、逐年表现。夏普 2.63~3.54。

**向量化参数搜索**：`references/vectorized-param-search.md` — 当参数组合超过几千组时，逐日 Python 循环会超时。用 NumPy 全向量化（预计算信号 + 批量 softmax + 索引更新调仓）可将 8100 组搜索从 >300s 降到 4s。

**ETF 池构建标准**：`references/etf-pool-construction.md` — 入围门槛(份额/成交额)、池子规模vs等权基准夏普的倒U型关系、Tushare ETF API注意事项。

**FLRT 金流轮动策略**：`references/flrt-etf-rotation.md` — 资金流向驱动的 ETF 行业轮动策略。三方向对比(A动量/B资金流向/C风格)，B2(资金流向5行业)夏普1.28最优。

**FLRT B2 优化结果**：`references/flrt-optimization.md` — 持仓数3→夏普1.60(远超5行业1.39)、调仓5天最优、短/长期权重偏移均降夏普、无需熊市过滤器。

**熊市过滤器对比**：`references/bear-market-filters.md` — FG指数 vs 全市场成交额MA20。FG<40 回撤-52%→-33%；FG<50 回撤-52%→-17%。含逐年效果和最佳实践。

**市场风格轮动框架**：`references/market-regime-rotation.md` — 完整框架：A股 2019-2025 风格数据、CSI500/CSI300 相对强弱信号、纯风格轮动验证结果(年化+39.5%/夏普1.11)、FG 恐贪指数熊市过滤器、多信号融合陷阱、Tushare ETF/基金 API 注意事项。

**模拟交易系统**：`references/paper-trade-system.md` — paper_trade.py 四命令模式(pick/settle/auto/status)、持仓/日志数据结构、cron定时部署方案。

**模拟盘执行模型**：`references/paper-trade-execution-model.md` — 收盘价→次日开盘价执行修正。消除前瞻偏差的 open→open 模式，含 entry_prices 追踪、代码结构、影响评估。

**模拟盘问题诊断**：`references/paper-trade-troubleshooting.md` — "收益几天不变"等常见异常的标准诊断协议。含 entry_prices 回填脚本、FREQ 间隔分析、cron 可靠性检查。

**每日流水线运维**：`references/daily-pipeline-operations.md` — `daily_runner.py` 的已知问题与修复（周末数据滞后/ST穿透/sqlite3未导入/名称列缺失/FG panic=满仓逻辑）、快速故障排查命令、执行环境速查。

**每日邮件报告**：`references/daily-email-report.md` — QQ邮箱SMTP + Python smtplib 实现收盘后自动发送模拟盘日报。含授权码配置、报告模板、cron部署。

**通达信公式模板**：`references/tdx-formula-patterns.md`

**版本目录组织规范**：`references/version-organization.md` — 策略多版本管理、VERSION_LOG 模板、变量命名铁律

**ETF轮动策略开发**：`references/etf-rotation-workflow.md` — 三种轮动方向对比（动量/资金流向/风格）、ETF池筛选标准、资金流向策略优化参数、模拟盘基础设施。

**QuantLab 统一回测框架**：`references/quantlab-framework.md` — 2026-07 构建的统一量化基础设施。

**知止策略开发案例**：`references/zhizhi-case-study.md` — 公众号素材→策略开发→参数扫描→迭代简化→命名的完整闭环。核心教训：信号层不是越多越好（三层→两层→一层），参数扫描揭示"高原"（Top10几乎相同=策略鲁棒），命名用经典（道德经）。

**新因子生产整合**：`references/factor-production-integration.md` — 从IC验证→重要性排名→生产代码修改→重训对比的四步工作流。含绕过factor_reduce.json降维、OHLCV列识别模式扩展等生产具体代码。

**风格轮动 WF 参数验证**：`references/style-rotation-wf.md` — ETF策略扩展窗口参数稳定性扫描。与QA191不同（无ML训练，仅验证参数稳定性），向量化实现秒级完成。实测：FG零漂移，策略鲁棒。

**非ML策略WF + 信号联合扫描**：`references/non-ml-wf-and-signal-scan.md` — 扩展窗口参数扫描方法论 + 动量周期单调性发现 + 向量化回测模式 + 联合扫描教训。

**多策略组合分析**: `references/multi-strategy-combination.md` — 当全量并行回测不实际时（WSL SQLite 慢/Tushare 限流），使用分析框架评估多策略组合的分散化效果。含 Vanguard v3 + QA191 + 风格轮动 的完整案例（组合夏普 0.55，分散化增益 +0.20）。

**鲁棒性检验（MC参数敏感度）**: `references/robustness-mc-testing.md` — 预计算+参数扫描分离模式，避免重复回测。Vanguard v3 实测：MA周期极敏感（150→250 夏普 -0.09→0.32），MA200→250 已落地。适用于任何非ML策略的生产前验证。

**均值回归策略研究**: `references/mean-reversion-study.md` — 4种策略×3池子完整实验。结论：A股均值回归极弱（最佳夏普0.37），仅短周期MA偏离（20日/8%阈值）部分有效，RSI/布林/行业反转全灭。可作为动量策略的反向对冲层，不可独立使用。 — PIN→修正PIN→VPIN知识链 + A股换手率与信息风险实证 + 对QA191选股/FG增强的应用建议。

**代码备份与同步**: `references/code-backup-and-sync.md` — 量化代码三处备份（quant-backup 原始 .py + Obsidian 代码备份 .md frontmatter + GitHub skills）+ 优化日志同步路径（sync_quant_log.sh）。用户每次重大改动后要求"备份+同步"，用"记得"提示。含 .md 备份格式、敏感信息扫描（硬编码 token 绝不能进公开仓库）、__pycache__ 清理。

## Related Skills

- `eastmoney-stock-data` — Free A-share data APIs (Eastmoney, Tencent, Sina)
- `b1-screening-workflow` — B1 bottom-reversal stock screening
- `b2-strong-pullback-screening` — B2 strong pullback screening

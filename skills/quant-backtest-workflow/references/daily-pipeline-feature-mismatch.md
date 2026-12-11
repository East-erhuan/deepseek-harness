# 每日管线 XGBoost 特征维度不匹配 · 诊断与修复

## 症状

`daily_runner.py` Step 3（模型预测）崩溃：
```
ValueError: feature_names mismatch: 
expected ['vol_5d', ..., 'liquidity_change', 'roe', ..., 'ln_mv'] (46 features)
got      ['vol_5d', ..., 'liquidity_change'] (28 features)
```

## 根因分析（两层问题）

### 问题1：特征数量不匹配（28 vs 46）

`qa191_factors()` 只计算了 OHLCV 技术面因子（~28-30个），缺失了模型训练时使用的 18 个基本面/估值因子：
- **财务因子（12个）**：roe, roa, grossprofit_margin, netprofit_margin, debt_to_assets, current_ratio, quick_ratio, tr_yoy, or_yoy, basic_eps_yoy, bps, cfps
- **估值因子（6个）**：pe, pb, ps, dv_ratio, turnover_rate, ln_mv

**为什么会出现**：`qa191_factors()` 名字声称是"QA191 46因子全时间序列"，但实现时只写了量价因子，基本面因子是训练脚本中事后 merge 的（`load_fundamental_factors`）。

### 问题2：列顺序不匹配

即使补齐 46 列，XGBoost 的 `inplace_predict` 仍会校验列**顺序**。报错信息可能显示两组列名完全相同，但顺序不同：
```
expected: vol_5d, amp_5d, ar_5d, ..., dd_20d, up_20d, ..., roe, ..., pe, ..., amt_trend, ...
got:      vol_5d, amp_5d, ar_5d, ..., dd_20d, dd_120d, ..., pe, ..., roe, ..., amt_trend, ...
```

根因：`daily_runner.py` 的 `predict()` 中：
```python
factor_cols = [c for c in panel.columns if c in trainer.factor_cols]
```
这会保留 `panel.columns` 的顺序（由 `pd.concat` 的第一个子面板决定），而非 `trainer.factor_cols`（模型训练时的列序）。

## 修复方案

### 修复1：补齐基本面因子（`fusion.py`）

新增 `qa191_full_factors()` 函数，在 `qa191_factors()` 基础上加载基本面数据：

```python
# 估值因子从 latest_fund.csv 加载（每日更新快照）
_FUND_COLS_VALUATION = ['pe','pb','ps','dv_ratio','turnover_rate','ln_mv']
# 财务因子暂填0（需从 Tushare fina_indicator 获取，目前无实时缓存）
_FUND_COLS_FINANCIAL = ['roe','roa','grossprofit_margin','netprofit_margin',
                         'debt_to_assets','current_ratio','quick_ratio',
                         'tr_yoy','or_yoy','basic_eps_yoy','bps','cfps']

def qa191_full_factors(group):
    f = qa191_factors(group)
    _load_fundamental_cache()  # 全局单次加载 latest_fund.csv
    code = group['ts_code'].iloc[0]
    if code in _fund_map:
        for col, val in _fund_map[code].items():
            f[col] = val
    else:
        for col in _FUND_COLS_VALUATION:
            f[col] = 0.0
    for col in _FUND_COLS_FINANCIAL:
        f[col] = 0.0
    return f
```

### 修复2：列顺序对齐（`daily_runner.py`）

```python
# ❌ 旧代码：保留面板列序
factor_cols = [c for c in panel.columns if c in trainer.factor_cols]

# ✅ 新代码：以模型训练时的列序为准
factor_cols = [c for c in trainer.factor_cols if c in latest.columns]
```

## 验证步骤

1. 运行：`cd E:/HERMES DOC/quant && E:/Deepseek Harness Doc/02-量化环境/.venv/Scripts/python.exe pipeline/daily_runner.py`
2. 确认 Step 3 输出 `✅ Top20 选股`
3. 确认 `模拟盘/qa191/today_signal.json` 包含 20 条信号

## 长期改进方向

- **财务因子实时更新**：当前 roe/roa 等填 0，预测排名主要由量价因子驱动。应建立财报缓存管道，通过 Tushare `fina_indicator` 按 `ann_date` 前向填充
- **模型与因子计算解耦**：当前 `qa191_factors` 输出列集与模型期望列集通过隐式约定绑定。理想做法：模型保存时同时保存因子计算版本号，运行时校验匹配

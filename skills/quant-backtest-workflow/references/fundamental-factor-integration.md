# 基本面因子集成实战指南

> 基于 2026-06-22 QA191 策略从 v1→v5 的完整演化过程提炼

## 可用数据源（Tushare 5120积分）

| 接口 | 内容 | 频率 | 因子贡献 |
|------|------|------|------|
| `fina_indicator` | ROE/ROA/毛利率/负债率/增速/每股指标 | 季 | 12-25个 |
| `daily_basic` | PE/PB/PS/换手率/市值/股息率 | 日 | 6-8个 |
| `income` | 营收/利润/EPS/研发/财务费用 | 季 | 利润率变化 |
| `balancesheet` | 资产/负债/净资产/商誉 | 季 | 杠杆率/周转率 |
| `cashflow` | 经营/投资/融资现金流 | 季 | FCF/OCF质量 |

## 核心原则：时间对齐是生命线

**必须按 ann_date（公告日期）而非 end_date（报告期）做前向填充。**

财务数据的报告截止日和实际公告日之间有滞后：
- 年报截止 12/31，公告可能在次年 3-4 月
- 在公告日之前，该期财务数据不可用于模型训练

### 正确做法

```python
# 对每只股票，按公告日期排序财务数据
for code in fina_map:
    fina_map[code].sort(key=lambda x: x['ann_date'])

# 对每个交易日，向前查找该日之前最新公告的财务数据
for trade_date in trading_dates:
    while next_fina and next_fina['ann_date'] <= trade_date:
        current_fina = next_fina
        next_fina = advance()
    # current_fina 就是 trade_date 当天可见的最新财务数据
```

### 错误做法

```python
# ❌ 按 end_date 对齐 → 前视偏差
# 2024年报的 end_date=20241231，但在3月公告前不该用
fina_df.merge(trade_df, on=['ts_code', 'end_date'])

# ❌ 直接按 end_date forward fill → 同上
feat_df['roe'] = feat_df.groupby('ts_code')['roe'].ffill()
```

## 关键发现

### 1. 基本面是"催化剂"非"引擎"

QA191 三次实验（CSI300 v5 / CSI500 / TRDR v4）中，基本面因子的特征重要性始终在 **15-17%**。它们不主导任何单个因子（Top15 全是 OHLCV），但分散贡献足够提升模型表现 50-100%。

| 版本 | 夏普 | 基本面贡献 |
|------|------|------|
| 纯OHLCV | 2.71 | 0% |
| +基本面 | 4.57 | 16.6% |
| 提升 | +69% | — |

### 2. CSI500 上效果更好

IC从 CSI300 的 0.016 跳到 CSI500 的 0.061——中盘股财务差异化更大，基本面筛选更有区分力。

### 3. 换手率+市值对数是最强因子

在所有基本面因子中，`turnover_rate` 和 `ln_mv` 是唯一稳定进 Top20 的。PE/PB/ROE 是分散投票者。

### 4. 日频估值 > 季频财务

`daily_basic` 的 PE/PB/PS 贡献远大于 `fina_indicator` 的 ROE/ROA。日频数据没有时间对齐问题，且估值变化本身包含了市场对基本面变化的定价。

## 常见坑

1. **NaN 导致训练集为 0。** 小盘股财务数据覆盖不全，dropna 会删掉所有行。改为只 drop OHLCV 列 + next_ret 的 NaN，基本面列 fillna(0)。
2. **comp_type 不同。** 银行/保险/证券的财务指标含义与一般工商业不同。跨行业训练时注意过滤。
3. **季频数据的 active 窗口。** 公告后数据有效，但下一期公告后应用新数据。正确处理：始终取"公告日 ≤ 交易日的最近一期"。
4. **估值数据用月末快照即可。** daily_basic 每日拉取成本高，每月月底快照 + ffill 足够。

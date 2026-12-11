---
name: strategy-evaluation
description: "评估/对比量化策略时用: 25+指标完整指标卡, 含体制分段与周期口径。"
version: 1.0.0
author: Hermes Agent
license: MIT
metadata:
  hermes:
    tags: [quant, evaluation, backtest, metrics, sharpe]
    related_skills: [quant-backtest-workflow, quant-model-development]
---

# 量化策略完整评估 (strategy-evaluation)

## 触发条件
- 用户问"这个策略表现怎么样"、"完整指标"、"不能只看夏普"
- 新策略回测完成后做上线前评估
- 策略升级(如 v3→v4)需要 12-15 个指标对比表
- 用户要求输出指标卡/评估报告

## 核心脚本

```
quant/evaluate_strategy.py — 通用评估 (25+指标, 6层)
```

用法:
```bash
cd 'E:/HERMES DOC/quant' && E:/Deepseek Harness Doc/02-量化环境/.venv/Scripts/python.exe evaluate_strategy.py \
  --nav <NAV.csv> --name <策略名> \
  --bench <基准收益.csv> \
  --trades <调仓记录.csv> \
  --regimes 2024-09-24,2025-04-09 \
  --out /tmp/eval.json
```

输入格式:
- NAV: 日期列(date/trade_date) + 净值列(cash/nav/asset/value/close 自动识别)
- bench: 日期列 + bench_ret/ret 列 (指数日收益, 用 pro.index_daily 拉)
- trades: 日期列 + pnl/ret 列 (每次调仓收益, 用于周期口径)
- regimes: 体制断点逗号分隔, 常用 2024-09-24(924), 2025-04-09(关税)

基准文件生成:
```python
idx = pro.index_daily(ts_code='000905.SH', start_date='20230101', end_date='20260825', fields='trade_date,close')
idx['trade_date'] = pd.to_datetime(idx['trade_date']); idx = idx.sort_values('trade_date')
idx['bench_ret'] = idx['close'].pct_change()
idx[['trade_date','bench_ret']].dropna().to_csv('/tmp/bench.csv', index=False)
```

## 各策略数据文件

| 策略 | NAV | trades |
|---|---|---|
| CSI500W | CSI500W/backtest_top10_freq7_nav.csv | CSI500W/backtest_top10_freq7_trades.csv |
| QA191 回测 | 回测脚本生成的 vals/nav | trade_log |
| 模拟盘(position.json history) | 从 history 提取 date+asset 生成 NAV | trade_log.csv |

## 指标体系 (6层)

### 第1层 收益
- 年化收益、累计收益、超额收益(vs基准)、月胜率(>62%及格)
- **超额收益**回答"跑赢指数没有"; **月胜率**回答"赚钱是否碰运气"

### 第2层 风险
- 年化波动率、最大回撤(<25%可接受)、**最长水下天数**(套牢时长)
- 95%/99% VaR、**CVaR95**(坏日子平均亏损, 比VaR诚实)、**Ulcer溃疡指数**(回撤深度×时长)

### 第3层 风险调整后收益
- 夏普、**Sortino**(只看下行)、**Calmar**(每单位回撤收益, >3好)、**Omega**(>2好)
- Sortino>>夏普 = 亏损温和; Calmar>3 = 回撤恢复能力强

### 第4层 盈亏结构
- **周期胜率**(动量策略35-52%正常, 非越高越好)、**盈亏比**(>1.5好)
- 平均盈/平均亏、单次最大/最小、**偏度**(正偏=小亏多+大赚少, 动量健康; 负偏=信号可能反了)、峰度

### 第5层 统计可信度 (防过拟合)
- **PSR概率夏普**(夏普的统计置信度, >95%可信)
- **滚动夏普稳定性**(分窗夏普均值±标准差, 波动大=表现不稳)
- Walk-Forward / 参数平原 / IC_IR (沿用 quant-backtest-workflow)

### 第6层 与基准关系
- **Beta**(跟随大盘程度)、**Alpha年化**、**上行捕获率**(牛市跟涨, >80%好)、**下行捕获率**(熊市抗跌, <50%好)

## ⚠️ 口径铁律 (低频策略必读)

1. **日频 vs 周期口径必须分开**:
   - 日频口径(用 NAV 日收益): 年化/波动/回撤/夏普/Calmar/PSR ✓
   - 调仓周期口径(用 trades 或 NAV 非零收益日): 胜率/盈亏比/平均盈亏/单次最大 ✓
2. **Sortino/日胜率在低频策略日频序列上失真** — 大量 0 收益日稀释下行波动, Sortino 会虚高到几十(如 CSI500W 28.58)。解读时看周期口径或直接忽略日频 Sortino。
3. **Beta/上下行捕获必须周期对齐** — 日频对齐会被 0 稀释(Beta 0.08 假象)。脚本已用 cycle_bench_metrics 自动周期对齐(CSI500W 真实 Beta 1.04)。
4. **周期口径年化不可直接算** — 82 次调仓 ≠ 82 天, 年化类指标置 None。
5. 回测脚本(如 csi500w_backtest.py)算的 Sortino 1.54 与完整脚本 28.58 的差异就是口径问题, 不是 bug。

## 输出解读范例 (CSI500W 实测)

```
夏普 1.92 | Calmar 4.75 | Omega 2.28 | PSR 100%
周期: 胜率 52% | 盈亏比 2.28 | 平均盈 +5.78% | 平均亏 -2.80%
Beta 1.04 | 上行捕获 139.2% | 下行捕获 79.3%
滚动夏普 1.85±1.05 (稳定性一般)
最长水下 98日
```

读法:
- Beta 1.04 + 上行捕获 139%: 完全跟随 CSI500 但牛市放大
- 滚动夏普标准差 1.05: 表现不稳定, 牛市猛震荡弱
- 水下 98 天: 2024 震荡市套了近 5 个月
- 偏度 +4.62: 收益依赖少数暴涨周(2024-10 +26.6%)

## 判断标准速查

| 指标 | 及格 | 良好 | 优秀 |
|---|---|---|---|
| 夏普 | >0.5 | >1.0 | >1.5 |
| 最大回撤 | <30% | <25% | <15% |
| Calmar | >1 | >2 | >3 |
| Omega | >1.2 | >1.5 | >2 |
| 盈亏比 | >1.2 | >1.5 | >2 |
| 月胜率 | >55% | >62% | >70% |
| 最长水下 | <120日 | <80日 | <50日 |
| PSR | >90% | >95% | >99% |
| 滚动夏普std | — | <0.8 | <0.5 |

**升级规则**: 新策略必须在所有维度上优于或等于旧策略, 否则解释 trade-off。没有一项指标恶化的升级才叫确定改善。

## 相关
- quant-backtest-workflow 技能 (回测构建 + 其他 pitfalls)
- `FLRT/comprehensive_eval.py` — 风格轮动专用旧版(20+指标), 新策略用 evaluate_strategy.py
- 完整理论见 `E:\HERMES DOC\03_量化策略\量化策略质量评估指标体系.md`

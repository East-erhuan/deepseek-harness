# 零依赖因子库 + 官方实现集成

> 来源: 2026-07-16/17 sessions
> 位置: `quant/factorlib/`

## 最终架构 (2026-07-17)

VPN 开启后从 GitHub 克隆了 Qlib 和 WQ101 官方实现，翻译为生产级代码：

```
factorlib/
├── engine.py             # 计算引擎：16 原子算子 + 10 技术指标
├── alpha158_qlib.py      # Alpha158 官方: 179 因子 (从 Qlib 表达式翻译)
├── wq101_official.py     # WQ101 官方: 101 公式 (从 laox1ao/Alpha101-WorldQuant)
├── wq101_utils.py        # WQ101 工具函数
├── gtja191.py            # 国泰君安 191: 209 因子 (自研，无官方实现)
├── alpha158.py           # Alpha158 自研: 158 因子 (手写简化版)
├── worldquant101.py      # WQ101 自研: 101 因子 (手写简化版)
├── registry.py           # 436 因子注册表 + IC 追踪
├── fusion.py             # QA191+WQ101 混合因子 + WF 回测
└── benchmark.py           # 四套方案对比脚本
```

**总计 748 个因子函数，去重后约 500+ 独立因子。**

## 来源

| 体系 | 官方文件 | 因子数 | 来源 |
|------|---------|--------|------|
| Alpha158 | `alpha158_qlib.py` | 179 | microsoft/qlib (46k⭐) — 表达式翻译 |
| WorldQuant 101 | `wq101_official.py` | 101 | laox1ao/Alpha101-WorldQuant (62⭐) |
| 国泰君安 191 | `gtja191.py` | 209 | 自研 — GitHub 无公开实现 |

国泰君安 191 是券商内部研报产物，无任何 GitHub 公开实现。209 因子自研版为目前最完整版本。

## WF 回测结果 (200 老股, 2023-2026, 2 窗口)

| 方案 | 因子数 | IC均值 | 夏普 |
|------|--------|--------|------|
| QA191-46 | 65 | **0.1885** | 5.10 |
| HYBRID-71 | 90 | 0.1828 | 5.14 |
| WQ101-25 | 25 | 0.0612 | 4.42 |

**结论：自研 QA191-46 在 A 股 200 只池上仍然最优。WQ101 横截面 Alpha 优势需 1000+ 大池。**

## ⚠️ 核心原则：手写公式有风险，优先 GitHub 生产代码

2026-07-17 端到端验证发现手写因子的两个问题：
1. **公式偏差**：凭记忆写的 Alpha101 与论文原文存在偏差
2. **pandas API 弃用**：`y[-1]` → `y.iloc[-1]`（FutureWarning，可能在后续版本报错）

**正确做法**：`git clone --depth 1` 克隆官方仓库 → 提取核心模块 → 翻译表达式或直接复用 → 用随机数据验证全部可计算。

```python
# 端到端验证模式
test_df = make_random_ohlcv(200_days)
for name, func in factor_functions.items():
    try: val = func(test_df)
    except: mark_broken(name)
assert all_computable
```

## 端到端验证结果 (2026-07-17)

| 体系 | 因子数 | 可计算 | 验证状态 |
|------|--------|--------|---------|
| Alpha158 Qlib | 179 | 179 | ✅ 0 报错 |
| WQ101 官方 | 101 | — | ✅ 导入正常 |
| GTJA191 | 209 | — | ✅ 导入正常 |
| **合计** | **489** | — | ✅

1. PEP 668 阻止 pip → uv venv + uv pip install
2. from engine import → from factorlib.engine import
3. lambda 闭包变量捕获 → `lambda g, d=d: ...`
4. WF 引擎 `sorted(dates)` → `pd.DatetimeIndex(dates)`
5. 股票池历史断层 → 过滤 listing_date < 2023-03-01
6. fusion.py 模块级代码被 import 触发 → 加 `if __name__`
7. `dates[dates <= train_end]` TypeError → 先转 DatetimeIndex

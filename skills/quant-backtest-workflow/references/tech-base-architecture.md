# 技术底座架构 (2026-07-17)

> 位置: `quant/data/`, `quant/factorlib/`, `quant/backtest/`, `quant/model/`, `quant/pipeline/`

## 架构

```
quant/
├── data/                       统一数据层
│   ├── store.py                SQLite 统一接口
│   ├── universe.py             历史股票池(新股/ST/流动性过滤)
│   ├── fundamental.py          财务+估值管道(Tushare→Parquet)
│   └── instruments.py          CSI300/500成分股加载(Qlib, 2005-2020)
├── factorlib/                  500+因子 (3体系 × 2来源)
│   ├── engine.py               16原子算子 + 10技术指标
│   ├── alpha158_qlib.py        179因子 (Qlib官方翻译, 46k⭐)
│   ├── wq101_official.py       101公式 (WorldQuant)
│   ├── gtja191.py              209因子 (国泰君安, 无公开实现)
│   ├── analysis.py             IC/衰减/相关性/分组/换手
│   ├── registry.py             436因子注册表 + IC追踪
│   └── fusion.py               混合因子计算函数
├── backtest/engine.py          WalkForwardEngine + BacktestConfig
├── model/trainer.py            ModelTrainer + FactorSelector
├── pipeline/                   编排层
│   ├── cache.py                Parquet因子缓存 + 增量更新
│   └── pipeline.py             一键流水线: load→factor→train→backtest
└── 模拟盘/                     qa191 + style v5 (pending_orders两阶段)
```

## 设计原则

| 原则 | 实现 |
|------|------|
| 零外部依赖 | numpy + pandas only |
| 逐层独立 | data → factor → model → backtest → pipeline |
| 单例模式 | Store, FactorRegistry, FactorCache 全局单例 |
| 配置驱动 | PipelineConfig 一行配置跑完整流水线 |
| 因子缓存 | Parquet存储 + 增量更新, 避免重复计算 |

## 核心API

```python
# 数据
from data import Store
store = Store(); df = store.get_daily(start_date='20230101', codes=pool)

# 因子
from factorlib.registry import register_all_factors
reg = register_all_factors()  # 436因子
top = reg.top_by_ic(20, system='wq101')

# 回测
from backtest import WalkForwardEngine, BacktestConfig
cfg = BacktestConfig(train_years=2, test_months=6, top_n=20)
engine = WalkForwardEngine(cfg)
engine.run(panel_df, factor_cols); summary = engine.summary()

# 流水线 (一行回测)
from pipeline import Pipeline, PipelineConfig
Pipeline(PipelineConfig(pool_size=200, factor_systems=['qa191'])).run()
```

## Qlib 成分股数据

Qlib 提供 `SunsetWolf/qlib_dataset` (GitHub Releases) 的历史指数成分股:

```
# 下载 (v3, ~230MB)
wget https://github.com/SunsetWolf/qlib_dataset/releases/download/v3/qlib_data_cn_1d_latest.zip
# 格式: SH600000\t2005-01-01\t2020-09-25 (代码\t纳入日期\t剔除日期)
# 覆盖: CSI300(820条), CSI500(2017条), CSI100(246条), 全A(4368条)
```

**限制: 数据截止 2020-09-25。** 2021-2026 的成分股需 Tushare `index_weight` API (积分要求高) 或 东方财富 API (反爬限流)。当前 2019-2026 回测用 DB 上市日期过滤即可覆盖。

代码转换: `SH600000` → `600000.SH`, `SZ000001` → `000001.SZ`

## WF 回测结论 (QA191-46 最优)

| 方案 | IC | 夏普 | 结论 |
|------|-----|------|------|
| **QA191-46** | 0.1885 | 5.10 | 🏆 时序动量+基本面最优 |
| HYBRID-71 | 0.1828 | 5.14 | WQ101边际贡献小 |
| WQ101-25 | 0.0612 | 4.42 | 横截面Alpha需大池 |

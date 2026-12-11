---
name: tdx-quant-platform
description: TDX/TdxQuant 通达信量化平台 API 参考与使用指南。当用户需要编写通达信量化策略、调用 TdxQuant API、查询通达信公式调用方法、或操作 tqcenter 模块时使用。
version: 1.0.0
tags: [tdx, tdxquant, quant, api, 通达信, tqcenter]
---

# TDX/TdxQuant 通达信量化平台

基于通达信金融终端的 Python 量化策略框架。核心模块 `tqcenter`，通过 API 提供行情数据获取、公式调用、交易执行功能。

官方文档：https://help.tdx.com.cn/quant/

## 快速开始

```python
from tqcenter import tq
tq.initialize(__file__)  # 必须第一步：连接通达信客户端

# 获取K线数据
raw = tq.get_market_data(
    field_list=['Close', 'Open'],
    stock_list=['600519.SH'],
    start_time='20251201',
    end_time='20251210',
    dividend_type='front',
    period='1d'
)
# ⚠️ raw 是 dict{字段: DataFrame}, 不是 DataFrame
# 正确用法见 references/data-format-diag.md
```

## 环境要求

- Python 3.7~3.14（64位），推荐 3.13
- 必须先启动通达信客户端（内测版/量化模拟版/专业研究版/期货通）
- 策略文件默认位置：`{通达信目录}/PYPlugins/user/`
- 核心文件 `tqcenter.py` 不可修改

## API 函数速查

详细文档见 `references/api-reference.md`。

### 行情数据
- `tq.get_market_data()` — K线数据（支持1m/5m/15m/30m/1h/1d/1w/1mon/1q/1y/tick）
- `tq.get_market_snapshot()` — 实时快照
- `tq.refresh_cache()` / `tq.refresh_kline()` — 刷新缓存
- `tq.price_df(df, field, column_names)` — 转为宽表

### 股票与板块
- `tq.get_stock_list(market='5')` — 股票列表
- `tq.get_stock_list_in_sector('板块简称')` — 板块成分股
- `tq.get_sector_list()` — 板块列表
- `tq.get_relation()` — 股票所属板块
- `tq.send_user_block(block_code='板块简称', stocks=[...], show=True)` — 操作自定义板块（增删股票）。**参数名是 `stocks` 和 `block_code`**，不是 stock_list/block_name。自选股 block_code='ZXG'

### 财务与基础
- `tq.get_stock_info()` / `tq.get_more_info()` — 基本信息
- `tq.get_gb_info()` / `tq.get_gb_info_by_date()` — 股本数据
- `tq.get_kzz_info()` — 可转债信息

### 通达信公式调用
- `tq.formula_zb(name, arg, xsflag)` — 调用技术指标公式
- `tq.formula_xg(name, arg)` — 调用条件选股公式
- `tq.formula_process_mul_zb()` — 批量调用指标公式
- `tq.formula_process_mul_xg()` — 批量调用选股公式
- `tq.formula_set_data_info()` — 设置公式数据上下文（count需覆盖最大参数）

### 交易
- `tq.stock_account()` — 获取账户句柄
- `tq.order_stock()` — 下单（支持股票/信用/期货/期权/ETF申赎）
- `tq.cancel_order_stock()` — 撤单
- `tq.query_stock_asset()` / `tq.query_stock_orders()` / `tq.query_stock_positions()` — 查询

### 交互
- `tq.send_warn()` — 发送预警信号到客户端
- `tq.send_bt_data()` — 发送回测标记到K线图
- `tq.exec_to_tdx(url)` — 调用客户端功能（打开个股页等）

## 回测集成

```python
import vectorbt as vbt
from tqcenter import tq

tq.initialize(__file__)
df = tq.get_market_data(...)
close_df = tq.price_df(df, 'Close', column_names=codes)

ma = vbt.MA.run(close_df, window=5).ma
entries = close_df.vbt.crossed_above(ma).shift(1)
exits = close_df.vbt.crossed_below(ma).shift(1)

portfolio = vbt.Portfolio.from_signals(
    close=close_df, entries=entries, exits=exits,
    init_cash=100000, fees=0.0003, freq='D', size_granularity=100
)
print(portfolio.stats())
```

## 市场后缀

| 后缀 | 市场 | | 后缀 | 市场 |
|------|------|---|------|------|
| .SZ | 深圳 | | .SH | 上海 |
| .BJ | 北京 | | .HK | 香港 |
| .US | 美股 | | .CSI | 中证指数 |
| .HI | 港股指数 | | .HG | 宏观指标 |
| .CFF | 中金期货 | | .DCE | 大连期货 |
| .SHF | 上海期货 | | .CZC | 郑州期货 |
| .NQ | 新三板 | | .QHZ | 期货类指数 |

## AI 平台 HTTP 调用（2026-06-05 新增）

```
POST http://127.0.0.1:17709/
Body: {"id":1, "method":"get_market_data", "params":{...}}
```

前置条件：先开启支持TQ的通达信客户端。

## 常见陷阱

- **`send_user_block` 参数名陷阱**：正确签名是 `tq.send_user_block(block_code='ZXG', stocks=[...], show=True)`。参数名是 `stocks` 和 `block_code`，不是 `stock_list` 和 `block_name`。
- **`get_market_data` 返回 dict 不是 DataFrame**：返回 `{字段名: DataFrame(N×1)}`，`len(result)` = 字段数(6)，不是数据行数。必须手动合并：`pd.DataFrame({'open': raw['Open'].iloc[:,0], ...}, index=raw['Close'].index)`。这是最常见的错误——看起来"数据只有 6 行"，实际是字段数。详见 `references/data-format-diag.md`。
- **`get_stock_list_in_sector` 不支持中文**：多数 TDX 版本中传入中文板块名称（如'沪深300'）返回 "server return none"。板块成分股需通过 Tushare `index_weight` 接口获取后存为本地文件。诊断确认：所有中文变体(沪深300/沪深300指数/CSI300/HS300/000300/399300)均失败，`get_index_stock` 也不存在。`get_sector_list()` 返回 587 个编码板块但均为行业分类非指数成分。
- **ST 过滤**：用 `tq.get_stock_list(market='5', list_type=1)` 获取名称，检查含 `ST` 或 `*ST` 即剔除。注意该函数返回格式因客户端版本而异（可能是 `"code,name"` 字符串或 dict），需做兼容处理。
- **北交所/新三板过滤**：北交所代码 92/83/87 开头或 .BJ 后缀；新三板 4 开头或 .NQ 后缀。
- **`fund_daily` 不支持批量查询**：传入逗号分隔的多个 ts_code 返回 0 行，必须逐只调用。`fund_basic` 的 `ts_code` 参数同样不支持批量过滤——先 `market='E'` 拉全量再本地按代码筛选。
- **`fund_daily` 不支持逗号分隔多代码**：`pro.fund_daily(ts_code='510050.SH,510300.SH')` 返回 0 行。必须逐只调用：`pro.fund_daily(ts_code='510050.SH')`。这与 `pro.daily()` 的多代码支持不同。
- **`fund_daily` amount 单位是千元**：过滤流动性时注意单位换算。日均成交 3000 万 = 30000 千元。
- **杀毒误杀**：`PYPlugins/tdxrpcx64.dll` 常被误删，需加白名单
- **PATH 配置**：内部执行策略需在系统环境变量 PATH 中配 Python 路径
- **`fund_daily` 不支持多代码批量查询**：传入 `ts_code='510050.SH,510300.SH'` 返回 0 行。必须逐只调用，每次只传单个代码。单日快照可用 `trade_date=` 参数拉全量（一次调用返回全市场当日数据）。
- **`fund_daily` 的 amount 单位是千元**：与 `pro.daily()` 一致。3000 万日均成交 = 30000 千元。ETF 筛选时注意换算。

详细参考：`references/api-reference.md`、`references/data-format-diag.md`、`references/index-components.md`、`references/qmt-ptrade-portability.md`。

## 策略模板

- `templates/volume-breakout.py` — 放量异动选股：昨日量≥5日均量×3 → 自动加入自选股。含 ST/北交所/新三板过滤逻辑。
- `templates/catboost-csi300.py` — CatBoost CSI300 选股：119特征 → Top50预测 → 自定义板块[CatTop50]。含特征兼容性处理（行业均值简化、市值近似）。
- **TrendRider v3.0** — 已部署到 `D:\TDX64\PYPlugins\user\TrendRider01.py`：141特征固定权重 + CSI300成分股打分 Top50。成分股文件 `csi300_stocks.py` 来自 Tushare `index_weight` 接口。全周期(2020-2025)回测：CSI300池年化+26%/夏普0.75，CSI500池年化+83%/夏普2.25。最佳部署模式：CSI500/CSI300自适应风格轮动（60日相对强弱信号切换池子），年化+39.5%/夏普1.11。详见 `quant-backtest-workflow` 技能的 `references/market-regime-rotation.md`。

## 策略移植

核心特征计算逻辑（`compute_features` / `compute_market` / 加权打分）是纯 numpy/pandas，可移植到 QMT 和 Ptrade。仅需替换数据获取层。详见 `references/qmt-ptrade-portability.md`。

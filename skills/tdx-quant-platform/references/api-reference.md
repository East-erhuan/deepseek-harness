# TdxQuant API 函数完整参考

> 基于官方帮助中心 https://help.tdx.com.cn/quant/ 整理
> 覆盖截至 2026-06-05 版本

## 初始化

### tq.initialize(filepath)
所有策略第一步。连接通达信客户端。参数传入 `__file__`。

---

## 行情数据

### get_market_data(field_list, stock_list, start_time, end_time, count, dividend_type, period, fill_data)

获取K线数据。最重要的数据函数。

参数：
- `field_list`：list[str]，返回字段。空=全部。可选：Open/High/Low/Close/Volume/Amount/ForwardFactor
- `stock_list`：list[str]，股票代码。格式：6位代码+市场后缀（如'600519.SH'）
- `start_time`：str，起始时间 YYYYMMDD 或 YYYYMMDDHHMMSS
- `end_time`：str，结束时间
- `count`：int，每只股票取数据条数。-1=全部
- `dividend_type`：str，'none'=不复权 / 'front'=前复权 / 'back'=后复权
- `period`：str，周期：1m/5m/15m/30m/1h/1d/1w/1mon/1q/1y/tick
- `fill_data`：bool，是否填充缺失交易日

返回：dict，键为字段名（Open/High/Low/Close/Volume/Amount等），值为「日期×股票代码」DataFrame（shape=N×1）。

⚠️ **常见陷阱**：返回值是 dict 不是 DataFrame！`len(result)` 返回的是字段数（通常=6），不是数据行数。需要手动合并为单只股票的 DataFrame：

```python
raw = tq.get_market_data(...)
if isinstance(raw, dict):
    df = pd.DataFrame({
        'open':  raw['Open'].iloc[:, 0],
        'high':  raw['High'].iloc[:, 0],
        'low':   raw['Low'].iloc[:, 0],
        'close': raw['Close'].iloc[:, 0],
        'vol':   raw['Volume'].iloc[:, 0],
        'amount': raw['Amount'].iloc[:, 0],
    }, index=raw['Close'].index)
```

注意：取前复权数据必须 count=-1（全量），否则复权因子基准不同导致数据不一致。

### get_market_snapshot(...)
获取实时行情快照（当前价、涨跌幅等）。

### refresh_cache(force=False, market=None)
刷新行情缓存。刷新后5分钟内不会重复触发。

### refresh_kline(stock_list, period='1d')
缓存历史K线。目前仅支持 1m/5m/1d。不建议一次更新太多。

### get_pricevol(...) — 2026-05-22 新增
批量获取价格和成交量。

### price_df(df, field, column_names)
将 get_market_data 返回的 dict 转为「日期×股票代码」宽表 DataFrame。

---

## 股票列表与板块

### get_stock_list(market, list_type=0)
- market='5'：沪深A股
- market='91'：跟踪指数的ETF
- market='92'：国内期货主力合约
- list_type=1：返回股票名称

### get_stock_list_in_sector(sector_name, block_type=1)
获取板块成分股。
- block_type=1：常规板块
- block_type=2：对应期货代码

### get_sector_list(list_type=0)
获取板块列表。

### get_relation(...) — 2026-03-27 新增
获取股票所属板块。

### get_index_stock(...)
获取指数成分股。

---

## 财务与基础数据

### get_stock_info(...)
股票基本信息。

### get_more_info(...)
股票更多信息（行情数据项、QHMainYYMM等），支持字段筛选。

### get_gb_info(...)
每日股本数据。

### get_gb_info_by_date(start, end) — 2026-05-15 新增
按时间段获取股本。

### get_kzz_info(...)
可转债信息（原名 get_cb_info，2026-03-20 改名）。

### get_trackzs_etf_info(...) — 2026-03-06 新增
获取跟踪某指数的ETF信息。

### get_match_stkinfo(...) — 2026-06-05 新增
检索证券信息。

---

## 通用/交互函数

### send_warn(stock_list, time_list, price_list, close_list, volum_list, bs_flag_list, warn_type_list, reason_list, count)
发送预警信号到客户端TQ策略界面。

关键参数：
- `bs_flag_list`：'0'=买 / '1'=卖 / '2'=未知（普通预警，双击打开个股界面）
- `reason_list`：每个元素最长25汉字（50英文）
- 所有数字参数均为字符串格式

### send_bt_data(stock_code, time_list, data_list, count)
发送回测标记到客户端K线图。data_list 每项格式：`[买卖标志, 价格, 数量, 方向, 价格, 数量]`

### exec_to_tdx(url) — 2026-03-27 新增
调用客户端功能。
- 打开个股页：`url='http://www.treeid/code_688318'`
- 打开品种分类：`url='http://www.treeid/breed_1#688318'`

### send_user_block(block_code, stocks, show=True)
操作自定义板块。将股票加入指定板块。

参数：
- `block_code`：str，板块简称。自选股固定为 `'ZXG'`
- `stocks`：list[str]，股票代码列表（如 `['600519.SH', '688318.SH']`）
- `show`：bool，是否在客户端显示操作结果

示例：
```python
# 加入自选股
tq.send_user_block(block_code='ZXG', stocks=['600519.SH', '688318.SH'], show=True)
# 加入自定义板块
tq.send_user_block(block_code='ZFXG', stocks=['600519.SH'], show=True)
```

**注意**：参数名是 `stocks` 和 `block_code`，**不是** `stock_list` 和 `block_name`。用错会报 `TypeError: unexpected keyword argument`。

### download_file(...)
下载数据文件包（舆情、综合信息等）。

---

## 通达信公式调用

### formula_format_data(stock_code, count)
格式化K线数据。

### formula_set_data_info(stock_code, stock_period, count, dividend_type)
设置公式数据上下文。
- `count`：用于计算的K线数量，必须覆盖公式内最大引用周期
- `dividend_type`：1=前复权

### formula_set_data(stock_code)
将格式化数据写入公式系统。

### formula_zb(formula_name, formula_arg, xsflag)
调用技术指标公式。
- `xsflag`：小数位数，如 2=保留2位

### formula_xg(formula_name, formula_arg)
调用条件选股公式。返回 '1' / '0'。

### formula_exp(formula_name, formula_arg)
调用专家系统公式。返回 '1' / '0'。

### formula_process_mul_zb(formula_name, formula_arg, xsflag, return_count, return_date, stock_list, stock_period, count, start_time, end_time, dividend_type)
批量调用指标公式。返回值：`{股票代码: {指标名: [{"Date":..., "Value":...}]}}`

当 `count=-1` 时可使用 `start_time` 和 `end_time` 限定范围。

### formula_process_mul_xg(...)
批量调用选股公式。

### formula_process_mul_exp(...) — 2026-05-22 新增
批量调用专家系统公式。

### formula_get_data(stock_code)
获取公式计算结果。

### formula_get_all(...) — 2026-05-22 新增
获取对应种类的全部公式名称和代码。

### formula_get_info(...) — 2026-05-22 新增
获取公式相关信息。

---

## 交易函数

### stock_account() — 2026-03-20 新增
获取资金账户句柄。

### query_stock_asset(account) — 2026-03-27 新增
查询账户资产。

### query_stock_orders(account) — 2026-03-20 新增
查询委托信息。

### query_stock_positions(account) — 2026-03-20 新增
查询持仓信息。

### order_stock(account, stock_code, order_type, price_type, price, volume)
下单。

order_type：
- 0=买入 / 1=卖出（普通股票）
- 0/1=担保品买入/卖出（信用）
- 69=融资买入 / 70=融券卖出 / 71=买券还券 / 76=卖券还款
- 45=基金申购 / 46=基金赎回
- 101=期货开多 / 102=期货开空 / 103=期货平多 / 104=期货平空
- 201=期权开多 / 202=期权开空 / 203=期权平多 / 204=期权平空

price_type：
- 0=自填价 / 1=市价 / 2=涨停价/笼子上限 / 3=跌停价/笼子下限

### cancel_order_stock(account, order_id) — 2026-03-27 新增
撤单。

---

## AI平台HTTP调用

```
POST http://127.0.0.1:17709/
Content-Type: application/json
Body: {"id":1, "method":"函数名", "params":{参数}}
```

`method` 为上述任何 TdxQuant 函数名，`params` 为对应的参数对象。

前置条件：已启动支持TQ的通达信客户端。

# ETF 池筛选方法论

## 数据源

| API | 用途 | 关键字段 | 单位陷阱 |
|-----|------|---------|---------|
| `pro.fund_basic(market='E')` | ETF 列表 | ts_code, name, list_date, fund_type | — |
| `pro.fund_share()` | 份额 | fd_share | **万份** |
| `pro.fund_daily()` | 日线+成交额 | close, amount | amount=**千元** |

## 注意事项

1. `fund_daily(ts_code='A,B')` 逗号分隔返回空，必须逐只调用
2. 成交额过滤：日均 1 亿 = amount ≥ 100000（千元）
3. 份额过滤：5 亿份 = fd_share ≥ 50000（万份）
4. 早期 ETF 少，2020 年前回测有效 ETF 数量有限

## 筛选脚本

标准版：`E:\HERMES DOC\quant\etf_screener_v4.py`
输出：`E:\HERMES DOC\quant\etf_pool.py`

## 等权基准分析

池子规模与夏普非线性关系——302 只池子夏普最高（1.07），之后递减。
# 通达信TQ策略管理器公式模板

当用户需要将Python回测策略转为通达信可用的公式时，使用以下模板。通达信公式分为三种类型。

## 类型对照

| 类型 | 用途 | 调用方式 | 语法关键 |
|------|------|----------|----------|
| 条件选股 | 盘后筛选候选标的 | Ctrl+T | `CONDITION_NAME: 条件表达式;` |
| 交易系统 | K线图显示买卖点+回测 | 右键→交易系统指示 | `ENTERLONG: ...; EXITLONG: ...;` |
| 技术指标 | K线图下方副图显示 | 指标栏选择 | `OUTPUT_NAME: 表达式;` |

## 条件选股公式模板

```
{=== 参数（可自行调整） ===}
N:=60;           {趋势周期}
M:=5;            {回调周期}
MIN_TREND:=2;    {最小趋势涨幅%}
MAX_PULL:=2;     {温和回调上限%}

{=== 核心逻辑 ===}
TREND_UP:=CLOSE/REF(CLOSE,N)*100-100 > MIN_TREND;
MILD_PULL:=CLOSE/REF(CLOSE,M)*100-100 > -10 
        AND CLOSE/REF(CLOSE,M)*100-100 < MAX_PULL;

{大盘择时}
INDEX_MA:=MA(INDEXC,60);
TIMING_OK:=INDEXC > INDEX_MA;

{综合选股条件}
SELECT:TREND_UP AND MILD_PULL AND TIMING_OK;
```

## 交易系统公式模板

```
N:=60; M:=5; MIN_TREND:=2; MAX_PULL:=2;
STOP_PCT:=5; LOSS_PCT:=8;

TREND_UP:=CLOSE/REF(CLOSE,N)*100-100 > MIN_TREND;
MILD_PULL:=CLOSE/REF(CLOSE,M)*100-100 > -10 
        AND CLOSE/REF(CLOSE,M)*100-100 < MAX_PULL;

ENTERLONG:TREND_UP AND MILD_PULL;

PROFIT_PCT:=(CLOSE-REF(CLOSE,BARSLAST(ENTERLONG)))/
            REF(CLOSE,BARSLAST(ENTERLONG))*100;
EXITLONG:PROFIT_PCT > STOP_PCT 
         OR PROFIT_PCT < -LOSS_PCT;
```

## 关键函数速查

| 函数 | 用途 | 示例 |
|------|------|------|
| `REF(X, N)` | N日前X的值 | `REF(CLOSE, 5)` = 5日前收盘价 |
| `MA(X, N)` | N日简单移动平均 | `MA(CLOSE, 20)` |
| `INDEXC` | 对应大盘指数收盘价 | 上证/深证自动匹配 |
| `CAPITAL` | 流通股本(手) | `CAPITAL*CLOSE` = 流通市值 |
| `BARSLAST(X)` | 上次X成立至今的天数 | 配合ENTERLONG使用 |
| `CROSS(A, B)` | A上穿B | `CROSS(CLOSE, MA60)` |

## 常见坑

1. **`:=` vs `:`**：`:=` 是赋值（中间变量），`:` 是输出（最终结果）。只有 `:` 的变量会出现在结果中
2. **`BARSLAST(ENTERLONG)`** 只在交易系统公式中有效，条件选股中不能用
3. **`INDEXC`** 在条件选股中自动匹配股票所属大盘（SH→上证，SZ→深证）
4. **公式名称**最多16个字符，不能含特殊符号
5. **参数用 `:=` 赋值**，不能在公式中做 `INPUT:N(1,100,60)` 那样的交互式参数（那是另一个公式类型）

## 配合Python回测的工作流

1. Python回测 → 找到最优参数
2. 将参数填入通达信公式模板
3. TQ策略管理器回测验证
4. 条件选股公式用于盘后筛选

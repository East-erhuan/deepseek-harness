---
name: stock-screening-b1
description: "Use when the user asks to screen A-stock stocks with the B1 volume-price strategy: (1) price at relatively low position OR pulled back from ≤100% rise; (2) volume expands 3x+ on up days, shrinks significantly on pullback days. Excludes ST, 北交所, and ST-risk stocks."
version: 1.0.0
author: Hermes Agent
license: MIT
metadata:
  hermes:
    tags: [stock, A股, screening, volume-price, 选股, 量价分析, tushare]
    related_skills: [eastmoney-stock-data]
---

# 选股策略-B1：底部放量启动 + 缩量回踩

基于量价关系的 A 股技术面选股策略。

## 策略规则

### 规则 1：股价位置
- 当前股价处于**相对低位**（近 120 个交易日的中低区域，位阶 ≤65%）
- 或股价在经历一段上涨后**有所回落**，该段涨幅 ≤100%

### 规则 2：量价配合
- **放量上涨**：股价上涨阶段的成交量比震荡区间成交量有**明显放大**（≥3 倍）
- **缩量回调**：经历上涨后股价缩量回调，回调阶段成交量 < 上涨波段平均成交量的 60%

### 排除规则
- 剔除 ST 板块（名称含 ST 或 *ST）
- 剔除北交所股票（ts_code 含 .BJ 后缀）
- 剔除上市不足 120 个交易日的次新股
- 剔除有退市风险警示的股票

---

## 数据获取（通过 tushare MCP）

所有数据通过 `mcp_tushareMcp_*` 工具获取。

### 核心接口

| 工具名 | 用途 | 关键参数 |
|--------|------|----------|
| `mcp_tushareMcp_stock_basic` | A 股股票列表 | `exchange='SSE'/'SZSE'`, `list_status='L'` |
| `mcp_tushareMcp_daily` | 日线行情（支持多股票逗号分隔） | `ts_code`, `start_date`, `end_date` |
| `mcp_tushareMcp_bak_daily` | 每日指标快照（量、市值、换手率） | `trade_date`, 可选 `ts_code` 过滤 |
| `mcp_tushareMcp_bak_basic` | 股票基本信息+估值 | `trade_date`, `fields` 含 pe/pb/total_mv |
| `mcp_tushareMcp_trade_cal` | 交易日历 | `exchange`, `start_date`, `end_date` |
| `mcp_tushareMcp_adj_factor` | 复权因子 | `ts_code`, `start_date`, `end_date` |

### 获取全 A 股列表

调用 `mcp_tushareMcp_stock_basic`：
- `exchange`: 分别用 `'SSE'`（上交所）、`'SZSE'`（深交所）
- `list_status`: `'L'`（仅上市状态）
- 过滤规则：
  - 排除 `name` 含 `ST` 或 `*ST` 的股票
  - 排除 `ts_code` 以 `8` 开头且以 `.BJ` 结尾的股票（北交所）
  - 保留主板 (60xxxx.SH/00xxxx.SZ)、创业板 (30xxxx.SZ)、科创板 (68xxxx.SH)

### 获取日 K 线数据

调用 `mcp_tushareMcp_daily`：
- `ts_code`: 如 `'600276.SH'`, `'000001.SZ'`
- `start_date`: 往前取约 180 个自然日（约 120 个交易日），格式 `YYYYMMDD`
- `end_date`: 当前日期，格式 `YYYYMMDD`
- 返回字段含：`trade_date`, `open`, `high`, `low`, `close`, `vol`, `amount`

### 复权处理

日线数据可能需要配合 `mcp_tushareMcp_adj_factor`：
- 取 `adj_factor` 后复权因子
- `adj_close = close * adj_factor / latest_adj_factor`

---

## 选股分析算法

### 流程概览

```
股票列表 → 过滤(ST/北交所/次新) → 批量取日K线 → analyze_stock()逐只打分 → 排序输出Top 30
```

### analyze_stock() 核心逻辑

```python
import json
import numpy as np

def safe_float(v, default=0.0):
    try:
        return float(v) if v is not None else default
    except (ValueError, TypeError):
        return default

def analyze_stock(klines, name="", code=""):
    """
    分析单只股票是否符合 B1 策略。
    klines: list of dict — 每项含 trade_date, open, high, low, close, vol
    返回: dict 含评分和信号描述；不符合则返回 None
    """
    if len(klines) < 60:
        return None

    closes = np.array([safe_float(k.get('close', 0)) for k in klines])
    vols   = np.array([safe_float(k.get('vol', 0)) for k in klines])
    highs  = np.array([safe_float(k.get('high', 0)) for k in klines])
    lows   = np.array([safe_float(k.get('low', 0)) for k in klines])
    dates  = [k.get('trade_date', '') for k in klines]

    # 过滤停牌日（成交量为 0 或极低）
    active = vols > vols[vols > 0].mean() * 0.05 if np.any(vols > 0) else np.ones_like(vols, dtype=bool)

    # 涨跌幅
    pct_chg = np.diff(closes) / closes[:-1] * 100
    pct_chg = np.insert(pct_chg, 0, 0)

    # 成交量中位数（仅活跃日）
    active_vols = vols[active]
    if len(active_vols) < 20:
        return None
    vol_median = np.median(active_vols)
    if vol_median == 0:
        return None

    n = len(klines)
    high_120 = np.max(highs[max(0,n-120):])
    low_120  = np.min(lows[max(0,n-120):])
    cur = closes[-1]
    price_range = high_120 - low_120
    if price_range == 0:
        return None
    pos_pct = (cur - low_120) / price_range  # 0=最低, 1=最高
    if pos_pct > 0.65:
        return None

    # 寻找放量上涨日 (vol > median × 3, pct_chg > 0)
    surge_threshold = vol_median * 3
    surge_idx = [i for i in range(20, n)
                 if pct_chg[i] > 0 and vols[i] > surge_threshold]
    if not surge_idx:
        return None

    # 合并为波段（间隔 ≤ 3 天视为同一波段）
    waves = []
    ws = surge_idx[0]
    for i in range(1, len(surge_idx)):
        if surge_idx[i] - surge_idx[i-1] > 3:
            waves.append((ws, surge_idx[i-1]))
            ws = surge_idx[i]
    waves.append((ws, surge_idx[-1]))

    # 取最近波段
    ws, we = waves[-1]
    wave_rise = (closes[we] - closes[ws]) / closes[ws] * 100
    if wave_rise > 100:
        return None
    wave_vol_avg = np.mean(vols[ws:we+1])
    pre_start = max(0, ws - 20)
    pre_vol_avg = np.mean(vols[pre_start:ws]) if pre_start < ws else vol_median
    vol_ratio = wave_vol_avg / pre_vol_avg if pre_vol_avg > 0 else 0
    if vol_ratio < 3:
        return None

    # 缩量回调
    if we >= n - 1:
        return None
    pb_vols = vols[we:n]
    pb_vol_avg = np.mean(pb_vols)
    shrink = pb_vol_avg / wave_vol_avg if wave_vol_avg > 0 else 1
    if shrink > 0.6:
        return None

    wave_high = np.max(highs[ws:we+1])
    pullback_pct = (wave_high - cur) / wave_high * 100
    if cur < closes[ws] * 0.95:
        return None

    # 综合评分
    score = (
        min(vol_ratio / 10, 1.0) * 30 +
        (1.0 - shrink) * 25 +
        max(0, 1.0 - abs(pullback_pct - 20) / 20) * 20 +
        (1.0 - pos_pct) * 15 +
        max(0, 1.0 - wave_rise / 100) * 10
    )

    return {
        'code': code, 'name': name,
        'score': round(score, 1),
        'price': round(cur, 2),
        'pos_pct': round(pos_pct * 100, 1),
        'wave_rise': round(wave_rise, 1),
        'vol_ratio': round(vol_ratio, 1),
        'shrink': round(shrink, 2),
        'pullback_pct': round(pullback_pct, 1),
        'wave_start': dates[ws],
        'wave_end': dates[we],
    }
```

---

## 实用执行指南（两阶段筛查）

全市场 5000+ 只股票逐一取 120 天 K 线不可行。必须分两阶段。

### 阶段一：快速初筛（缩小候选池到 30~50 只）

**目标**：在几分钟内把候选从 5000+ 缩小到 30~50 只。

**方法 A（推荐）：用 `bak_daily` 按换手率/涨跌幅筛选**

```bash
# 取最近一个交易日的全市场快照（最小字段集）
mcp_tushareMcp_bak_daily
  fields: ["ts_code","name","vol","total_mv","turn_over","close","pct_change"]
  trade_date: "YYYYMMDD"  # 最近交易日
```

然后过滤：`turn_over > 3%` 或 `abs(pct_change) > 3%`，且 `total_mv > 30亿`。
特点：一次调用拿到全市场活跃股票，但响应可能截断（1M+ chars）。
应对：用 `execute_code` 解析返回的 JSON 做过滤。

**方法 B：用 `daily` + 短日期范围 + 多股票**

```bash
mcp_tushareMcp_daily
  ts_code: "code1,code2,...,code20"  # 逗号分隔，最多约20只
  start_date: "YYYYMMDD"  # 往前约 20 个交易日（30 自然日）
  end_date: "YYYYMMDD"
```

特点：20 只 × 20 天 ≈ 400 条数据，约 20K chars，不会被截断。

**方法 C（临时）：手工精选候选**
如果 API 数据量太大，也可以基于 `bak_daily` 的换手率排名手动挑选 100 只，然后批量取 K 线。

### 阶段二：深度 B1 分析（对 30~50 只候选）

**关键约束**：`mcp_tushareMcp_daily` 单次响应上限约 900K chars。1 只股票 × 120 天 ≈ 4K chars。

| 每次股票数 | 日期范围 | 单次数据量 | 是否安全 |
|-----------|---------|-----------|---------|
| 1 只 | 180 自然日 | ~4K chars | ✅ 极安全 |
| 3 只 | 180 自然日 | ~12K chars | ✅ 安全 |
| 5 只 | 180 自然日 | ~20K chars | ✅ 安全 |
| 10 只 | 180 自然日 | ~40K chars | ⚠️ 边缘 |
| 20 只 | 180 自然日 | ~80K chars | ❌ 易截断 |
| 30 只 | 180 自然日 | ~140K chars | ❌ 几乎必截断 |

**建议**：每次 3~5 只并发调用，避免响应截断。在 `execute_code` 中加载 `analyze_stock()` 逐只打分。

### 阶段三：输出结果

按 score 降序排列，输出 Top 30，格式如下：

```
| 排名 | 代码 | 名称 | 评分 | 现价 | 位置% | 涨幅% | 放量倍率 | 缩量比 | 回调% | 放量起始日 |
|------|------|------|------|------|-------|-------|----------|--------|-------|-----------|
|    1 | xxxx | xxxx | 85.3 | 12.34 | 35%  | 28.5  | 5.2x    | 0.25   | 15.2  | 2026-03-15|
```

附每只股票的简要分析和风险提示。

---

## 常见陷阱

1. **成交量单位**：tushare `daily` 的 `vol` 单位是**手**（1 手 = 100 股），分析时保持单位一致
2. **停牌日处理**：`vol == 0` 的交易日为停牌日，计算中位数时需排除
3. **除权除息**：日线 `close` 需做前复权处理，使用 `adj_factor` 调整
4. **新股排除**：`list_date` 距今不足 120 个交易日的股票应排除
5. **涨停无量**：涨停日成交量极低（一字板），非主动性放量，需识别——检查 `pct_chg > 9.5` 且 `vol` 未放大的情况
6. **大宗交易干扰**：成交量突变但换手率未同步放大的可能是大宗交易，可结合 `amount` 和 `vol` 交叉验证
8. **东方财富 API 可能被屏蔽**：某些网络环境下 eastmoney push2 API 返回空响应（curl exit 52）。此时应完全依赖 tushare MCP 工具（`bak_daily`、`daily`）。
9. **工具响应截断**：单次 MCP 调用返回超过 ~900K chars 会截断。避免同时查太多股票或太长日期范围。见上方"实用执行指南"中的批量大小建议。
10. **daily 接口支持逗号分隔多股票**：`ts_code` 参数支持逗号分隔，如 `"000001.SZ,000002.SZ,000003.SZ"`，一次调用获取多只股票的日线数据。充分利用此特性减少 API 调用次数。

---

## 验证清单

- [ ] 排除所有 ST/*ST 股票（含 `.BJ` 北交所）
- [ ] 排除上市不足 120 交易日的次新股
- [ ] 所有价格使用前复权处理
- [ ] 放量倍率 ≥ 3x（相对震荡区中位数）
- [ ] 回调缩量 < 上涨波段成交量的 60%
- [ ] 波段涨幅 ≤ 100%
- [ ] 回调未跌破起涨点（≥ 起涨点 × 0.95）
- [ ] 结果按综合评分降序排列
- [ ] 每只输出附带关键日期和数值

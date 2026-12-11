# 模拟交易系统

## 当前架构

三系统 cron 每日自动运行（`E:\HERMES DOC\quant\模拟盘\`）：

| 策略 | 脚本 | Cron ID | 时间 | 风控 |
|------|------|---------|------|------|
| QA191 选股 | `qa191_paper.py` | 204dcd04decd | 17:05 | FG<44 空仓 |
| 风格轮动 v4 | `style_paper.py` | 979d5ddee05a | 17:10 | FG<44 空仓 |
| 每日报告 | `daily_report.py` | 74712bedeeea | 18:30 | — |

工作日 17:05 QA191 → 17:10 风格轮动 → 18:30 汇总邮件.

## 通用持仓格式 (`position.json`)

```json
{
  "cash": 1060089.19,
  "last_date": "2026-06-26",
  "holdings": {"code1": 0.05, "code2": 0.05, ...},
  "fg": 42.3,
  "history": [{"date": "...", "fg": 42.3, "is_cash": false}]
}
```

**FG 恐贪指数**: 基于五只宽基 ETF 自建，公式为 `(站线比例% + 涨跌比×50 + 量比×20) / 3`。`style_paper.py` 和 `qa191_paper.py` 各有独立的 `compute_fg()` 函数，同一公式、同一阈值 44。

### FG 生产环境竞争条件（2026-06-29已修复）

**问题**: QA191 cron (17:05) 和 DB更新cron (17:00) 共享同一 `E:/...` 文件。若DB更新未完成或WSL跨文件系统读延迟，`compute_fg()` 使用过期数据，FG判断失效。

**症状**: `position.json` 中所有日期的FG都是同一值(42.28)，`is_cash` 全为 `false`——尽管FG已跌破阈值，空仓从未触发。一周内QA191从100万跌到94.4万(-5.58%)。

**根因**:
1. DB竞争：脚本读 `E:/HERMES DOC/quant/local_kline.db`，cron提示里拷贝到 `/tmp/` 但脚本未用
2. 无数据新鲜度校验：`compute_fg()` 只返回 `fg_val`，不检查FG计算所用数据的日期是否是"今天"

**修复**:
```python
# 1) 脚本优先读 /tmp/ 副本（避免和DB更新cron竞争，速度也快100倍）
_DB_ORIG = 'E:/HERMES DOC/quant/local_kline.db'
_DB_TMP = '/tmp/local_kline.db'
DB_PATH = _DB_TMP if os.path.exists(_DB_TMP) else _DB_ORIG

# 2) compute_fg() 返回三元组，加日期新鲜度检查
def compute_fg():
    ...
    fg_date = prices.index[-1]  # FG所用数据的最后日期
    fg_val = float(fg.iloc[-1])
    
    today = pd.Timestamp.now().normalize()
    days_behind = (today - fg_date).days
    warning = None
    if days_behind > 1:
        warning = f"⚠️ FG数据滞后{days_behind}天 (最新: {fg_date.date()})"
    return fg_val, fg_date, warning

# 3) 调用处打印FG数据日期
fg_val, fg_date, fg_warn = compute_fg()
print(f"FG: {fg_val:.1f} (数据日: {fg_date.date()})")
if fg_warn: print(f"  {fg_warn}")
```

**验证**: 修复后QA191正确输出 `FG: 42.3 (数据日: 2026-06-26, 阈值44) → 🔴 空仓`，`position.json` 写 `"is_cash": true`。

## holdings 持久化陷阱

**`holdings` 绝不能为空字典 `{}`**。日报脚本依赖 `holdings` 展示持仓/权重，若空仓时被过滤为 `{}`，日报权重行为空。

```python
# ✅ 正确 — 空仓也保留完整 key
pos['holdings'] = weights  # {'510300.SH': 0.0, ...}

# ❌ 错误 — 空仓时变成 {}
pos['holdings'] = {c: w for c, w in weights.items() if w > 0}
```

日报通过总权重判断空仓：
```python
total_w = sum(weights.values())
if total_w < 0.01:
    display = f'空仓 (FG={fg_val})'
else:
    display = ' | '.join(f'{name}:{w/total_w*100:.0f}%' for ...)
```

## 已暂停的旧系统

- `paper_trade.py` (TRDR 个股，CSI500 动量选股 Top50)
- `paper_flrt.py` (FLRT-B2 ETF 行业轮动)

## 累计交易成本追踪（2026-06-29已添加）

两个模拟盘脚本现在都追踪累计交易成本，每天日报展示。

**数据结构**:

```json
// position.json 中新增字段
{
  "cash": 1060089.19,
  "total_cost": 820.0,  // ← 累计成本(元)，每个settle日累加
  "holdings": {...},
  ...
}
```

```csv
// trade_log.csv 中新增列
date,action,...,daily_ret,cum_ret,cost,total_cost,note
2026-06-24,settle,...,4.93,4.93,0.04,400.0,换手100.0%
```

**成本累加逻辑**（两策略一致）:
```python
cost_amt = cost * pos['cash']           # 当日成本(绝对金额)
pos['total_cost'] = pos.get('total_cost', 0) + cost_amt  # 累加
print(f"    累计成本: ¥{pos['total_cost']:,.0f} ({pos['total_cost']/1e6*100:.2f}%)")
```

**日报展示** (`daily_report.py`):
```python
qa_cost = qa.get('total_cost', 0) if qa else 0
style_cost = style.get('total_cost', 0) if style else 0
# 报告模板:
# 累计收益: +6.01%
# 累计成本: ¥820
```

**成本结构对比 (2026-06-29修正后)**:

| 策略 | 成本构成 | 满换手日成本 | 典型日成本 | 年化估算 |
|------|---------|------------|-----------|---------|
| 风格轮动 v4 (ETF) | 万4单边(免印花税) | ¥400 | ¥400 | ~0.56% |
| QA191 (个股) | 卖万7.6 + 买万2.6(印花税仅卖出) | ¥1,020 | ¥905 (35只) | ~5.1% |

ETF 单笔成本是股票的 ~2.5倍低（¥400 vs ¥1,020），日频高换手个股策略的成本是核心约束。详见 `references/trading-costs.md`。

## QA191 降频降噪（2026-06-29）

**问题**: 日频OHLCV因子噪声过大，XGBoost排名日间相关性低→日均换手85%（34只/天）→年化成本~22.5%吃掉大部分alpha。

**修复**: 双管齐下——无需等待效果验证，直接生效：

### 调仓频率: 日频 → 2日频

```python
FREQ = 2  # 每2个交易日调仓

# 交易日计数法——查询daily表中两个日期之间去重后的交易天数
td_count = conn.execute(
    "SELECT COUNT(DISTINCT trade_date) FROM daily WHERE trade_date > ? AND trade_date <= ?",
    (pos['last_date'].replace('-',''), today_str.replace('-',''))
).fetchone()[0]
if td_count < FREQ:
    print(f"距上次调仓仅{td_count}个交易日，跳过 (FREQ={FREQ})")
    sys.exit(0)  # 不更新last_date，不结算，不换仓
```

**关键**: 跳过日**不更新 `last_date`**——若更新会导致第二天又从skip日的last_date计数（永远skip）。不更新则下次从实际结算日计数。

**周末处理**: 交易日计数法天然正确——周五→周一=1天（skip），周五→周二=2天（settle）。

### 因子窗口: [3,5,10,20,40,60] → [5,10,20,40,60,120]

| 改动 | 原因 |
|------|------|
| 去掉 3d | 最噪窗口，日间相关性几乎为零 |
| 加 120d | 长周期动量更稳定，抵抗日间噪音 |

**同步重训**: WINDOWS改变会改变因子列名→模型不兼容→**必须立即重训**。改动同步在 `qa191_paper.py` 和 `qa191_train.py` 两份文件。

### 预期效果

- 换手率: 85% → ~40%（换手减半）
- 年化成本: ~22.5% → ~11%
- 因子稳定性: 所有窗口≥5d，噪音因子被剔除

## 策略升级 Checklist（v1→v2 通用模式）

2026-06-29 QA191 v1→v2 全流程，可作为任何参数变更的模板：

| 步骤 | 操作 | 陷阱 |
|------|------|------|
| 1. 诊断 | 从模拟盘日志识别问题（换手率、成本、收益） | 不要把相关性当因果 |
| 2. 假设 | 提出参数变更方案（如 FREQ=2、WINDOWS 拉长） | 一个变更可能连锁影响多个环节 |
| 3. 回测 | 写独立回测脚本验证新参数，输出 Calmar/夏普/回撤 | 必须用真实费率；FREQ>1时用 price_lookup 算持仓期收益 |
| 4. 同步改 | 训练脚本和生产脚本的**同一参数必须同时改** | 只改一个 = 模型列名对不上 = 生产崩溃 |
| 5. 重训 | 立即运行 `qa191_train.py`，不等周六 cron | 因子窗口变了就必须重训，没有例外 |
| 6. 验证 | 运行生产脚本，确认模型加载、FG计算、选股均正常 | 空仓信号是否正确触发 |
| 7. Cron | 更新 cron 提示词和 DB 拷贝命令 | 新参数需要同步到 cron 描述 |
| 8. 文档 | 更新 Obsidian vault（策略页+体系页）+ 03_量化策略/优化日志 | 三个地方：vault concepts、03_量化策略、log.md |

**一次变更最少碰 6 个文件**：2 个 py（生产+训练）、1 个 pkl（模型）、1 个 cron、3 个 md（知识库）。遗漏任何一处都会导致第二天 cron 静默失败。

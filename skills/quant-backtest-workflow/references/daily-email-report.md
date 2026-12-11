# 量化策略每日邮件报告

通过 Python `smtplib` 发送每日模拟盘汇总到 QQ 邮箱的实现模式。

## QQ 邮箱 SMTP 配置

**前提**：QQ 邮箱需要生成授权码，不是登录密码。
1. 登录 mail.qq.com → 设置 → 账户
2. 开启 SMTP 服务
3. 短信验证后获得 16 位授权码

**SMTP 参数**：
```python
SMTP_SERVER = 'smtp.qq.com'
SMTP_PORT = 587  # STARTTLS
```

## 报告脚本模板（v2 含盯市估算）

由于 open→open 结算模型只在调仓日更新收益，持仓期间 cash 不变。日报必须增加**盯市估算**（MTM）来显示实时浮动收益，避免用户看到"收益好几天不变"。

### MTM 计算

```python
def estimate_mtm(pos, db_path):
    """Read entry_prices, query latest close, compute weighted P&L"""
    holdings = pos.get('holdings', {})
    entry_prices = pos.get('entry_prices', {})
    if not holdings or not entry_prices:
        return None
    
    conn = sqlite3.connect(db_path)
    total_ret = 0.0
    details = []
    for code, weight in holdings.items():
        entry = entry_prices.get(code)
        row = conn.execute(
            "SELECT close FROM daily WHERE ts_code=? ORDER BY trade_date DESC LIMIT 1",
            (code,)
        ).fetchone()
        if not row or not entry: continue
        close = float(row[0])
        ret = (close / entry - 1) * 100
        total_ret += weight * ret / 100
        details.append({'code': code, 'entry': entry, 'close': close, 'ret': ret})
    conn.close()
    return {'total_ret_pct': total_ret * 100, 'details': sorted(details, key=lambda x: x['ret'], reverse=True)}
```

### 报告输出

报告中需同时显示两行：
- **已结算收益**: `(cash / INIT_CAPITAL - 1) * 100` → 上次结算时的确定收益
- **盯市估算**: `已结算% + 持仓浮动%` → 按当天收盘价计算的理论收益
- **持仓明细**: 涨跌前5和后5，带 🟢/🔴 标识

## Cron 部署

```bash
# 18:30 盘后汇总发送
hermes cron create \
  --schedule "30 18 * * 1-5" \
  --prompt "运行每日报告: cd 'E:/HERMES DOC/quant' && python3 模拟盘/daily_report.py" \
  --deliver local
```

## 完整实现

见 `E:\HERMES DOC\quant\模拟盘\daily_report.py`

## FG 恐贪指数公式（风格轮动用）

基于五只宽基 ETF（510300/510050/510500/159949/588000）自建，0-100：

```
FG = (站上20日均线比例% + 涨跌比×50 + 量比×20) / 3
```

- **站线比例**: 5只ETF中有几只站在20日均线之上 → 百分比
- **涨跌比**: 上涨ETF数 / 下跌ETF数 × 50
- **量比**: 5日均量 / 20日均量 × 20

FG < 44 触发空仓。当前 v4 使用 FG=44 作为阈值。

## 持仓 JSON 合约陷阱

**`position.json` 的 `holdings` 字段绝不能为空字典 `{}`。**

日报脚本 `daily_report.py` 依赖 `style['holdings']` 展示 ETF 权重。如果 `holdings` 是 `{}`（空字典），日报的权重行显示为空。

即使空仓（FG < 阈值），也应保存完整的五只 ETF 权重字典（全部为 0.0），不能过滤：

```python
# ✅ 正确 — 始终含全部 ETF key
pos['holdings'] = weights  # {'510300.SH': 0.0, '510050.SH': 0.0, ...}

# ❌ 错误 — 空仓时变成 {}
pos['holdings'] = {c: w for c, w in weights.items() if w > 0}
```

日报脚本需要判断总权重是否 < 0.01 来展示"空仓"状态，而不是靠 dict 是否为空：

```python
total_w = sum(weights.values())
if total_w < 0.01:
    display = f'空仓 (FG={fg_val})'
else:
    display = ' | '.join(f'{name}:{w/total_w*100:.0f}%' for ...)
```

## 三种策略的 position.json 格式差异

日报脚本需要兼容三种不同的持仓格式：

| 策略 | holdings 格式 | entry_prices | 特有字段 | 报告格式 |
|------|-------------|-------------|---------|---------|
| QA191 | 权重（decimal, sum≤1） | ✅ 有 | last_date, fg, history, total_cost | 通用 format_position_section |
| 风格轮动 v4 | 权重（decimal, sum≤1） | ✅ 有 | last_date, fg, history, total_cost, fg_smooth/fg_raw | ETF专用格式（名称映射） |
| Vanguard v3 | **股数**（int, 非权重） | ✅ 有（v2 新增） | last_trade_date, state, macro_ok | **独立格式**（股数×价格=市值） |

**Vanguard v3 格式要点**：
- `holdings` 存的是股数不是权重，计算市值需 `股数 × 最新收盘价`
- 择时信号由 `macro_ok` 控制（CSI300 vs 250日MA），不是 FG
- 空仓时 `state="cash"`，原因注明"CSI300在250日MA下方"
- 持仓时需独立查询每只股票的最新收盘价，无法复用 `estimate_mtm()`（那是按权重算的）
- `vanguard_paper.py` 调仓时写入 `entry_prices`（2026-08-09 新增），用于报告中的个股涨跌幅

## 新策略上线检查清单

当新增一个模拟盘策略（cron job + paper trade script）时，必须同步更新 `daily_report.py`：

- [ ] 确认新策略的 `position.json` 格式（权重制 or 股数制）
- [ ] 在 `daily_report.py` 中添加读取逻辑
- [ ] 根据格式选择报告模板（复用通用格式 or 写独立段）
- [ ] 如果是股数制，需独立写 SQL 查询最新收盘价
- [ ] Cron 状态行加上新策略 ✅
- [ ] 运行 `python3 模拟盘/daily_report.py` 测试输出

**历史教训**：Vanguard v3 模拟盘 cron (`9ee74ee49d5f`) 自 2026-07-29 开始运行，但 `daily_report.py` 直到 2026-08-09 才加入 Vanguard 报告段，期间近两周的邮件报告中缺失该策略。导致用户误以为"策略没有更新"。

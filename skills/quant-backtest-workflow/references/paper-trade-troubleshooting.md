# Paper Trading Troubleshooting

快速诊断模拟盘异常的标准协议。适用场景：用户报告"收益好几天不变""显示有持仓但不赚钱""日报数据不对"等。

## 诊断协议（按顺序执行）

### 1. 检查 position.json 完整性

```bash
cat E:/HERMES DOC/quant/模拟盘/qa191/position.json | python3 -c "
import json,sys; d=json.load(sys.stdin)
print('last_date:', d.get('last_date'))
print('holdings:', len(d.get('holdings',{})))
print('entry_prices:', len(d.get('entry_prices',{})))
print('cash:', d.get('cash'))
print('total_cost:', d.get('total_cost'))
"
```

**症状 → 根因映射：**
- `entry_prices` 缺失但 `holdings` 非空 → 从现金状态转出时 entry_prices 未写入。需回填。
- `holdings` 为空 → 当前空仓，FG 可能低于阈值
- `entry_prices` 与 `holdings` 代码不匹配 → 部分持仓入口价丢失

### 2. 检查 trade_log.csv 最后结算日

```bash
tail -3 E:/HERMES DOC/quant/模拟盘/qa191/trade_log.csv
```

看最后一条记录的 date 和 cum_ret。如果最后结算日是 N 天前，结合步骤 3 判断是否正常。

### 3. 检查 FREQ + 交易日历 → 预期下次结算日

```python
# 从 Tushare trade_cal 获取交易日
# FREQ=2 意味着两次调仓之间至少间隔 2 个交易日
# 加上周末/假期，间隔可能达到 5+ 个日历日
```

**FREQ=2 的典型间隔：**
- 周三调仓 → 周四跳过 → 周五调仓（2 天）
- 周四调仓 → 周五跳过 → 下周一调仓（4 个日历日）
- 周五调仓 → 周六日休息 → 周一跳过 → 周二调仓（4 个日历日）

如果间隔看起来正常（≤5 天），收益不变是设计行为（open→open 结算只在调仓日更新），不是 bug。但如果用户需要每日盯市，需在日报中增加估算收益。

### 4. 检查 Cron 执行状态

```bash
# 在 Hermes 中运行
cronjob action=list
```

查看 QA191 模拟盘 cron（job_id: `204dcd04decd`）的 `last_run_at` 和 `last_status`。
- `last_status: ok` 不代表脚本内部执行成功，只代表 cron 调度器启动了任务
- 如果某天应该运行但没有记录 → cron 可能被跳过（检查其他任务当天是否正常）

### 5. 检查 DB 数据新鲜度

```python
import sqlite3
db = '/tmp/local_kline.db'  # 或原始路径
conn = sqlite3.connect(db)
dates = conn.execute('SELECT DISTINCT trade_date FROM daily ORDER BY trade_date DESC LIMIT 5').fetchall()
print('最新日线:', [d[0] for d in dates])
conn.close()
```

如果最新日线日期 < 今天（交易日），DB 更新 cron 可能未执行。

## 常见问题速查

| 症状 | 根因 | 修复 |
|------|------|------|
| 收益不变 + entry_prices 缺失 | 从现金状态转出时，DB未就绪导致 today_open 为空 | ①回填 entry_prices ②脚本加 DB 就绪检查 |
| 收益 N 天不变，有持仓 | FREQ 间隔内正常行为 | 日报增加盯市估算 |
| 日报显示空仓但实际有持仓 | `history[-1].is_cash` 判断错误 | 检查 FG 值和阈值 |
| Cron 某天未执行 | 调度器静默跳过 | 手动运行一次脚本 |
| position.json 数据错乱 | 并发写入竞争 | 检查是否有多个脚本同时运行 |

## entry_prices 手动回填

```python
import sqlite3, json
BASE = 'E:/HERMES DOC/quant/模拟盘/qa191'
DB = '/tmp/local_kline.db'

with open(f'{BASE}/position.json') as f:
    pos = json.load(f)

codes = list(pos['holdings'].keys())
last_date = pos['last_date']

conn = sqlite3.connect(DB)
today_open = {}
for code in codes:
    row = conn.execute(
        "SELECT open FROM daily WHERE ts_code=? AND trade_date=?",
        (code, last_date.replace('-', ''))
    ).fetchone()
    if row and row[0] and row[0] > 0:
        today_open[code] = float(row[0])
conn.close()

pos['entry_prices'] = today_open
with open(f'{BASE}/position.json', 'w') as f:
    json.dump(pos, f, ensure_ascii=False, indent=2)
print(f'回填 {len(today_open)}/{len(codes)} 只')
```

## Cron 可靠性

QA191 模拟盘 cron 配置：
- job_id: `204dcd04decd`
- schedule: `5 17 * * 1-5`（工作日 17:05）
- 依赖 17:00 的 DB 更新 cron (`9d459648f306`)
- 已知问题：偶尔跳过执行日，需手动检查

## 预防性修复（已合入 qa191_paper.py）

### DB 数据就绪检查
防止 17:05 执行时 DB（17:00 更新）尚未完成导致 `today_open` 为空：
```python
# 等待当日数据入库（至少 100 只股票有数据），最多等 60s
for attempt in range(6):
    cnt = conn.execute("SELECT COUNT(*) FROM daily WHERE trade_date=?", (today,)).fetchone()[0]
    if cnt > 100: break
    time.sleep((attempt+1)*10)
```

### FG 穿越阈值时强制结算
当 FG 从空仓区穿到持仓区（或反之），立即结算，不受 FREQ=2 限制：
```python
was_cash = not pos.get('holdings')  # 上次空仓？
state_switched = (was_cash != is_cash)  # 状态切换？
if state_switched:
    # 强制执行，不检查 FREQ
```
这避免了"周五从空仓转出→周末→周一 FREQ=1 又跳过→周二才结算"（7 天无更新的极端情况）。

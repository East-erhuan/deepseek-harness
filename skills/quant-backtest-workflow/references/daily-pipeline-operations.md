# Daily Pipeline Operations · 每日流水线运维

`pipeline/daily_runner.py` 的已知问题、常见故障和修复方案。

## 架构速览

```
daily_runner.py (cron 入口)
  ├── Step 1: check_data()      → 数据新鲜度检查
  ├── Step 2: update_factors()  → 因子面板计算 (qa191_full_factors)
  ├── Step 3: predict()         → 加载模型 → predict → Top20
  ├── Step 4: check_position()  → FG 恐贪指数 → 多档仓位决策
  └── Step 5: apply_risk()      → HRP 权重优化 + 风控过滤
```

## 已知问题 & 修复

### 0. ⚠️ /tmp 副本滞后 → 信号静默滞后一天（2026-08-25 发现并修复）

**症状**：18:20 `QA191每日信号` cron 生成信号的 `trade_date` 比主库少一天，且 `check_data()` 不报警（`days_behind=1` 在正常分支）。

**根因（cron 时序）**：
- 18:10 本地日线数据库每日更新 → 只更新主库 `E:/HERMES DOC/quant/local_kline.db`
- 18:20 QA191每日信号（daily_runner.py）→ `Store()` 优先读 `/tmp/local_kline.db`，该副本还停留在**昨天 18:22 模拟盘 cp 的旧数据**
- 18:22 QA191每日模拟盘 → 才 `cp` 主库到 /tmp（所以模拟盘本身没错，错的只有信号任务）

**修复**（已应用到 daily_runner.py `run()` 开头）：比较主库与 /tmp 副本的 `MAX(trade_date)`，主库更新则 `shutil.copy2` 同步副本。仅当日期不等时复制，幂等；失败时回退旧副本并告警。

**诊断命令**：
```bash
ls -la /tmp/local_kline.db  # 看 mtime 是否今天
python -c "import sqlite3; c=sqlite3.connect('/tmp/local_kline.db'); print(c.execute('SELECT MAX(trade_date) FROM daily').fetchone()[0])"
```

### 1. 周末数据滞后误报 `DATA_STALE`

**症状**：周一 cron 运行时，`check_data()` 报告 "数据滞后 3 天" 并中止。

**原因**：`days_behind > 1` 用日历日而非交易日判断。周五→周一是 3 个日历日。

**修复** (已应用 2026-07-27)：
```python
# 三层阈值
if days_behind > 3:       # 真故障，中止
    return False
elif days_behind > 1:      # 周末正常滞后，继续但告警
    self.warnings.append(...)
# <=1: 正常
```

### 2. ST 股票穿透选股模型

**症状**：模型 Top20 信号中包含 ST 股（如 000821.SZ ST京机、600678.SH ST金顶）。

**原因**：模型池只按成交额筛选 Top2000，不检查 ST 状态。

**修复方案**：
- 短期：人工审查信号，手动剔除 ST
- 长期：在 `get_stock_pool()` 或 `apply_risk()` 中添加 `stock_st` 表过滤

### 3. HRP 权重计算因 sqlite3 未导入而静默失败

**症状**：日志显示 "HRP失败(name 'sqlite3' is not defined), 回退等权"

**原因**：`daily_runner.py` 顶部没有 `import sqlite3`，但第 194 行 `apply_risk()` 中直接使用了 `sqlite3.connect()`。

**影响**：轻微 — 回退到等权分配，不会中断管线。但浪费了 HRP 优化。

**修复**：在文件顶部添加 `import sqlite3`（待应用）。

### 4. `daily` 表无 `name` 列

**症状**：无法通过 `SELECT name FROM daily` 获取股票名称。

**原因**：`local_kline.db` 的 `daily` 表只存 OHLCV，不存股票元信息。

**获取名称的正确方式**：
- Tushare MCP: `stock_basic(ts_code="688210.SH,...", fields=["ts_code","name","industry"])`
- 本地缓存: 部分项目在 `FLRT/stock_basic.json` 中缓存了 Tushare 的 `stock_basic` 结果

### 5. FG panic 档 100% 仓位是故意的

**症状**：FG=15.5（恐慌区间）但输出 "仓位比例: 100%"，看起来像 bug。

**原因**：`position_sizer.py` v3 反转了 FG 信号。

**数据支撑** (2020-2026, 1378天)：
| FG 区间 | 仓位 | 日均收益 | 胜率 | 逻辑 |
|---------|------|----------|------|------|
| 0~25 | 100% | +0.030% | 53.8% | 恐慌=最佳入场点 |
| 25~44 | 50% | -0.000% | 46.2% | 灰色区间，最差 |
| 44~100 | 100% | 混合 | 混合 | 正常/贪婪满仓 |

**不要修改**：FG 对次日收益 IC=0.01（无预测力），二元空仓逻辑已被证明是反向操作（恐慌空仓 → 错过反弹）。

### 6. stdout 输出被截断（行310 [:500]）

**症状**：运行 `daily_runner.py` 后，终端输出中 signals 列表不完整，最后显示截断的 JSON。

**原因**：`daily_runner.py` 第 310 行人为截断了 stdout 输出：
```python
print(f"\n结果: {json.dumps(result, ensure_ascii=False, indent=2)[:500]}")
```

**正确做法**：永远不要依赖 stdout 读取信号。完整的 20 条信号保存在文件中：
```bash
cat 模拟盘/qa191/today_signal.json | python3 -m json.tool
```
该文件包含完整的 `signals`（每只股票的代码、权重、预测值）和 `weights` 字典。

**读取信号脚本模板**（可在 cron 报告中使用）：
```python
import json
with open('模拟盘/qa191/today_signal.json') as f:
    data = json.load(f)
for code, weight, pred in data['signals']:
    print(f"{code}: 权重={weight:.1%}, 预测={pred:+.4%}")
```

### 7. 本地 DB 无股票元信息（名称/行业）

**症状**：`local_kline.db` 中 `daily` 表只存 OHLCV 数据。`stock_basic` 表不存在于本地 DB。

**获取名称的正确方式**：使用 Tushare MCP `stock_basic` 接口，一次性传入全部 20 个代码：
```
mcp__tushareMcp__stock_basic(
    ts_code="600418.SH,301626.SZ,...",
    fields=["ts_code","name","industry"]
)
```
返回 JSON 数组，可直接 join 到信号列表生成报告。

## 快速故障排查

```bash
# 查看最新数据日期
cd E:/HERMES DOC/quant
python -c "import sqlite3; c=sqlite3.connect('local_kline.db'); print(c.execute('SELECT MAX(trade_date) FROM daily').fetchone()[0])"

# 手动运行
E:/Deepseek Harness Doc/02-量化环境/.venv/Scripts/python.exe pipeline/daily_runner.py

# ⚠️ 永远读文件而非 stdout — stdout 输出被截断到 500 字符
cat 模拟盘/qa191/today_signal.json | python3 -m json.tool

# 查看日志
cat logs/daily_$(date +%Y%m%d).log
```

## 执行环境

- Python venv: `~/.factor-test-venv`
- 工作目录: `E:/HERMES DOC/quant`
- 模型路径: `模拟盘/qa191/model.pkl`
- 信号输出: `模拟盘/qa191/today_signal.json`
- 日志输出: `logs/daily_YYYYMMDD.log`

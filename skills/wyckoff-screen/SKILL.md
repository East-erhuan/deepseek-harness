---
name: wyckoff-screen
description: 全市场威科夫阶段选股。读本地SQLite数据库(前复权价)，排除ST/退市/北交所/市值<10亿/股价<2元，按威科夫四阶段分类，生成按"吸筹末期>拉升早期>吸筹中期>吸筹早期>其他"排序的HTML选股报告。触发：全市场选股、威科夫扫全A、找吸筹末期/即将突破的票。
---

# 全市场威科夫阶段选股

从全 A 股中筛选出处于威科夫"吸筹末期（即将突破）/拉升早期/吸筹中早期"等机会区的股票，生成排序后的 HTML 报告。

## 触发场景

- "全市场选股" / "按威科夫扫一遍全A" / "找即将突破的票"
- "把全A按威科夫阶段分类，机会股排前面"

## 依赖与数据

- Python: `E:/Deepseek Harness Doc/02-量化环境/.venv/Scripts/python.exe`（tushare/pandas 已装）
- Tushare token: 环境变量 `TUSHARE_TOKEN`，或 `~/.tushare_token` 文件
- **数据源：本地 SQLite 数据库 `local_kline.db`**（`E:/HERMES DOC/quant/`，2019 至今全A日线约 500 万行 + adj_factor 复权因子表）

## 价格口径（重要）

**全流程使用前复权价**：从 local_kline.db 的 daily + adj_factor 两表计算，`qfq = 原价 × 当日adj_factor / 最新adj_factor`，OHLC 全部转换。

- 除权缺口不再干扰威科夫区间/高低点判断（不复权会把除权跳空误判成"假下跌"，压低区间低点、高估回撤）
- 报告"现价"= 最新交易日 ratio=1，即除权收盘价，与 daily_basic 筛选口径一致
- 注意：前复权后历史极值点位置可能变化（大比例送转股尤甚），验证时不能"原始最低×当日ratio"，要整条曲线重算再取 min

## 用法

```bash
# 从 local_kline.db 读数据（前复权）→ 分类 → 生成HTML（全程约 1 分钟）
E:/Deepseek Harness Doc/02-量化环境/.venv/Scripts/python.exe scripts/run.py

# 指定基准日
E:/Deepseek Harness Doc/02-量化环境/.venv/Scripts/python.exe scripts/run.py --date 20260820

# 指定输出目录（默认 E:\HERMES DOC\01_投资分析\）
E:/Deepseek Harness Doc/02-量化环境/.venv/Scripts/python.exe scripts/run.py --out "E:/HERMES DOC/01_投资分析/"

# 指定数据库路径
E:/Deepseek Harness Doc/02-量化环境/.venv/Scripts/python.exe scripts/run.py --db "E:/HERMES DOC/quant/local_kline.db"

# 不用库，重新拉全市场到 /tmp 缓存（fallback，约 9 分钟）
E:/Deepseek Harness Doc/02-量化环境/.venv/Scripts/python.exe scripts/run.py --fetch
```

## 数据更新（复用现有 quant 库）

`local_kline.db` 由 `E:/HERMES DOC/quant/local_db.py` 维护：

```bash
cd "E:/HERMES DOC/quant"
E:/Deepseek Harness Doc/02-量化环境/.venv/Scripts/python.exe local_db.py update    # 增量更新 daily + adj_factor + etf_daily
E:/Deepseek Harness Doc/02-量化环境/.venv/Scripts/python.exe local_db.py status    # 查看统计
```

**定期更新流程**：先 `local_db.py update` 增量拉最新交易日（含复权因子）→ 再 `run.py` 重跑选股。两者解耦，可分别定时。

## 筛选口径

排除条件（基于基准日收盘）：
1. ST / 退市（名称含 ST|退）
2. 北交所（ts_code 以 .BJ 结尾）
3. 总市值 < 10 亿人民币（total_mv 单位万元，阈值 100000）
4. 股价 < 2 元

## 排序优先级（用户指定，固定）

吸筹末期 > 拉升早期 > 吸筹中期 > 吸筹早期 > 其他

其中"其他"按风险从低到高：拉升中期 > 拉升末期 > 派发早期 > 派发中期 > 派发晚期 > 下跌反弹 > 下跌末期 > 下跌初期 > 下跌中继。

## 阶段判定逻辑（关键，已实测校准）

### 第一步：长周期结构判断（最重要的陷阱）

**先算"从历史最低涨幅"判断长牛股（需足够长的历史数据，库内 2019 至今足够）。**

- 从历史最低涨幅 > 100% = 长牛股 → 高位回撤归"下跌初期/拉升末期/派发"，**绝不可能"吸筹"**
- 只有非长牛股（涨幅 < 100%）才可能处于吸筹/底部结构

【陷阱】数据窗口太短是最大坑：只拉 250 日会把"涨了 7 倍的票回撤 40%"误判成"吸筹早期"。华虹宏力案例：从最低涨 776% 回撤 43% 仍是历史高位，不是吸筹。

### 第二步：回撤深度 + 低位停留时间 + 区间位置

非长牛股内：
- 深回撤（距最高 < -35%）+ 低位横盘 ≥20 日（1个月）才可能是吸筹
  - 区间位置 ≥55% = 吸筹末期（价格上攻到区间上沿，即将突破/SOS前夜）
  - 区间位置 35-55% = 吸筹中期（区间中部震荡）
  - 区间位置 <35% = 吸筹早期（区间下部）
- 低位时间 <20 日 = 下跌末期（刚见底，待确认，不是吸筹）
- 历史 SOW 破位后的反弹 = 下跌反弹（LPSY 候选/逃命位），不是健康拉升

## 输出

- HTML 报告：机会区（吸筹末期/拉升早期/吸筹中早期）绿色分组置顶，含代码/名称/行业/现价/长周期区间涨幅/威科夫证据
- result.json：全量分类结果（供后续处理）

## 与 wyckoff-stage-classifier 的关系

- `wyckoff-stage-classifier`：输入指定代码列表，逐只标注阶段（单票/小批量深挖）
- `wyckoff-screen`：全市场海选，端到端产出 HTML 选股报告（本技能）

两者共用同一套阶段判定逻辑。海选后对感兴趣的票，用 wyckoff-stage-classifier 或 wyckoff-vpa 单票深挖。

## 注意事项

1. 阶段标签是"倾向性判断"而非结论，吸筹末期需 SOS 放量突破确认
2. 吸筹末期多为超跌修复型（距历史高点仍 -35%~-50%），不是新高突破型，注意区分
3. 全流程纯 Python，零 LLM token，无需等 DeepSeek 便宜时段
4. 数据库持久化在 E 盘，定期 update 即可保持最新

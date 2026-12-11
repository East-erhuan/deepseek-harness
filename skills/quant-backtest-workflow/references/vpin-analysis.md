# VPIN 信息风险分析 · 概念验证

> 2026-07-22 | 基于 yt-feng/VPIN + 郑振龙&杨伟(2009)修正PIN论文

## 背景

VPIN (Volume-Synchronized Probability of Informed Trading) 是 Easley, López de Prado & O'Hara (2012) 提出的市场微观结构指标，用于实时度量"知情交易概率"。

**与现有 FG 恐贪指数的互补性**：FG 度量市场情绪方向，VPIN 度量"有多少交易是由知情者驱动的"。FG 低 + VPIN 高 = 恐慌中知情者在出货 → 更强烈的空仓信号。

## Tushare 数据获取

使用 `stk_mins` 接口拉取 1 分钟 K 线数据：

```python
pro.stk_mins(ts_code='000300.SH', freq='1min', start_date='2024-01-15 09:00:00', end_date='2024-02-05 15:00:00')
```

**⚠️ 关键限制**：
- `stk_mins` 限流：**1次/分钟** 和 **1次/小时**（双层限流）
- 每次调用建议拉取不超过 2 周数据（超过可能触发限流更严格）
- MCP 工具和直接 API 共享同一限流配额
- 解决方案：逐月拉取，月间 sleep 65 秒；或使用 MCP 工具单次拉取窗口期数据
- 如果想做完整历史回测，需要 cron 分批执行（每天拉一段）

## VPIN 算法

```
N_BUCKETS = 50  # 每日成交量分成 50 个等量桶
VBS = 日成交量 / 50

逐分钟填充每个 bucket：
  当 bucket 成交量 > VBS 时 → bucket 完成
  计算：x = v_i × Φ(δp_i / σ)
     v_i: bucket 实际成交量
     δp_i: bucket 内最高价 - 最低价
     Φ: 标准正态 CDF
     σ: 全局价格波动率

  Bucket VPIN = |2x - VBS| / VBS

日 VPIN = 当日所有 bucket VPIN 的均值
```

**直觉**：如果一笔交易没有信息含量，价格不应该大幅波动。在一个 volume bucket 里价格剧烈摆动 → 有人在用信息优势交易 → VPIN 升高。

## 概念验证结果 (2024年1月15-19日)

沪深300暴跌初期，VPIN 全部超过 0.5 高危线：

| 日期 | 沪深300 | VPIN | 解读 |
|------|---------|------|------|
| 1/15 | 3281 | 0.753 | 暴跌前一天，VPIN已高位 |
| 1/16 | 3301 | 0.736 | 小幅反弹，VPIN微降 |
| 1/17 | 3229 | 0.746 | 大跌-2.2% |
| 1/18 | 3275 | 0.718 | 超跌反弹，VPIN下降 |
| 1/19 | 3270 | 0.742 | 反弹后VPIN再升 |

**发现**：
- 5 天全部 > 0.5，准确捕捉到"知情交易活跃"状态
- 反弹日 VPIN 下降 → 反弹缺乏信息支撑
- 日内 bucket 级最大 VPIN 达到 2.064（极端异常值）

## 局限与下一步

- 5 天窗口太短，无法观察 VPIN 从平静到飙升的转折
- 需要对比平静期（如 2024 年 3-4 月震荡）来确认基准水平
- 1 分钟 K 线是降级替代——原始 VPIN 论文用逐笔成交数据
- 建议：设 cron 每天拉一次分钟数据，积累 3 个月后做完整回测

## 对现有策略的潜在应用

| 场景 | 如何用 |
|------|--------|
| FG 风控增强 | VPIN 飙升 + FG 中性 → 降仓 |
| QA191 个股筛选 | VPIN 高 → 降低权重（信息不对称大） |
| 风格轮动 | 板块 VPIN 差异 → 判断资金流向 |

## 参考资料

- Easley, D., López de Prado, M.M. and O'Hara, M., 2012. Flow toxicity and liquidity in a high-frequency world. Review of Financial Studies.
- 郑振龙, 杨伟, 2009. 基于修正的PIN模型的股票信息风险测度研究.
- yt-feng/VPIN (GitHub): 基于 Wind 分钟数据的 VPIN 实现
- 代码: `quant/FLRT/vpin_concept.py`

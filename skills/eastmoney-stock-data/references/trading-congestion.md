# A股交易拥挤度计算方法

## 定义

**交易拥挤度** = 前5%成交额个股的成交额合计 ÷ 全市场总成交额

机构通常采用**四周移动平均**来平滑单日波动。本文档记录的是单日原始值计算方法。

## 计算步骤

### 1. 获取全市场总成交额

推荐腾讯财经API（最稳定）：

```python
import re, subprocess

def get_total_amount():
    url = "https://qt.gtimg.cn/q=sh000001,sz399001"
    raw = subprocess.run(['curl', '-sL', '--max-time', '10', url],
                         capture_output=True).stdout.decode('gbk')
    total_yi = 0
    for line in raw.strip().split('\n'):
        parts = line.split('~')
        if len(parts) > 37:
            total_yi += float(parts[37]) / 1e4  # 万元→亿
    return total_yi
```

### 2. 获取全市场个股成交额排序

使用新浪财经API（见eastmoney-stock-data SKILL.md），按 `amount` 降序分页获取。总股数约9930只，前5% ≈ 497只，需取7页（7×80=560只）。

### 3. 计算拥挤度

```python
stocks = get_stocks_by_amount(pages=7)  # 见新浪API模板
total_amount = get_total_amount()

top_5pct_n = int(len(stocks) * 0.05)  # 约497只
top_5pct_amount = sum(s['amount'] for s in stocks[:top_5pct_n])

congestion = (top_5pct_amount / (total_amount * 1e8)) * 100  # 百分比
```

### 4. 对比警戒线

- **45%**：历史公认警戒线
- **45-50%**：高度拥挤，注意风险
- **50%+**：极端拥挤，历史上多次对应市场调整

## 注意事项

1. **单日 vs 四周MA**：单日计算值波动大（如62.5%），机构报告的46%级别通常指四周MA。
2. **成交量 vs 成交额**：应以成交额（amount/金额）为准，成交量（volume/股数）受股价影响。
3. **停牌股处理**：停牌股成交额为0或'-'，新浪API不会返回停牌股（不在排序列表中），无需特殊处理。
4. **数据时效**：收盘后可获取当天完整数据。盘中数据仅反映当前时刻。

## 历史参考点

| 时间 | 事件 | 拥挤度信号 |
|------|------|-----------|
| 2015年6月 | 杠杆牛见顶5178 | 两市成交突破2万亿，互联网+极端拥挤 |
| 2021年2月 | 核心资产抱团瓦解 | 茅指数、宁组合极度拥挤 |
| 2024年10月8日 | 政策脉冲牛 | 单日成交3.45万亿历史极值 |
| 2026年5月29日 | AI赛道拥挤 | 拥挤度46.5%（四周MA），盘中49.4% |
| 2026年6月4日 | 持续拥挤 | 单日拥挤度62.5% |

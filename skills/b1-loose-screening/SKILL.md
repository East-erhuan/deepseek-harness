---
name: b1-loose-screening
description: "宽松版B1量价选股策略：放量≥2x（原3x），位阶≤80%（原65%），波段涨幅≤150%（原100%）。适用于单边上涨市。"
version: 1.0.0
author: Hermes Agent
metadata:
  hermes:
    tags: [stock, A股, screening, B1, loose, volume-price]
    related_skills: [stock-screening-b1, b1-screening-workflow]
---

# 宽松版 B1 选股策略

B1 策略的参数调整版，适用于单边上涨或强势市场环境。

## 参数对比

| 规则 | 标准版 B1 | 宽松版 B1 |
|------|----------|----------|
| 股价位阶（120日） | ≤ 65% | ≤ 80% |
| 放量倍率 | ≥ 3x | ≥ 2x |
| 波段涨幅上限 | ≤ 100% | ≤ 150% |
| 缩量比 | < 60% | < 60%（不变） |
| 不跌破起涨点 | ✅ | ✅（不变） |

## 调整理由

1. **放量倍率降至2x**：A股整体成交量呈上升趋势，3x门槛在市场活跃期筛掉太多标的
2. **位阶放宽至80%**：允许股价在上升趋势中仍有参与空间
3. **波段涨幅提至150%**：适应强势股的中期上涨行情

## 使用方法

与标准版 B1 工作流完全相同（见 `b1-screening-workflow`），仅将算法中的阈值替换为上述宽松参数。

```python
# 关键阈值调整
surge_threshold = vol_median * 2  # 原 * 3
if pos_pct > 0.80: return None    # 原 0.65
if wave_rise > 150: return None   # 原 100
```

## 评分公式（不变）

```python
score = (
    min(vol_ratio / 10, 1.0) * 30 +   # 放量强度
    (1.0 - shrink) * 25 +              # 缩量充分度
    max(0, 1.0 - abs(pullback_pct - 20) / 20) * 20 +  # 回调幅度(最优20%)
    (1.0 - pos_pct) * 15 +             # 位置优势
    max(0, 1.0 - wave_rise / 150) * 10 # 波段涨幅空间
)
```

## 验证清单

- [ ] 放量倍率 ≥ 2x
- [ ] 股价位阶 ≤ 80%
- [ ] 波段涨幅 ≤ 150%
- [ ] 回调缩量 < 60%
- [ ] 未跌破起涨点（≥ 起涨点 × 0.95）
- [ ] 排除 ST/*ST/北交所/次新股

---
name: kronos-prediction
description: Set up and use Kronos financial K-line prediction models (mini/small/base) for A-share forecasting, batch comparison, and quant strategy signal generation.
category: investing
---

# Kronos K线预测模型

Kronos 是首个开源金融K线基础模型（AAAI 2026），用自回归 Transformer 预测 OHLCV 走势。
适用场景：A股日线预测、批量对比、作为量化策略辅助信号。

## 模型变体

| 变体 | 参数 | context | tokenizer | 显存 | 适用 |
|------|------|---------|-----------|------|------|
| mini | 4.1M | 2048 | Kronos-Tokenizer-2k | ~94MB | 高波动、需长历史 |
| small | 24.7M | 512 | Kronos-Tokenizer-base | ~109MB | 银行、稳定蓝筹 |
| base | 102.3M | 512 | Kronos-Tokenizer-base | ~400MB | 大盘股 |

**注意：tokenizer 不通用！mini 用 2k 版本，small/base 用 base 版本。**

## 环境

- Venv: `~/.quant-dl-venv` (torch 2.5.1+cu121, CUDA 12.1)
- GPU: RTX 3060 Laptop 6GB
- 代码路径: `C:/Users/24128/Kronos/`

## 快速使用

```bash
cd C:/Users/24128/Kronos

# 下载模型
E:/Deepseek Harness Doc/02-量化环境/.venv/Scripts/python.exe kronos_mini_config.py --model small --download

# 单股预测
E:/Deepseek Harness Doc/02-量化环境/.venv/Scripts/python.exe kronos_mini_config.py --model small --test --symbol 000001.SZ

# 批量对比（见 references/batch_compare_template.py 模板）
```

## 适用范围（基于41只A股实测）

| 类别 | MAE | 方向准确率 | 可用性 |
|------|-----|-----------|--------|
| 银行 | ~3.7% | 55% | ✅ 可用 |
| 券商/保险 | ~8% | 48% | ⚠️ 勉强 |
| 化工能源 | ~15% | 53% | ⚠️ 分化大 |
| 半导体/科创 | ~34% | 50% | ❌ 不可用 |

**结论：Kronos 只对大盘、高流动性、低波动蓝筹有效。银行是唯一有实战价值的板块。**

## 常见坑

1. **tokenizer 和模型不匹配** — mini 必须用 `Kronos-Tokenizer-2k`，small/base 用 `Kronos-Tokenizer-base`
2. **predict() 返回的 DataFrame 以 y_timestamp 为 index** — 与切片数据做运算前需 `.reset_index(drop=True)` 或转 `.values`，否则 pandas 报 "Can only compare identically-labeled Series objects"
3. **方向准确率不可靠** — 41只平均 51%，和抛硬币无异
4. **自回归误差累积** — 前10步 <5%，30步后 >20%
5. **看涨偏误** — 横盘历史数据上倾向预测平滑上行

## 批量对比工作流

参考 `references/batch_compare_template.py`。核心模式：
1. 预加载两个模型到 GPU
2. 循环 Tushare 获取数据 → 两个模型分别 predict
3. 计算 MAE/RMSE/方向准确率
4. 按类别汇总 → CSV 报告
5. 生成对比 K 线图（历史 + 两模型预测 + 实际）

## 绘图规范

K线图用 matplotlib 手绘（不用 mplfinance）。图上元素：
- 绿色蜡烛 = 历史，橙色 = small预测，紫色 = mini预测，蓝色虚线 = 实际收盘
- 下方误差曲线子图，标注 MAE 参考线
- 标题包含 MAE/RMSE/方向准确率
- 输出到 `E:\HERMES DOC\01_投资分析\`

---
name: kronos-financial-model
description: Kronos金融K线基础模型 — GPU环境配置、模型选择(small/mini/base)、A股预测、批量对比、适用性评估。
version: 2.0.0
metadata:
  hermes:
    tags: [investing, kronos, prediction, A-stock, GPU]
    category: investing
---

# Kronos: Financial K-Line Foundation Model

Kronos 是首个金融 K 线开源基础模型（AAAI 2026），自回归 Transformer 对 OHLCV 做离散 token 化后预测。本技能覆盖 GPU 环境配置、模型选择、批量预测和 A 股适用性评估。

## 触发条件
- 用户要求用 Kronos 预测股票走势
- 用户提及 Kronos-mini/small/base 模型
- 用户要求批量对比 Kronos 模型表现
- 用户想了解 Kronos 在 A 股的适用范围

## 环境

- **Venv**: `~/.quant-dl-venv`（Python 3.11, PyTorch 2.5.1+cu121）
- **GPU**: NVIDIA RTX 3060 Laptop 6GB，CUDA 12.1
- **代码路径**: `C:/Users/24128/Kronos/`
- **数据源**: Tushare（token 在环境变量 `TUSHARE_TOKEN`）
- **输出**: `E:\HERMES DOC\01_投资分析\` + `Kronos/outputs/`

## 模型变体

| 变体 | 参数 | 层数 | d_model | Context | Tokenizer | 显存 | 速度(GPU) | 适用 |
|------|------|------|---------|---------|-----------|------|-----------|------|
| mini | 4.1M | 4 | 256 | 2048 | Tokenizer-2k | ~94MB | ~120 it/s | 高波动、长周期 |
| small | 24.7M | 8 | 512 | 512 | Tokenizer-base | ~109MB | ~55 it/s | 平稳蓝筹、短周期 |
| base | 102.3M | ? | ? | 512 | Tokenizer-base | ~400MB(估) | 未测 | 未测试 |

⚠️ **mini 和 small 的 tokenizer 不通用**，必须配套使用。加载错误 tokenizer 会产生静默垃圾输出。

## 快速使用

```bash
cd C:/Users/24128/Kronos
VENV=E:/Deepseek Harness Doc/02-量化环境/.venv/Scripts/python.exe

# 首次下载
$VENV kronos_mini_config.py --model small --download

# 单股预测（默认 small，GPU 自动）
$VENV kronos_mini_config.py --model small --test --symbol 000001.SZ --lookback 300 --pred_len 60

# 切换 mini
$VENV kronos_mini_config.py --model mini --test --symbol 601601.SH
```

### Python API

```python
import sys; sys.path.insert(0, 'C:/Users/24128/Kronos')
from model import Kronos, KronosTokenizer, KronosPredictor

# small/base
tokenizer = KronosTokenizer.from_pretrained("NeoQuasar/Kronos-Tokenizer-base")
model = Kronos.from_pretrained("NeoQuasar/Kronos-small")
predictor = KronosPredictor(model, tokenizer, device="cuda:0", max_context=512)

# mini
tokenizer = KronosTokenizer.from_pretrained("NeoQuasar/Kronos-Tokenizer-2k")
model = Kronos.from_pretrained("NeoQuasar/Kronos-mini")
predictor = KronosPredictor(model, tokenizer, device="cuda:0", max_context=2048)

pred = predictor.predict(df=x_df, x_timestamp=x_ts, y_timestamp=y_ts,
                         pred_len=60, T=1.0, top_p=0.9, sample_count=3)
```

## 批量对比

`batch_compare.py` 一次跑多只股票，每个用两个模型预测：

```bash
$VENV batch_compare.py
```

输出：
- `outputs/batch/comparison_report.csv` — MAE/RMSE/方向准确率
- `outputs/batch/{code}_compare.png` — K线叠加 + 误差曲线
- `E:\HERMES DOC\01_投资分析\kronos_对比_{名称}_{code}.png`

修改 `STOCKS` 列表换池，`LOOKBACK`/`PRED_LEN` 调参数。

## A 股适用性（基于 41 只实测 — 两批合并）

### ✅ 可用（MAE < 10%，15 只）
**银行**: 工商(2.8%)、农业(3.2%)、招商(3.8%)、平安(4.7%)
**电池**: 宁德时代(2.5%)
**券商**: 中信(5.1%)、华泰(5.9%)
**保险**: 新华(4.3%)、人寿(4.1%)
**电子**: 工业富联(5.5%)、寒武纪(7.7%)
**化工**: 卫星化学(5.3%)、万华(4.3%)

### ⚠️ 勉强（MAE 10-20%）
贵州茅台(12%)、中国石油(12%)、煤炭股(10-20%)、中国人保(11%)

### ❌ 不可用（MAE > 30%）
科创板半导体：天岳(40%+)、兆易(40-52%)、华虹(47-56%)
光模块/机器人：中际旭创(25-56%)、绿的谐波(30-47%)
黄金：山东黄金(16-36%)

### 银行是唯一的实战价值板块
银行股 MAE 平均 3.7%，方向准确率 55%，是唯一所有品种都在 5% 以内的板块。

### 核心规律
1. **small 好于平稳蓝筹**（512 context 够，参数多捕捉规律）
2. **mini 好于高波动标的**（2048 context 看更长周期，参数少不偏执）
3. **方向准确率 ~50%** — 不能用于方向判断
4. **适用排序**: 银行 >> 券商/保险 > 电池/电子 > 化工 > 白酒/石油 > 煤炭 ≫ 半导体/光模块
5. Kronos 纯技术面，**无法预测政策/资金面突变**
6. **银行是 Kronos 的甜点区** — 大盘、高流动性、低波动、走势有规律

### 两批汇总
- Kronos-small: avg MAE=18.4%, 方向=52%, 胜 19/41 只
- Kronos-mini: avg MAE=16.1%, 方向=51%, 胜 22/41 只

详细对比数据见 `references/batch-results-20260727.md`

## 依赖

torch>=2.0.0(CUDA), einops==0.8.1, huggingface_hub==0.33.1, safetensors==0.6.2, tushare, pandas, numpy, matplotlib, tqdm

## 论文

Kronos: arXiv 2508.02739 (AAAI 2026) | https://github.com/shiyu-coder/Kronos

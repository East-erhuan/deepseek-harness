---
name: kronos-model
description: Use Kronos financial K-line foundation model (mini/small/base) for A-share stock price prediction — setup, model selection, prediction, and K-line visualization.
---

# Kronos Financial K-line Prediction Model

Kronos is a decoder-only foundation model for financial candlestick (K-line) sequences. Uses hierarchical discrete tokenization + autoregressive Transformer. Repo: `https://github.com/shiyu-coder/Kronos.git`, local: `C:/Users/24128/Kronos/`.

## Environment

- **Venv**: `~/.quant-dl-venv` (Python 3.11, PyTorch 2.5.1+cu121)
- **GPU**: RTX 3060 Laptop 6GB (full CUDA 12.1)
- **Dependencies**: torch, einops, huggingface_hub, safetensors, tqdm, pandas, numpy, tushare, matplotlib

## Model Variants

| Model | Params | Context | Tokenizer | Best For |
|-------|--------|---------|-----------|----------|
| mini | 4.1M | 2048 | Kronos-Tokenizer-2k | Volatile stocks, long history needed |
| small | 24.7M | 512 | Kronos-Tokenizer-base | Stable blue chips, short patterns |
| base | 102.3M | 512 | Kronos-Tokenizer-base | (not tested yet) |

**Key finding**: Don't assume small > mini. mini's 2048 context wins on volatile stocks (保险), small's 8 layers win on stable stocks (银行). Always test both on a new stock type.

## Quick Start

```bash
cd C:/Users/24128/Kronos

# Download model (first time only)
E:/Deepseek Harness Doc/02-量化环境/.venv/Scripts/python.exe kronos_mini_config.py --model small --download

# Predict a stock
E:/Deepseek Harness Doc/02-量化环境/.venv/Scripts/python.exe kronos_mini_config.py --model small --test --symbol 601601.SH --lookback 300 --pred_len 60
```

## Configuration Script

`kronos_mini_config.py` supports `--model` (mini|small|base), `--download`, `--test`, `--symbol`, `--lookback`, `--pred_len`.

The script auto-detects GPU and shows VRAM usage.

## K-line Visualization

Use `plot_compare.py` for side-by-side model comparison with K-line overlay + error curves:

```bash
E:/Deepseek Harness Doc/02-量化环境/.venv/Scripts/python.exe plot_compare.py
```

Outputs to `outputs/kronos_601601_compare.png` and copies to `E:\HERMES DOC\01_投资分析\`.

## Tushare Integration

Uses `TUSHARE_TOKEN` env var. Token is pre-configured in the user's shell. Data via `pro.daily()` — standard OHLCV + amount.

## Pitfalls

1. **Tokenizer mismatch is silent**: mini uses Tokenizer-2k, small/base use Tokenizer-base. Loading wrong tokenizer won't error but produces garbage.
2. **Context truncation**: KronosPredictor auto-truncates if input > max_context, but you lose information. For 400+ lookback, prefer mini (2048 context).
3. **Autoregressive drift**: Predictions diverge exponentially. First 15 steps usually reasonable, after 30+ steps error compounds severely.
4. **Model bias toward smooth trends**: Kronos predicts smooth continuations — it cannot foresee policy shocks, earnings surprises, or sudden sector rotations.
5. **CSV output loses date index**: `to_csv(index=False)` drops the date column. Always re-attach `y_timestamp` as a column before saving.

## Performance Benchmarks (601601 中国太保, 60-step prediction)

| Metric | small | mini |
|--------|-------|------|
| MAE | 16.04% | 9.98% |
| RMSE | 18.89% | 11.15% |
| Direction | 45.8% | 52.5% |
| Speed | ~56 it/s | ~124 it/s |
| VRAM | ~109 MB | ~94 MB |

## References

- `references/601601-comparison.md` — Detailed comparison results for 中国太保
- `references/000001-baseline.md` — Baseline results for 平安银行 (coming)

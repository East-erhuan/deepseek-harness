---
name: kronos-kline-model
description: Set up and use Kronos (K-line foundation model) for A-share price prediction — model variants, GPU acceleration, Tushare data integration.
category: investing
triggers:
  - User asks about Kronos, Kronos-mini, Kronos-small, Kronos-base
  - User wants K-line / candlestick prediction model
  - User asks to set up financial time-series foundation model
  - User mentions "Kronos-Tokenizer" or "NeoQuasar" models
---

# Kronos K-line Foundation Model

Kronos is an open-source foundation model for financial K-line (OHLCV) prediction, trained on 45+ global exchanges.
It uses a two-stage architecture: a specialized tokenizer quantizes K-line data into discrete tokens, then an autoregressive Transformer predicts future tokens.

## Model Variants

| Model | Params | Tokenizer | Context | HuggingFace |
|-------|--------|-----------|---------|-------------|
| mini  | 4.1M   | Kronos-Tokenizer-**2k** | 2048 | NeoQuasar/Kronos-mini |
| small | 24.7M  | Kronos-Tokenizer-**base** | 512 | NeoQuasar/Kronos-small |
| base  | 102.3M | Kronos-Tokenizer-**base** | 512 | NeoQuasar/Kronos-base |

**CRITICAL**: mini uses Tokenizer-2k; small and base use Tokenizer-base. Wrong tokenizer → silent errors or crashes.

## Environment

Repo: `https://github.com/shiyu-coder/Kronos.git` (cloned to `C:/Users/24128/Kronos/`)

Python venv: `~/.quant-dl-venv` (Python 3.11, torch 2.5.1+cu121)

Key deps: `torch>=2.0.0`, `einops==0.8.1`, `huggingface_hub==0.33.1`, `safetensors==0.6.2`, `tushare`

GPU: RTX 3060 Laptop 6GB — VRAM usage is negligible (~100 MB for small model).

## Setup Steps

1. Clone the repo: `git clone https://github.com/shiyu-coder/Kronos.git`
2. Install deps: `pip install -r requirements.txt tushare`
3. For GPU: ensure CUDA torch is installed:
   ```bash
   pip install --force-reinstall torch --index-url https://download.pytorch.org/whl/cu121
   ```
   (Use `--force-reinstall` because same-version CPU torch won't auto-upgrade to CUDA.)

4. Verify GPU: `python -c "import torch; print(torch.cuda.is_available())"`

## Usage

The config script at `Kronos/kronos_mini_config.py` supports all three model variants:

```bash
cd C:/Users/24128/Kronos

# Download model (downloads + shows VRAM usage)
E:/Deepseek Harness Doc/02-量化环境/.venv/Scripts/python.exe kronos_mini_config.py --model small --download

# Predict A-share (uses Tushare, requires TUSHARE_TOKEN env var)
E:/Deepseek Harness Doc/02-量化环境/.venv/Scripts/python.exe kronos_mini_config.py --model small --test --symbol 000001.SZ

# Custom lookback/prediction length
E:/Deepseek Harness Doc/02-量化环境/.venv/Scripts/python.exe kronos_mini_config.py --model small --test --symbol 600519.SH --lookback 500 --pred_len 20
```

## API Pattern (from Python)

```python
from model import Kronos, KronosTokenizer, KronosPredictor

# Load
tokenizer = KronosTokenizer.from_pretrained("NeoQuasar/Kronos-Tokenizer-base")  # small/base
model = Kronos.from_pretrained("NeoQuasar/Kronos-small")
predictor = KronosPredictor(model, tokenizer, device="cuda:0", max_context=512)

# Predict — requires DataFrame with columns: open, high, low, close (+ optional volume, amount)
pred_df = predictor.predict(
    df=x_df,               # historical OHLCV
    x_timestamp=x_ts,      # historical timestamps
    y_timestamp=y_ts,      # future timestamps to predict
    pred_len=60,
    T=1.0, top_p=0.9, sample_count=3
)
# Returns DataFrame with predicted open/high/low/close/volume/amount
```

## Performance Benchmarks (平安银行 000001.SZ, 60-day prediction)

| Metric | mini (CPU) | small (GPU) |
|--------|-----------|-------------|
| MAE | 7.20% | 4.67% |
| RMSE | 8.45% | 5.89% |
| Direction accuracy | 54.2% | 61.0% |
| Speed | ~12 it/s | ~47 it/s (peak) |
| VRAM | N/A | ~109 MB |

## Pitfalls

- **Tokenizer mismatch**: Using Tokenizer-2k with small/base or vice versa will fail silently or produce garbage.
- **CPU torch won't upgrade**: If you have torch 2.x+cpu, `pip install torch --index-url cu121` won't replace it because version numbers match. Use `--force-reinstall`.
- **Tushare token**: `TUSHARE_TOKEN` env var must be set for `--test` mode. The script also checks `~/.tushare_token` and `E:/HERMES DOC/03_量化策略/tushare_token.txt`.
- **max_context limits**: small/base max_context=512. Input data length must not exceed this (predictor auto-truncates, but longer is not better).
- **Autoregressive drift**: Predictions drift upward over longer horizons (>30 days). Short-term predictions (5-20 days) are more reliable.
- **Venv creation blocked**: WSL environment has externally-managed Python. Use the existing `~/.quant-dl-venv` rather than creating new venvs.

## Next Steps After Setup

1. **Finetuning**: Repo includes `finetune/` directory for Qlib-based A-share fine-tuning + backtesting
2. **Batch prediction**: Use `predictor.predict_batch()` for multi-stock parallel inference
3. **Multi-frequency**: Try 5min/30min data (requires Tushare minute-level permission, 2000+ points)
4. **Signal integration**: Use Kronos predictions as alpha factors in QA191 or style-rotation strategies

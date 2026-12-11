# Kronos Model Config Script

This is the reference script from `C:/Users/24128/Kronos/kronos_mini_config.py`.
It supports downloading and testing all three Kronos model variants (mini/small/base)
with Tushare data on GPU or CPU.

## Requirements
- Python 3.11+ with torch>=2.0.0 (CUDA recommended)
- `tushare` package + `TUSHARE_TOKEN` env var
- Repo cloned at `C:/Users/24128/Kronos/`

## Quick Start
```bash
cd C:/Users/24128/Kronos
E:/Deepseek Harness Doc/02-量化环境/.venv/Scripts/python.exe kronos_mini_config.py --model small --download
E:/Deepseek Harness Doc/02-量化环境/.venv/Scripts/python.exe kronos_mini_config.py --model small --test --symbol 000001.SZ
```

## CLI Arguments
- `--model {mini,small,base}` — model variant (default: small)
- `--download` — download model + show architecture/VRAM
- `--test` — run prediction on A-share
- `--symbol CODE` — Tushare stock code (default: 000001.SZ)
- `--lookback N` — historical window size (default: 400)
- `--pred_len N` — prediction steps (default: 60)

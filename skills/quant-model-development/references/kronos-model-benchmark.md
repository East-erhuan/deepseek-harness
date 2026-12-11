# Kronos Financial K-Line Foundation Model

## Quick Setup

Location: `C:/Users/24128/Kronos/`
Python venv: `~/.quant-dl-venv` (torch 2.5.1+cu121, GPU enabled)
Config script: `kronos_mini_config.py`

### Available models (from HuggingFace NeoQuasar)

| Model | Tokenizer | Params | Context | VRAM | Speed (GPU) |
|-------|-----------|--------|---------|------|-------------|
| Kronos-mini | Kronos-Tokenizer-2k | 4.1M | 2048 | ~94MB | ~120 it/s |
| Kronos-small | Kronos-Tokenizer-base | 24.7M | 512 | ~109MB | ~55 it/s |
| Kronos-base | Kronos-Tokenizer-base | 102.3M | 512 | ~400MB(est) | — |

### Usage
```bash
cd C:/Users/24128/Kronos

# Download model
E:/Deepseek Harness Doc/02-量化环境/.venv/Scripts/python.exe kronos_mini_config.py --model small --download

# Predict single stock
E:/Deepseek Harness Doc/02-量化环境/.venv/Scripts/python.exe kronos_mini_config.py --model small --test --symbol 000001.SZ

# Predict with custom lookback/pred_len
E:/Deepseek Harness Doc/02-量化环境/.venv/Scripts/python.exe kronos_mini_config.py --model small --test --symbol 600519.SH --lookback 500 --pred_len 20

# Compare small vs mini
E:/Deepseek Harness Doc/02-量化环境/.venv/Scripts/python.exe batch_compare.py   # batch 1: 21 stocks
E:/Deepseek Harness Doc/02-量化环境/.venv/Scripts/python.exe batch_compare2.py  # batch 2: 20 stocks

# Plots saved to: E:/HERMES DOC/01_投资分析/
# CSV reports: Kronos/outputs/batch/comparison_report.csv
#              Kronos/outputs/batch2/comparison_report_batch2.csv
```

## 41-Stock Benchmark Results (2026-07-27)

### Overall
| | Kronos-small | Kronos-mini |
|---|---|---|
| Avg MAE | 18.4% | 16.1% |
| Direction accuracy | 52% | 51% |
| Win count (41 stocks) | 19 | 22 |

### By category

**Banks (银行) — Sweet spot, MAE 3-5%:**
工商银行 2.8%, 农业银行 3.2%, 招商银行 3.8%, 平安银行 4.7%

**Large financials — MAE 5-10%:**
宁德时代 2.5%, 中信证券 5.1%, 华泰证券 5.9%, 工业富联 5.5%, 中国人寿 4.1%

**Chemical/energy — Mixed, MAE 10-20%:**
卫星化学 5.3%, 万华化学 4.3%, 山煤国际 9.5%, 兖矿能源 10.3%

**Semiconductor/STAR Market — FAIL, MAE 30-50%:**
中芯国际 17%, 北方华创 22%, 中微公司 23%, 兆易创新 40%, 寒武纪 7.7%(surprisingly good), 华虹宏力 47%

### Key Findings
1. **Kronos works on liquid, low-volatility, large-cap stocks** — especially banks (avg MAE 3.7%)
2. **Fails completely on STAR Market and high-volatility growth stocks** — autoregressive models smooth out volatility and miss turning points
3. **Direction accuracy ~50-55% across all categories** — not useful for directional trading
4. **Small vs Mini is a wash** (19-22 split). Mini wins on volatile stocks (longer context), Small wins on stable stocks (more params)
5. **Insurance stocks are borderline** — 新华保险 4.3%, 中国人寿 4.1%, but 中国人保 10.9%
6. **The autoregressive nature causes error accumulation**: first 10 days typically <5%, day 30+ often >20%
7. **Case study 601601 中国太保**: small MAE=16%, mini MAE=10% — mini's 2048 context helps for volatile insurance stocks
8. **Case study 688234 天岳先进**: both models fail catastrophically (MAE 40%+) — both predict a crash that didn't happen, the model "sees" historical volatility and extrapolates it

### Batch Comparison Scripts
- `batch_compare.py`: 21 stocks (batch 1)
- `batch_compare2.py`: 20 stocks (batch 2)
- `plot_688234.py`: Single-stock K-line comparison chart
- Combined 41-stock report: `outputs/batch/comparison_report.csv` + `outputs/batch2/`

### Recommendations for Practical Use
- Enable Kronos signals ONLY for bank + stable large-cap stocks (MAE < 10%)
- Disable for STAR Market, semiconductors, high-volatility themes
- Consider as one factor among many in multi-factor models, not as standalone predictor
- The model's predicted prices should be treated as a "trend direction hint" not an exact forecast

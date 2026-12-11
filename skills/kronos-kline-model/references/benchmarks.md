# Kronos Benchmarks (2026-07-27)

## Test Setup
- Stock: 000001.SZ (平安银行), daily K-line
- Data source: Tushare (2023-01-03 to 2026-07-24, 861 rows)
- Lookback: 300-400 days, Prediction: 60 trading days (~3 calendar months)
- Last known close: ~11.10 (2026-04-27)

## Kronos-small (GPU - RTX 3060, CUDA 12.1)
- MAE: 4.67% (mean absolute percentage error)
- RMSE: 5.89%
- Direction accuracy: 61.0% (36/59)
- VRAM: 109 MB
- Speed: ~33-47 it/s (autoregressive step)
- Model: 24.7M params, 8 layers, d_model=512, s1_bits=10, s2_bits=10

### Prediction pattern
- First 15 days: tight tracking (error <3%)
- Days 15-30: moderate drift (error 3-7%)
- Days 30-60: upward bias accumulates (error 7-14%)
- Model consistently overshoots on upward trends

## Kronos-mini (CPU)
- MAE: 7.20%
- RMSE: 8.45%
- Direction accuracy: 54.2% (32/59)
- Speed: ~12 it/s
- Model: 4.1M params, 4 layers, d_model=256

### Comparison
small outperforms mini by ~35% in MAE and +7pp in direction accuracy.
Both models show autoregressive drift after ~30 steps.
Short-horizon predictions (5-20 days) are most reliable.

## GPU vs CPU Speedup
- mini (CPU): ~12 it/s
- small (GPU): ~33-47 it/s (after JIT warmup)
- Effective speedup: ~3-4x with 6x larger model on GPU vs smaller model on CPU
- First inference step is slow (~2 it/s) due to CUDA kernel JIT compilation
- Performance stabilizes after ~10 autoregressive steps

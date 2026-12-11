# -*- coding: utf-8 -*-
"""
Kronos 配置与测试模板 — 支持 Kronos-mini / Kronos-small / Kronos-base

用法:
    python kronos_config.py --model mini --download     # 下载模型
    python kronos_config.py --model mini --symbol 000001.SZ --test  # 预测测试
"""

import os, sys, argparse
import pandas as pd, numpy as np, torch

sys.path.insert(0, os.path.dirname(__file__))
from model import Kronos, KronosTokenizer, KronosPredictor

# ============================================================
# 模型配置表
# ============================================================
MODEL_CONFIGS = {
    "mini": {
        "tokenizer": "NeoQuasar/Kronos-Tokenizer-2k",
        "model": "NeoQuasar/Kronos-mini",
        "max_context": 2048,
        "description": "4.1M params, fastest, CPU-friendly",
    },
    "small": {
        "tokenizer": "NeoQuasar/Kronos-Tokenizer-base",
        "model": "NeoQuasar/Kronos-small",
        "max_context": 512,
        "description": "24.7M params, balanced",
    },
    "base": {
        "tokenizer": "NeoQuasar/Kronos-Tokenizer-base",
        "model": "NeoQuasar/Kronos-base",
        "max_context": 512,
        "description": "102.3M params, best accuracy",
    },
}

DEVICE = "cuda:0" if torch.cuda.is_available() else "cpu"
PRICE_COLS = ["open", "high", "low", "close"]


def download_model(model_name="mini"):
    cfg = MODEL_CONFIGS[model_name]
    print(f"📥 {model_name}: {cfg['description']}")
    tokenizer = KronosTokenizer.from_pretrained(cfg["tokenizer"])
    model = Kronos.from_pretrained(cfg["model"])
    tp = sum(p.numel() for p in tokenizer.parameters())
    mp = sum(p.numel() for p in model.parameters())
    print(f"✅ Tokenizer: {tp:,} params, Model: {mp:,} params")
    print(f"   s1_bits={model.s1_bits}, s2_bits={model.s2_bits}")
    print(f"   layers={model.n_layers}, d_model={model.d_model}, n_heads={model.n_heads}")
    print(f"   max_context={cfg['max_context']}")
    return tokenizer, model


def test_predict(model_name, symbol, lookback, pred_len):
    import tushare as ts
    cfg = MODEL_CONFIGS[model_name]

    tokenizer = KronosTokenizer.from_pretrained(cfg["tokenizer"])
    model = Kronos.from_pretrained(cfg["model"])
    predictor = KronosPredictor(model, tokenizer, device=DEVICE, max_context=cfg["max_context"])

    pro = ts.pro_api()
    df = pro.daily(ts_code=symbol, start_date="20230101")
    df = df.sort_values("trade_date").reset_index(drop=True)
    df = df.rename(columns={"trade_date": "date", "vol": "volume"})
    df["date"] = pd.to_datetime(df["date"])

    if len(df) < lookback + pred_len:
        lookback = len(df) - pred_len - 10
    print(f"📊 {symbol}: {len(df)} rows, lookback={lookback}, pred_len={pred_len}")

    x_df = df.iloc[-lookback-pred_len:-pred_len][PRICE_COLS + ["volume", "amount"]]
    x_ts = df.iloc[-lookback-pred_len:-pred_len]["date"]
    y_ts = df.iloc[-pred_len:]["date"]

    pred_df = predictor.predict(df=x_df, x_timestamp=x_ts, y_timestamp=y_ts,
                                pred_len=pred_len, T=1.0, top_p=0.9, sample_count=3)

    actual = df.iloc[-pred_len:][PRICE_COLS]
    comp = pd.DataFrame({
        "date": y_ts.values,
        "pred": pred_df["close"].values,
        "actual": actual["close"].values,
    })
    comp["err_pct"] = (comp["pred"] - comp["actual"]) / comp["actual"] * 100
    print(f"MAE: {comp['err_pct'].abs().mean():.2f}%")
    return comp


if __name__ == "__main__":
    p = argparse.ArgumentParser()
    p.add_argument("--model", default="mini", choices=["mini","small","base"])
    p.add_argument("--download", action="store_true")
    p.add_argument("--symbol", default="000001.SZ")
    p.add_argument("--test", action="store_true")
    p.add_argument("--lookback", type=int, default=400)
    p.add_argument("--pred_len", type=int, default=60)
    args = p.parse_args()

    if args.download or not args.test:
        download_model(args.model)
    if args.test:
        test_predict(args.model, args.symbol, args.lookback, args.pred_len)

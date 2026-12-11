# Qlib + WorldQuant 101 Alpha Setup

## Qlib Installation

Microsoft Qlib is the professional-grade framework upgrade from manual pandas backtests.

### Install (清华镜像)

```bash
cd "E:/HERMES DOC/quant/Qlib数据/qlib"
MIRROR="-i https://pypi.tuna.tsinghua.edu.cn/simple"
E:/Deepseek Harness Doc/02-量化环境/.venv/Scripts/python.exe -m pip install $MIRROR cython numpy setuptools-scm
E:/Deepseek Harness Doc/02-量化环境/.venv/Scripts/python.exe -m pip install $MIRROR pyyaml dill fire tqdm loguru joblib filelock pydantic-settings ruamel.yaml python-redis-lock
E:/Deepseek Harness Doc/02-量化环境/.venv/Scripts/python.exe -m pip install $MIRROR pandas pyarrow redis pymongo mlflow
E:/Deepseek Harness Doc/02-量化环境/.venv/Scripts/python.exe -m pip install $MIRROR lightgbm scipy matplotlib jupyter nbconvert
E:/Deepseek Harness Doc/02-量化环境/.venv/Scripts/python.exe -m pip install $MIRROR -e .
```

Verified packages: pyqlib 0.1.dev1, cvxpy 1.9.1, gym 0.26.2, lightgbm.

**Optional dependencies (NOT auto-installed):** CatBoost, XGBoost, PyTorch. Qlib skips these gracefully with a ModuleNotFoundError warning. Install separately if needed:
```bash
~/.hermes-docx-venv/bin/pip3 install xgboost catboost -i https://pypi.tuna.tsinghua.edu.cn/simple
```
PyTorch-based models (ALSTM/GRU/LSTM/Transformer etc.) need `torch` which is a large install — not installed by default.

**Optional dependencies (NOT auto-installed):** CatBoost, XGBoost, PyTorch. Qlib skips these gracefully with a ModuleNotFoundError warning. Install separately if needed.

### Download CSI300 Data

**Official command (may be slow from China):**
```bash
cd "E:/HERMES DOC/quant/Qlib数据/qlib"
E:/Deepseek Harness Doc/02-量化环境/.venv/Scripts/python.exe scripts/get_data.py qlib_data --target_dir ~/.qlib/qlib_data/cn_data --region cn
```

This downloads ~197MB from GitHub Releases (`SunsetWolf/qlib_dataset`). Qlib's built-in downloader uses 1KB chunk_size and can be extremely slow.

**Faster alternative — manual Python download:**
```python
import requests, zipfile, os
from pathlib import Path
from tqdm import tqdm

url = "https://github.com/SunsetWolf/qlib_dataset/releases/download/v0/qlib_data_cn_1d_latest.zip"
target_dir = Path.home() / ".qlib" / "qlib_data" / "cn_data"
target_dir.mkdir(parents=True, exist_ok=True)
target_path = target_dir / "qlib_data_cn_1d_latest.zip"

resp = requests.get(url, stream=True, timeout=300, headers={"User-Agent": "Mozilla/5.0"})
total = int(resp.headers.get("Content-Length", 0))
with open(target_path, "wb") as f:
    with tqdm(total=total, unit='B', unit_scale=True) as pbar:
        for chunk in resp.iter_content(chunk_size=1024*1024):  # 1MB chunks
            if chunk:
                f.write(chunk)
                pbar.update(len(chunk))

with zipfile.ZipFile(target_path, 'r') as zf:
    zf.extractall(target_dir)
os.remove(target_path)
```

**Verification:** `ls ~/.qlib/qlib_data/cn_data/` should show ~31000 files including `features/`, `instruments/`, and `calendars/` directories.

### MLflow Configuration

Qlib uses MLflow for experiment tracking. Newer MLflow versions require a database backend:
```bash
export MLFLOW_ALLOW_FILE_STORE=true  # Required for file-based MLflow tracking
```

Alternatively, set up SQLite backend:
```bash
hermes config set env MLFLOW_TRACKING_URI sqlite:////home/alex_yi/.qlib/mlflow.db
```

### Key Models (in order of priority for A-share)

| Model | Type | Speed | Sharpe (default) | Sharpe (tuned) | Priority |
|-------|------|-------|-----------------|----------------|----------|
| XGBoost | Tree | Fast | 1.181 | TBD | ⭐ Best default |
| CatBoost | Tree | Fast | 1.176 | TBD | ⭐ Best drawdown |
| LightGBM | Tree | Fast | 0.914 | 1.339 | ⭐ Most tunable |
| DoubleEnsemble | Ensemble | Fast | TBD | TBD | Try fourth |

**Install optional tree models:**
```bash
~/.hermes-docx-venv/bin/pip3 install xgboost catboost -i https://pypi.tuna.tsinghua.edu.cn/simple
```

**Import paths:**
```python
from qlib.contrib.model.gbdt import LGBModel
from qlib.contrib.model.xgboost import XGBModel
from qlib.contrib.model.catboost_model import CatBoostModel  # NOTE: catboost_model, not catboost
```

### Factor Pools

- **Alpha158**: 158 standardized factors — use as baseline
- **Alpha360**: 360 raw factors (60d × 6 features) — more data-hungry

## WorldQuant 101 Alpha

Location: `E:\HERMES DOC\quant\WorldQuant_alpha101_code\`

- `101Alpha_code_1.py` — Alpha #1-50
- `101Alpha_code_2.py` — Alpha #51-101
- `101 Formulaic Alphas.pdf` — original paper

⚠️ These are designed for US equities. Column names need adjustment for A-share use.

## Migration Path: Manual Backtest → Qlib

```
Manual (B2)     →     Qlib
────────────────     ────────────
pandas + groupby     DataHandler
4-line signal        Alpha158 + custom factors
Top-10 equal weight  cvxpy optimization
No rolling train     Rolling Trainer
```

## Why Download Qlib Data (Not Just Use Tushare/TDX)

`download_data('cn')` 下载的不是普通行情 CSV，而是 Qlib 预处理好的二进制数据包：

| 内容 | 说明 |
|------|------|
| CSI300 历史成分股日线 | 复权后的 OHLCV |
| **Alpha158 因子（已计算）** | 158 个因子已预计算，直接用 |
| Alpha360 因子（已计算） | 360 个原始特征也已预处理 |
| Qlib 二进制格式 (`.bin`) | 比 CSV/DataFrame 加载快 10x |

**如果不用官方数据，自己用 Tushare 原始行情跑 `run_all_model.py`：**
- 需要先把 158 个 Alpha 因子全算一遍（半天编码）
- 再把数据转成 Qlib 的 `.bin` 格式（几个小时计算）
- 下载 197MB 花 1-2 分钟，换后续所有实验秒级加载

**网络情况实测（2026-06）：**
- GitHub Releases 在中国大陆用 Python `requests` + 1MB chunk 可稳定下载，速度 1-6MB/s
- `github.com:443` 和 `objects.githubusercontent.com:443` 均可达
- Qlib 内置下载器（1KB chunk + tqdm）太慢，建议用上面「手动 Python 下载」方案

### Verified Working (2026-06-15)
- Data downloaded: 197MB zip → 31008 files extracted
- LightGBM trained on CSI300: 122 iterations early stopping, test Sharpe 1.339
- Full backtest: 871 trading days, ~7s backtest loop time

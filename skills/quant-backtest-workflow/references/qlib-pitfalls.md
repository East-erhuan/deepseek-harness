# Qlib Pitfalls & Fixes (Compiled 2026-06)

This document captures every Qlib-specific pitfall encountered during real backtesting sessions, with exact error messages and fixes.

---

## 1. Import: `qlib.init()` → AttributeError

**Error:** `AttributeError: module 'qlib' has no attribute 'init'`

**Root cause:** Qlib uses `from qlib import init` style, not `qlib.init()` on the module.

**Fix:**
```python
from qlib import init  # NOT qlib.init
from qlib.constant import REG_CN
init(provider_uri='~/.qlib/qlib_data/cn_data', region=REG_CN)
```

**Also required for editable installs:**
```python
import sys
sys.path.insert(0, 'E:/HERMES DOC/quant/Qlib数据/qlib')  # before qlib imports
```

---

## 2. Feature Config: `_get_feature_config` → No Effect

**Symptom:** Custom factors not appearing in dataset (feature count unchanged).

**Root cause:** Wrong method name. The correct override is `get_feature_config()` without underscore.

**Fix:**
```python
class MyHandler(Alpha158):
    def get_feature_config(self):  # ✅ no underscore
        exprs, names = super().get_feature_config()
        ...
```

---

## 3. Feature Config Returns Tuple of Lists

**Error:** `TypeError: can only concatenate tuple (not "list") to tuple`

**Root cause:** `super().get_feature_config()` returns `(expressions_list, names_list)`, each being a list of 158 items.

**Fix:**
```python
exprs, names = super().get_feature_config()
exprs = list(exprs)  # convert to list for extending
names = list(names)
exprs.extend(new_exprs)
names.extend(new_names)
return (exprs, names)  # return as tuple
```

---

## 4. MLflow: `FileStore` in maintenance mode

**Error:** `MlflowException: The filesystem tracking backend (e.g., './mlruns') is in maintenance mode`

**Fix:** `export MLFLOW_ALLOW_FILE_STORE=true` before importing qlib.

---

## 5. `R.start()` Spams Git Help Text

**Symptom:** Pages of `git diff --help` output in stderr during training.

**Root cause:** Qlib workflow recorder runs `git diff --cached` in CWD. If CWD has a large git repo or no git config, it produces confusing output.

**Fix:** Skip `R.start()` / MLflow for quick experiments. Train directly: `model.fit(dataset)` without `with R.start(...)`.

---

## 6. `backtest_daily()` API Changed

**Error:** `TypeError: backtest_daily() got an unexpected keyword argument 'dataset'`

**Root cause:** Qlib's newer API uses `(start_time, end_time, strategy)` instead of `(dataset=...)`.

**Fix:**
```python
# OLD (broken):
report, positions = backtest_daily(dataset=dataset, strategy=strategy)

# NEW (correct):
report, positions = backtest_daily(
    start_time='2017-01-01', end_time='2020-08-01',
    strategy=strategy, benchmark='SH000300'
)
```

---

## 7. Instrument Code Format: Qlib vs Tushare

**Qlib format:** UPPERCASE prefix (`SH600000`, `SZ000001`)
**Tushare format:** Trailing suffix (`600000.SH`, `000001.SZ`)

**Conversion:**
```python
# Qlib → Tushare
def qlib_to_ts(code):
    if code.startswith('SH'): return f"{code[2:]}.SH"
    elif code.startswith('SZ'): return f"{code[2:]}.SZ"
    return code

# Tushare → Qlib  
def ts_to_qlib(code):
    if code.endswith('.SH'): return f"SH{code[:-3]}"
    elif code.endswith('.SZ'): return f"SZ{code[:-3]}"
    return code
```

---

## 8. Dataset.prepare() Segments Parameter

**Pitfall:** `prepare(segments)` receives a string key like `'train'`, NOT a date tuple.

**Correct pattern:**
```python
class MyDataset(DatasetH):
    def prepare(self, segments, **kwargs):
        # segments is a STRING like 'train', not a date range
        df = super().prepare(segments, **kwargs)
        # To get actual dates, access self.segments
        if hasattr(self, 'segments') and segments in self.segments:
            date_range = self.segments[segments]  # tuple of (start, end)
        return df
```

---

## 9. Qlib Data Download is Slow (1KB Chunks)

**Root cause:** Qlib's built-in `GetData.download()` uses `chunk_size=1024` (1KB) with tqdm, making 197MB download take hours.

**Fix:** Use manual Python download with 1MB chunks, 6MB/s:
```python
resp = requests.get(url, stream=True, timeout=300)
for chunk in resp.iter_content(chunk_size=1024*1024):  # 1MB
    ...
```

---

## 10. y_train Contains NaN (from Qlib)

**Error:** `ValueError: Input y contains NaN` when training LightGBM/sklearn.

**Fix:** Filter NaN rows before training:
```python
y_flat = y_train.values.ravel()
valid = ~np.isnan(y_flat)
X_clean = X_train.values[valid]
y_clean = y_flat[valid]
```

---

## 11. Qlib MultiIndex Columns in Feature Matrix

**Symptom:** `KeyError: 'feature'` when accessing `df['feature']` after modifying the MultiIndex.

**Root cause:** Qlib's feature matrix uses a 2-level column MultiIndex: level 0 = 'feature'/'label', level 1 = factor name. Flattening or modifying breaks this.

**Fix:** Don't flatten the MultiIndex if you need to pass the data back to Qlib models. For pandas-based workflows, use `df['feature']` to get just the feature columns.

---

## 12. Tree Model Import Paths

**Error:** `ModuleNotFoundError: No module named 'qlib.contrib.model.catboost'`

**Fix:**
```python
from qlib.contrib.model.gbdt import LGBModel
from qlib.contrib.model.xgboost import XGBModel       # works
from qlib.contrib.model.catboost_model import CatBoostModel  # note: catboost_model
```

---

## 13. Tushare Batch Calls — Duplicated Records

**Symptom:** `fina_indicator` with comma-separated ts_codes returns each stock twice.

**Fix:** Always `drop_duplicates(subset=['ts_code', 'period'])` after batch pulls.

---

## 14. Fundamental Factors: Daily Frequency Mismatch

**Finding:** ROE, gross margin, net margin, debt ratio etc. have Rank IC ≈ 0 at daily frequency. 

**Why:** Fundamentals predict multi-quarter returns, not next-day returns. Using them in a daily-frequency model adds noise.

**Better approach:** Use fundamentals at quarterly frequency, or as long-horizon signals (e.g., buy-and-hold for 6 months based on ROE).

---

## 15. Market Momentum: Severe Overfitting

**Finding:** CSI300 average return as a factor (e.g., "past 5-day market return") gets dominated by feature importance but has zero out-of-sample IC.

**Why:** Market beta has near-zero persistence. The model overfits to a spurious pattern (market went up → tomorrow goes up).

**Lesson:** Always check out-of-sample IC, not just in-sample IC or feature importance.

---

## 16. Pandas DataFrame(index=...) with Mismatched Index → All NaN

**Symptom:** All features become NaN after `pd.DataFrame(feature_dict, index=df['trade_date'])`, even though intermediate Series look correct.

**Root cause:** When you create a DataFrame from a dict of Series, pandas aligns by index label. If the Series have a default RangeIndex (from `reset_index(drop=True)`) but the provided index is datetime values, **no labels match → all NaN**.

**Minimal reproducer:**
```python
df = df.sort_values('trade_date').reset_index(drop=True)
c = df['close']
f = {'mom_5': c / c.shift(5) - 1}  # Series has RangeIndex
result = pd.DataFrame(f, index=df['trade_date'])  # index is datetime → MISMATCH → all NaN
```

**Fix — set index AFTER DataFrame creation:**
```python
result = pd.DataFrame(f)  # uses RangeIndex from Series
result.index = df['trade_date']  # now set datetime index
result.index.name = 'trade_date'
```

**Also required:** `reset_index(drop=True)` after `sort_values()` before `shift()`/`rolling()`. Without this, the preserved original index causes `shift()` to align by index values (e.g., Tushare data comes in descending order, index 0,1,2...; after sort, shift(5) aligns by index value looking for current_index - 5 which rarely exists → all NaN).

---

## 17. Tushare Batch Daily Data for Recent Periods (2020-2025)

**Pattern for pulling recent daily data efficiently:**
- `pro.daily()` supports comma-separated `ts_code` (batch up to ~50 stocks per call)
- Each year needs separate calls (start_date/end_date per year)
- 100 stocks × 6 years = 12 API calls at batch_size=50
- Always `reset_index(drop=True)` after sort before computing features
- High, Low, Open fields available in the same call

**Minimal pipeline:**
```python
# Pull
for yr in range(2020, 2026):
    for i in range(0, len(stocks), 50):
        batch = stocks[i:i+50]
        df = pro.daily(ts_code=','.join(batch), start_date=f'{yr}0101', end_date=f'{yr}1231',
                      fields='ts_code,trade_date,open,high,low,close,vol')
        time.sleep(0.15)  # rate limit

# Compute features
def compute_features(df):
    df = df.sort_values('trade_date').reset_index(drop=True)  # CRITICAL
    c = df['close']
    result = pd.DataFrame({'mom_5': c / c.shift(5) - 1, ...})
    result.index = df['trade_date']  # Set index AFTER DataFrame creation
    result.index.name = 'trade_date'
    return result
```

---

## 18. Python Background Process Output Buffering

**Symptom:** Background process shows 0 output lines even after 200+ seconds, despite the script running correctly in foreground.

**Root cause:** Python buffers stdout by default when not connected to a TTY. Hermes background processes don't provide a TTY, so all output is buffered until the process exits or the buffer fills.

**Fix:** Always use the `-u` flag for unbuffered output, and redirect to a file for reliable logging:

```bash
# In foreground (with timeout):
python -u script.py > /tmp/output.log 2>&1

# Then read:
cat /tmp/output.log
```

The `process(action='log')` capture may also be empty — the file-based approach is more reliable for long-running quant experiments.

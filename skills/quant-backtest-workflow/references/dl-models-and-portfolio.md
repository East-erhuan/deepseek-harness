# DL Models & Portfolio Optimization (2026-07-20)

新增两个模块层，集成到量化底座 `quant/model/` 目录下。

## 目录结构

```
quant/model/
├── __init__.py          # 统一导出: DoubleEnsemble, TabNetRegressor, HRPOptimizer
├── trainer.py           # 原有: ModelTrainer (XGBoost/LightGBM)
├── dl_models.py         # 新增: DoubleEnsemble + TabNetRegressor (20K)
├── portfolio.py         # 新增: HRP + ERC + MaxDiv 组合优化 (12K)
```

## 一、模型层升级

### DoubleEnsemble — 基于特征扰动的集成学习

**依赖**: 仅需 xgboost 或 lightgbm（零额外依赖）

**原理**: 
- 训练 N 个子模型（默认5个）
- 每个子模型随机打乱 shuffle_ratio（默认30%）的特征列
- 特征扰动创造子模型多样性
- 加权平均（权重基于验证集 MSE 的 softmax）

**用法**:
```python
from model.dl_models import DoubleEnsemble

# 替代 XGBRegressor，接口完全兼容
model = DoubleEnsemble(base_model='xgboost', n_models=5, shuffle_ratio=0.3)
model.fit(X_train, y_train, X_val, y_val)
pred = model.predict(X_test)
model.save('ensemble.pkl')
model.load('ensemble.pkl')
```

**关键参数**:
- `base_model`: 'xgboost' | 'lightgbm' | 'linear'
- `n_models`: 子模型数，3~7 建议
- `shuffle_ratio`: 打乱特征比例，0.2~0.5

### TabNetRegressor — 表格数据专用深度网络

**依赖**: PyTorch (CPU即可，`pip install torch --index-url https://download.pytorch.org/whl/cpu`)

**原理**:
- Sequential Attention: 每个决策步选择最有用的特征子集
- Sparsemax 激活: 产生稀疏的特征选择（类似树的特征选择）
- Gamma 松弛因子: 控制特征复用程度（1.0=不使用已选特征，2.0=完全复用）

**用法**:
```python
from model.dl_models import TabNetRegressor

model = TabNetRegressor(input_dim=46, n_steps=5, n_d=32, n_a=32)
model.fit(X_train, y_train, X_val, y_val, epochs=100, batch_size=1024, patience=15)
pred = model.predict(X_test)
model.save('tabnet.pth')
model.load('tabnet.pth')
```

**关键参数**:
- `input_dim`: 因子数
- `n_steps`: 决策步数（深度），3~7
- `n_d`: 决策层宽度，16~64
- `n_a`: 注意力层宽度，16~64
- `gamma`: 松弛因子，1.0~2.0（默认1.3）

## 二、组合优化

### HRP (Hierarchical Risk Parity) — 层次风险平价

**依赖**: numpy + scipy（无额外依赖）

**原理** (Lopez de Prado 2016):
1. 从收益矩阵计算相关系数 → 距离矩阵
2. 层次聚类（单链接）
3. 序列化（Quasi-Diagonalization）
4. 递归二分分配权重（反比于聚类内方差）

**用法**:
```python
from model.portfolio import HRPOptimizer, hrp_weights

# 方式1: 高层封装
opt = HRPOptimizer(lookback=60, method='hrp')
weights = opt.optimize(returns_array)  # (T, N) ndarray
# 或从 DataFrame
weights_dict = opt.optimize_from_df(returns_df, codes=['600519.SH', ...])

# 方式2: 直接调用
w = hrp_weights(returns_array, cov_method='sample')
```

**其他方法**:
- `erc_weights(returns)` — 等风险贡献（Newton迭代）
- `max_diversification_weights(returns)` — 最大分散度（解析解）
- `compare_allocations(returns_df, codes)` — 对比等权/HRP/ERC/MaxDiv

**关键参数**:
- `lookback`: 回溯窗口（交易日），60~120
- `min_weight`: 最小权重，默认 1%
- `method`: 'hrp' | 'erc' | 'max_div'
- `cov_method`: 'sample' | 'ledoit_wolf'

## 三、对比训练脚本

`quant/FLRT/qa191_benchmark.py` — 完整的 Walk-Forward 对比框架:

1. 数据加载（local_kline.db + stock pool）
2. 因子计算（43 OHLCV + 3 资金流）
3. 6 窗口 Walk-Forward 训练对比:
   - XGBoost baseline
   - DoubleEnsemble
   - TabNet（如果 PyTorch 可用）
4. 组合优化对比（等权 vs HRP vs ERC 的波动率和 HHI）
5. 结果保存到 `quant/模拟盘/qa191/benchmark/model_comparison.json`

**运行**: `python quant/FLRT/qa191_benchmark.py`

## 四、已知坑与修复

### TabNet input_dim 形状bug

**症状**: `mat1 and mat2 shapes cannot be multiplied (326x89 and 113x48)`

**原因**: 初始化 TabNetRegressor 时用的 `input_dim=len(factor_cols)` 是全局因子数，但各 WF 窗口因 dropna 后实际列数不同。

**修复**: 每个窗口用 `X_train.shape[1]` 作为 input_dim:
```python
# WRONG
tab = TabNetRegressor(input_dim=len(factor_cols))

# CORRECT  
tab = TabNetRegressor(input_dim=X_train.shape[1])
```

### WF 窗口样本不足

**症状**: 某些窗口 IC=nan，被静默跳过

**原因**: 只用 `dropna(subset=factor_cols + ['next_ret'])` 过滤，未去测试集极端值，导致测试样本过少。

**修复**: 
1. 训练集去极端值后最低 200 样本
2. 测试集也去极端值后最低 100 样本  
3. nan IC 转 0（不影响后续平均值计算，但标记窗口无效）
```python
q_test = y_test.quantile(0.995)
test_mask = (y_test > -q_test) & (y_test < q_test)
X_test_f, y_test_f = X_test[test_mask], y_test[test_mask]
if len(X_train) < 200 or len(X_test_f) < 100:
    continue  # 跳过
```

### 平均IC计算防nan

```python
valid = [r['ic'] for r in results if not np.isnan(r['ic']) and r['ic'] != 0]
avg = np.mean(valid) if valid else 0
```

## 五、安装说明

**环境**: `~/.quant-dl-venv` (Python 3.11, 带 PyTorch CPU)

**minimal（跑 DoubleEnsemble + HRP）**:
```
numpy, pandas, scipy, scikit-learn, xgboost
```

**+TabNet（跑 DL 模型）**:
```
torch (CPU)
```

**Riskfolio 已跳过** — 依赖链太重（vectorbt → numba → llvmlite + cvxpy → osqp/clarabel + matplotlib + astropy + ipywidgets 等，总计 50+ 包）。自有 HRP/ERC/MaxDiv 纯 numpy/scipy 实现完全替代。

### 安装陷阱

**① xgboost GPU 依赖陷阱**: xgboost 3.2.0 默认拉 `nvidia-nccl-cu12` (303MB)，下载极慢且 CPU 环境用不上。**必须 `pip install xgboost --no-deps`** 跳过 GPU 依赖。如需 nccl，后续单独装。

**② PyTorch 下载超时**: CPU 版约 800MB，WSL 直连 PyPI 容易超时。建议：
- 后台运行 + 大超时：`pip install torch ... --timeout 600` 配合 `background=true`
- 或开 VPN 后安装

**③ Riskfolio 放弃**: 不要尝试安装。自有 HRP 实现在 `quant/model/portfolio.py` 中功能等价且零依赖。

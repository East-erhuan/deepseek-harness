# 模型开发代码索引

## 核心模块（`E:/HERMES DOC/quant/model/`）

### `dl_models.py` — DL 模型实现
- **DoubleEnsemble**: 基于特征 shuffle 的集成模型，纯 sklearn
  - 用法: `model = DoubleEnsemble(base_model='xgboost', n_models=5)`
  - 接口: `fit(X, y) → predict(X) → save(path) / load(path)`
- **TabNetRegressor**: 表格数据专用 DL 模型，需 PyTorch
  - 用法: `model = TabNetRegressor(input_dim=46, n_steps=5)`
  - 带 Early Stopping + ReduceLROnPlateau

### `portfolio.py` — 组合优化
- **hrp_weights()**: 层次风险平价（Lopez de Prado 算法）
- **erc_weights()**: 等风险贡献（Newton 法迭代）
- **max_diversification_weights()**: 最大分散度
- **HRPOptimizer**: 高层封装类
  - 方法: `'hrp' | 'erc' | 'max_div'`
  - 支持: lookback 窗口、min_weight 约束、Ledoit-Wolf 协方差收缩

### `trainer.py` — 现有模型训练器（已扩展）
- ModelTrainer: 统一接口，支持 xgboost + lightgbm
- `train_and_save()`: 一键训练

## 对比脚本（`E:/HERMES DOC/quant/FLRT/`）

### `qa191_benchmark.py` — WF 模型对比
- 6 窗口 Walk-Forward（2022H2 ~ 2025H2）
- 对比: XGBoost vs DoubleEnsemble vs TabNet
- 组合对比: 等权 vs HRP vs ERC
- 输出: `qa191/benchmark/model_comparison.json`

## 设计原则
1. 所有新模型遵循统一的 `fit/predict/save/load` 接口
2. 零外部依赖优先（numpy/scipy 实现）
3. 对比评估必须包含 IC（模型层）和波动率/HHI（组合层）
4. Walk-Forward 是强制要求，不准用单次切分

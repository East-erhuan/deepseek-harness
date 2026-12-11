---
name: quant-model-development
description: 在 QA191 量化底座上新增 ML/DL 模型或组合优化方法——从探索到编码到对比评估的完整工作流。
---

# 量化模型开发与集成

## 触发条件
- 用户要求"完善量化底座"、"加入新模型"、"对比模型效果"
- 探索了外部量化项目后需要落地为代码
- 需要在现有 Pipeline 中替换/补充模型层或组合优化层

## 工作流

### 阶段一：探索（先摸清缺口，再找方案）
```
现有底座缺口 → GitHub 搜索 → 快速评估 → 分档推荐 → 用户确认方向
```
- 搜索和评估用 `quant-tool-discovery` 技能
- **关键偏好**：用户要求"都淘完再一起动手"——不要搜到一个就开始 clone/编码，全部探索完、用户确认后再统一动手

### 阶段二：编码（自包含优先，零依赖至上）
1. **先检查环境依赖**，能装就装，装不了就写自包含实现
2. **新模型必须遵循现有接口**：`fit(X, y) → predict(X) → save(path) / load(path)`
3. **代码位置**：
   - 模型类 → `quant/model/dl_models.py`（DL 模型）或 `quant/model/trainer.py`（树模型）
   - 组合优化 → `quant/model/portfolio.py`
   - 对比脚本 → `quant/FLRT/qa191_benchmark.py`
4. **`quant/model/__init__.py` 统一导出**，保证 `from model import XXX` 可用

### 阶段三：对比评估
对比脚本必须：
1. 复用现有数据加载逻辑（如 `qa191_train.py` 的因子计算）
2. Walk-Forward 多窗口对比（至少 4-6 窗口）
3. 同时输出模型 IC 对比和组合优化对比
4. 结果保存为 JSON，便于后续分析

## 已实现模块

### DoubleEnsemble（`quant/model/dl_models.py`）
- 纯 sklearn 实现，零额外依赖
- 基于特征 shuffle 创造子模型多样性
- 用法：`DoubleEnsemble(base_model='xgboost', n_models=5, shuffle_ratio=0.3)`
- 接口完全兼容 XGBRegressor

### TabNetRegressor（`quant/model/dl_models.py`）
- 需 `pip install torch`
- 表格数据专用深度网络，带稀疏注意力特征选择
- 用法：`TabNetRegressor(input_dim=46, n_steps=5)`

### 组合优化（`quant/model/portfolio.py`）
- **HRP** (层次风险平价): 只依赖协方差，不需要预期收益估计
- **ERC** (等风险贡献): 迭代求解风险平价
- **MaxDiv** (最大分散度): 解析解
- 纯 numpy/scipy 实现，无外部依赖
- 用法：`HRPOptimizer(lookback=60, method='hrp').optimize(returns_array)`

### 仓位决策框架（`quant/risk/position_sizer.py` · 2026-07-21）
- 多档仓位决策：FG 分层 + 波动率过滤 + FG 动量，三信号融合输出 0~100% 仓位
- 默认参数对齐原 FG<44 二元逻辑（FG<25 空仓，其余满仓，波动率和动量关闭）
- 集成到 `qa191_paper.py` (v5.1) 和 `daily_runner.py`
- **回测结论**: 复杂多档在 ETF 基准上跑输简单二元。框架保留，参数保守，等更好的震荡识别信号后再激活。详见 `quant-backtest-workflow` 技能的 `references/position-sizing-backtest.md`

### 对比脚本（`quant/FLRT/qa191_benchmark.py`）
- 6 窗口 Walk-Forward：XGBoost vs DoubleEnsemble vs TabNet(可选)
- 组合优化对比：等权 vs HRP vs ERC
- 输出：IC 对比表 + 波动率/HHI 集中度对比

## 环境说明
- 工作 venv：`~/.factor-test-venv`（pip 可能不可用，切换用 `~/.quant-dl-venv`）
- 实际上 Python 包经常因网络超时无法安装大包（PyTorch、Riskfolio）
- **应对策略**：写自包含代码（numpy/scipy 实现），核心逻辑不依赖外部库
- 用户 WSL 中 `git clone` 通常正常（~2MB/s），不要因一两次超时就判定网络不可用

## 注意事项
- **不要过早断定网络故障**：github clone 偶尔超时不应被解读为"协议被阻断"
- **优先写代码而非等环境**：包装不了就先写零依赖实现，不要被环境问题阻塞进度
- 所有新模型必须保持 `fit/predict/save/load` 四接口统一
- 对比评估结果必须包含 IC（模型层）和波动率/HHI（组合层）两个维度

## 外部模型评估

对于不在 QA191 底座内的外部预训练模型（如 Kronos 金融 K 线预测模型），参见 `references/kronos-model-benchmark.md`。该文档包含：模型配置、GPU 环境搭建、41 只 A 股批量对比结果、按类别（银行/金融/半导体/化工能源）的适用性分析、批量对比脚本（`batch_compare.py`/`batch_compare2.py`）。

## 新策略开发（从零构建 · Vanguard 模式）

对于从零构建全新的多因子策略，参见 `references/new-strategy-from-scratch.md`。包含：CSI300 财务数据批量下载、基本面+技术面因子融合、月度调仓回测框架、等权打分→IC分析→IC_IR加权的标准迭代路径、四版演化总结（v1→v4→CSI800）、模拟盘部署、三策略组合分析、鲁棒性检验结果。

**当前最优版本：Vanguard v3**（7个IC去噪因子 + IC_IR加权 + 200日MA择时，夏普0.34）。

## 策略鲁棒性检验（新策略上线前必做）

参见 `references/robustness-testing.md`。标准流程：单参数一维敏感度分析 → 缓存结果 → 按Δ夏普分类（稳定/敏感/极敏感）。Vanguard v3 的检验发现 MA 周期和调仓日极度敏感——该策略不是参数高原型，上线后参数应锁定不变。

## 关键陷阱

- **命名纪律**：模拟盘脚本的版本号必须和回测版本一致。v3 逻辑写 v1 命名是严重误导——后续维护者会以为用的是旧版。
- **基本面因子只在月末可用**：财报数据在月初调仓日没有对应的月度因子面板。模拟盘必须实时从 Tushare 拉取最新财报，不能依赖预计算的月末面板。
- **WSL SQLite 跨文件系统极慢**：全量回测时要把 DB 复制到 /tmp/，否则 600 行 × 600 只股票的查询会超时。

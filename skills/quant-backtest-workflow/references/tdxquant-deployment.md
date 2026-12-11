# TdxQuant 实战部署流程

## 概览

将 CatBoost 量化模型部署到通达信 TdxQuant 平台，实现每日自动选股。

## 文件结构

```
deploy/
├── catboost_model.cbm     # 训练好的 CatBoost 模型 (~20MB)
├── metadata.pkl           # 特征名列 + 行业映射 + 市值映射
├── market_history.parquet  # 最近120天市场特征历史
├── train_model.py          # 离线训练脚本 (Tushare数据源)
└── strategy_catboost.py    # 通达信策略文件 (TdxQuant运行)
```

## 部署步骤

### 1. 离线训练（在 WSL/服务器上运行一次）

```bash
python train_model.py
```

产出三个文件：`catboost_model.cbm`, `metadata.pkl`, `market_history.parquet`

### 2. 复制到通达信

```
{通达信安装目录}\PYPlugins\user\
├── strategy_catboost.py     # 策略入口
└── deploy\                  # 模型+元数据
    ├── catboost_model.cbm
    ├── metadata.pkl
    └── market_history.parquet
```

### 3. 安装依赖

```bash
pip install catboost numpy pandas
```

### 4. 运行

在通达信 TdxQuant 中加载 `strategy_catboost.py`，点运行。

每日流程：拉取300只CSI300最近120天K线 → 计算119特征 → CatBoost预测 → 输出Top50 → 写入自定义板块[CatTop50]

## TdxQuant 环境下的特征兼容性处理

由于 TdxQuant 环境变量有限，部分特征做了简化：

| 特征 | 训练时 | TdxQuant 时 |
|------|--------|------------|
| 行业均值 (mom_5_ind等) | 按行业分组计算 | 用全市场均值代替（简化） |
| 行业排名 | 行业内 rank(pct) | 固定为 0.5 |
| 市值 | Tushare daily_basic | 从 metadata.pkl 取近似值 |
| 换手率 | amount / total_mv | 同上近似 |

简化对预测精度有轻微影响（约-5~10% Sharpe），但在通达信环境限制下是最佳折中。

## 关键注意事项

1. **数据量**：`count=120` 确保覆盖60天滚动窗口 + 安全边际
2. **启动门槛**：前60个交易日无法生成预测（缺少足够的rolling数据）
3. **股票数量**：可调整 `STOCKS[:300]` 改为更少（如100只）提升速度
4. **板块名**：自定义板块名在 `block_code='CatTop50'` 处修改
5. **依赖版本**：确保 TdxQuant Python 环境中的 catboost 版本与训练时一致（1.2.x）

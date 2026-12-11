# Qlib model_zoo 模型目录

Qlib 路径：`E:/HERMES DOC/quant/Qlib数据/qlib/qlib/contrib/model/`

## 全部可用模型

### 树模型（当前已用）
| 文件 | 类名 | 用途 |
|------|------|------|
| `xgboost.py` | XGBModel | ✅ QA191 主力 |
| `catboost_model.py` | CatBoostModel | CatBoost |
| `gbdt.py` | LGBModel | LightGBM |
| `double_ensemble.py` | DEnsembleModel | **集成包装器**，包在任何基模型外做特征扰动集成 |
| `linear.py` | LinearModel | 线性回归基准 |

### 深度学习 — 截面模型（不改数据格式，直接替换树模型）
| 文件 | 类名 | 适用场景 | 优先级 |
|------|------|---------|--------|
| `pytorch_tabnet.py` | TabnetModel | **表格数据专用**，注意力特征选择，可解释 | ⭐⭐⭐ |
| `pytorch_nn.py` | DNNModelPytorch | 简单 MLP，基准 | ⭐⭐ |
| `pytorch_general_nn.py` | — | 更灵活的 NN 封装 | ⭐ |
| `pytorch_sandwich.py` | — | Linear + NN + Linear 三明治结构 | ⭐ |

### 深度学习 — 时序模型（需将因子转为序列 [N, F, T]）
| 文件 | 类名 | 特点 |
|------|------|------|
| `pytorch_lstm.py` | LSTM | 经典 |
| `pytorch_lstm_ts.py` | LSTM (TS) | 时间序列预测版 |
| `pytorch_gru.py` | GRU | 轻量，参数少 |
| `pytorch_gru_ts.py` | GRU (TS) | 时间序列预测版 |
| `pytorch_alstm.py` | ALSTM | Attention + LSTM |
| `pytorch_alstm_ts.py` | ALSTM (TS) | 时间序列预测版 |
| `pytorch_transformer.py` | — | 自注意力 |
| `pytorch_transformer_ts.py` | — | 时间序列预测版 |
| `pytorch_localformer.py` | — | 局部注意力 Transformer |
| `pytorch_localformer_ts.py` | — | 时间序列预测版 |
| `pytorch_tcn.py` | TCN | 时序卷积 |
| `pytorch_tcn_ts.py` | TCN (TS) | 时间序列预测版 |

### 深度学习 — 需要额外数据
| 文件 | 类名 | 需要什么 |
|------|------|---------|
| `pytorch_gats.py` | GATs | 股票关系图（行业/供应链） |
| `pytorch_gats_ts.py` | GATs (TS) | 同上 + 时序 |
| `pytorch_igmtf.py` | — | 投资图谱互注意力 |
| `pytorch_krnn.py` | — | 知识图谱 + RNN |

### 其他
| 文件 | 用途 |
|------|------|
| `pytorch_adarnn.py` | 域适应（不同市场环境） |
| `pytorch_add.py` | 异常检测 |
| `pytorch_hist.py` | 历史信息建模 |
| `pytorch_sfm.py` | 状态频率记忆 |
| `pytorch_tra.py` | 时序路由适配器 |
| `pytorch_tcts.py` | TCN + Transformer 混合 |
| `highfreq_gdbt_model.py` | 高频 GBDT |

## 针对 QA191 场景（46因子，截面排序，日频）的推荐路径

1. **TabNet** — 最匹配，表格数据专用，不改数据格式
2. **DoubleEnsemble** — 包装现有 XGBoost，零成本提效
3. **GRU/LSTM** — 需将因子 reshape 为 [N, 46, T] 序列格式
4. **Transformer/Localformer** — 同上，注意力可能捕获因子间时序交互

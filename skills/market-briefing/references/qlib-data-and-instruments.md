# Qlib 数据集与历史成分股

## 来源

Microsoft Qlib 官方数据集，托管在 GitHub Releases：
- 仓库: `SunsetWolf/qlib_dataset`
- 下载: `https://github.com/SunsetWolf/qlib_dataset/releases/download/v3/qlib_data_cn_1d_latest.zip`
- 大小: ~230MB (压缩), ~35,000 文件 (解压)
- 数据范围: 2005-01-01 ~ 2020-09-25

## 文件结构

```
qlib_cn_data/
├── instruments/        # 历史指数成分股 ← 核心价值
│   ├── csi300.txt      820条 (沪深300历史成分)
│   ├── csi500.txt      2017条 (中证500历史成分)
│   ├── csi100.txt      246条
│   └── all.txt         4368条 (全A股)
├── calendars/          # 交易日历
└── features/           # OHLCV日线 (~35K文件)
```

## Instruments 格式

```
SH600000\t2005-01-01\t2020-09-25
```

每行: 代码 \t 纳入日期 \t 剔除日期

代码转换: `SH600000` → `600000.SH`, `SZ000001` → `000001.SZ`

## 使用价值

1. **Survivorship-bias-free 回测**: 按日期查询成分股，不会把后来才纳入的股票算进历史回测
2. **指数增强策略**: 在 CSI300/CSI500 成分股内选股
3. **风格暴露控制**: 精确控制组合的市值/风格暴露

## 局限性

- 数据截止 2020-09-25，之后需要 Tushare `index_weight` API (需更高积分)
- 当前 2019-2026 回测用 DB 的 `listing_date` 过滤即可
- 要做 2005-2019 的长历史回测才需要此数据集

## 下载命令

```bash
curl -L --http1.1 -o qlib_cn_data.zip \
  "https://github.com/SunsetWolf/qlib_dataset/releases/download/v3/qlib_data_cn_1d_latest.zip"
```

仅提取 instruments:
```python
import zipfile; z = zipfile.ZipFile('qlib_cn_data.zip')
for n in z.namelist():
    if 'instruments' in n or 'calendars' in n:
        z.extract(n, 'qlib_cn_data')
```

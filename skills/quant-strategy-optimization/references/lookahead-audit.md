# 未来函数（look-ahead）审计方法

> 2026-10 之前在 `E:\Quant` **一次都没做过**这项检查。
> 本文件是补上之后的完整方法，包含查出来的 4 个真问题。

---

## 为什么必须动态测，不能只读代码

未来函数的写法**看起来完全正常**：

```python
x = data["close"] / data["close"].max()        # 全样本 max = 未来
r = df.rank(pct=True)                          # 默认 axis=0 = 跨时间排名
s = s.fillna(method="bfill")                   # 用未来值填过去
f = adj / adj.iloc[-1]                         # 除以"未来最后一天"
m = counts.rolling(21, center=True).median()   # center=True 用未来窗口
```

**这五种写法代码 review 极容易漏。** 所以必须**动态测**。

---

## 决定性检验：未来扰动测试

### 原理

未来函数意味着：**t 日的值用到了 t 日之后才知道的信息**。
所以把**截断日之后的数据全部打乱**，重算，再看**截断日及之前**的值有没有变。

```
panel_A = 真实数据算因子
panel_B = 截断日之后打乱、再算因子
比较 A 与 B 在「截断日及之前」的值
  完全相同 → 无未来函数 ✅
  有差异   → 有未来函数 ❌
```

**这个测试直接检验定义本身，能抓住所有隐蔽形态。**

### 实现要点

```python
# 1) 打乱未来段：逐列在 future 段内随机置换（保留分布、破坏时序）
for k in FIELDS:                       # open/high/low/close/volume/amount/vwap
    v = real[k].copy()
    fut = v.index > cut
    arr = v.loc[fut].to_numpy().copy()
    for j in range(arr.shape[1]):
        col = arr[:, j]; m = np.isfinite(col)
        if m.sum() > 1:
            col[m] = rng.permutation(col[m])   # ← 随机置换，不是置零
    v.loc[fut] = arr

# 2) 比较：NaN 位置也要比（否则"未来影响是否缺失"查不出来）
both_nan = isnan(a) & isnan(b)
nan_mismatch = (isnan(a) != isnan(b)).sum()
rel = |a - b| / max(|a|,|b|)
n_bad = (rel > 1e-6).sum() + nan_mismatch
```

**三个易错点**：
1. **要比较 NaN 的位置**。只比数值会漏掉"未来数据改变了缺失模式"的情况。
2. **要逐列置换，不能整体置换**。整体置换会把 `close` 和 `volume` 的对应关系也打乱，测出来的差异可能来自"数据不自洽"而不是未来函数。
3. **要跑多个截断日**。单截断日只覆盖该日期前的历史。

### 脚本

```bash
# 全量因子
python E:/Quant/scripts/audit_lookahead.py --cut 2024-06-28

# 换日期复验（建议 3 个）
python E:/Quant/scripts/audit_lookahead.py --cut 2022-06-30
python E:/Quant/scripts/audit_lookahead.py --cut 2026-03-31

# 只做静态扫描（秒级，先跑这个）
python E:/Quant/scripts/audit_lookahead.py --static-only
```

**通过标准**：`❌ 否` 计数 = 0（对每个截断日）。

### 易踩的坑（实测踩过）

| 坑 | 现象 | 修正 |
|---|---|---|
| 因子返回多列 DataFrame，不是 Series | 类型检查把全部因子判成"跳过"，`0 过 0 失败` | 接受 `(Series, DataFrame)` 两种 |
| 源码里是 `pass` 的因子返回 `None` | `AttributeError: 'NoneType' object has no attribute 'loc'` | 显式跳过并记录原因 |
| 只比数值不比 NaN | 漏掉缺失模式被未来影响的情况 | `nan_mismatch` 单独计数 |

---

## 静态扫描清单

```bash
F=<要审的文件>
grep -n "shift(-"                              $F   # 直接取未来
grep -nE "\bbfill\b|method=['\"]bfill"         $F   # 用未来填过去
grep -n "center=True"                          $F   # 中心滚动
grep -nE "\.rank\(\)|\.rank\(pct"              $F   # 需确认 axis=1
grep -nE "iloc\[-1\]|transform\(['\"]last"     $F   # 前复权用了末端
grep -nE "Ref\([^,]+,\s*-"                     $EXPR # qlib 表达式里的负 Ref
```

**Alpha158 的检查方式**（qlib 表达式要单独抽出来看）：

```python
from qlib.contrib.data.handler import Alpha158
h = Alpha158(instruments="csi300", start_time="2024-01-01", end_time="2024-03-31",
             fit_start_time="2024-01-01", fit_end_time="2024-02-29")
fields, names = h.get_feature_config()
for n, e in zip(names, fields):
    for m in re.finditer(r"Ref\(([^,]+),\s*(-?\d+)\)", str(e)):
        if int(m.group(2)) < 0:
            print("❌ 负 Ref（取未来）:", n, e)
```

**注意**：标签里的负 Ref 是**正确的**（`Ref($close,-2)` 就是标签定义）。
只有**特征**里出现负 Ref 才是问题。

---

## 2026-10 实测查出的 4 个问题

### ❌ 问题 1：qlib 数据集的"前复权"用了未来最末端

`scripts/build_qlib_bin.py:137`

```python
df["factor"] = filled / filled.groupby(df["ts_code"]).transform("last")
```

`transform("last")` = **整段序列的最后一个复权因子 = 未来最末端的值**。
所以 `factor[t] = adj[t] / adj[最后一天]`——**每一天的价格水平都依赖数据末端的复权因子**。

| 影响面 | 是否受影响 |
|---|---|
| 纯比例因子（`close/open`） | ✅ 约掉，无影响 |
| **绝对水平**（`$close` 本身） | ❌ 受影响 |
| **跨股票比较**（市值、大数量级因子） | ❌ 受影响 |
| **可复现性** | ❌ **每次重转数据，全部价格变一个常数** |

**为什么之前没抓出来**：大多数价量因子是比例形式，常数约掉了，所以"结果看起来没问题"。
**但一旦引入跨股票/跨时间的绝对量比较就会出错，而且每次重建数据集都会让旧结果失效。**

**修法**：
```python
# 用数据起点（过去值）做基准，而不是末端
base = filled.groupby(df["ts_code"]).transform("first")
df["factor"] = filled / base
```

### ❌ 问题 2：`bfill` 用未来值填过去

`scripts/build_qlib_bin.py:136`：`filled = g.ffill().bfill()`

`adj_factor` 缺失时 `bfill` 用**未来的**因子填。只影响水平、不影响比例，但形式上违规。
**修法**：只用 `ffill`。

### ⚠️ 问题 3：日历筛选用了 `center=True`

`build_qlib_bin.py:114`、`fetch_gapfill.py:40`、`maintain_local_db.py:64`：
`counts.rolling(21, center=True).median()`

用未来 10 天算中位数来判断"哪天覆盖不足需要补抓"。
这是**离线数据处理决策**，不影响因子值，但让"交易日历"不是因果的。
**影响可忽略，记录在案。**

### ✅ 问题 4/5（已确认无问题）

- **国君191**：`alpha191.py` / `factor_ops.py` / `rolling.py` / `pattern_ops.py` **静态扫描零命中**
- **Alpha158**：158 个表达式**全部只用 `Ref(x, +N)` 或向过去的 rolling，无负 Ref**

---

## 定期体检建议

| 时机 | 动作 |
|---|---|
| **新增因子库** | 静态扫描 + 全量动态测试（3 个截断日） |
| **改动数据构建** | 静态扫描（重点查 `transform("last")` / `bfill` / `center=True`） |
| **每次重转数据集后** | 至少跑 1 个截断日的动态测试（确认没引入新的未来函数） |
| **上线前** | 静态 + 动态全过，并把截断日与结果记入台账 |

**判定**：`❌ 否` 计数 > 0 → **该因子必须剔除或重写，否则回测收益是假的。**

---

# 附：尺度不变性审计（未来函数之外的另一类量纲问题）

## 为什么这是同一个问题的另一面

修"复权用了未来"的时候会发现：把基准从 `adj_last` 改成 `adj_first`，
等价于给每只股票的价格乘一个**不同的常数 k**。

对比例型因子，k 约掉 → 不变。
对**水平差型**因子（`close − delay(close,5)`），k 不能约掉 → 每股放大不同倍数 →
**横截面排名改变 → 因子语义变了**。

**所以"复权口径"不是实现细节，它会改变因子选股的结果。**

## 测试方法

```python
# 把每只股票的价格乘一个随机常数 k∈[0.5, 3]，重算因子，
# 比较【横截面排名】的 Spearman 相关
k = rng.uniform(0.5, 3.0, size=n_stocks)
d_b[f] = d_a[f].mul(pd.Series(k, index=codes), axis=1)   # 只缩放价格类字段
corr = spearman(rank_A[t], rank_B[t])                     # 逐日
median(corr) > 0.9999  → 尺度不变 ✅
```

**只缩放 `open/high/low/close/vwap`，不要缩放 `volume/amount`**（那是数量不是价格）。

脚本：`E:\Quant\scripts\audit_scale_invariance.py`

## 实测（国君191，190 个因子）

| 判定 | 数量 | 占比 |
|---|---|---|
| ✅ 尺度不变（> 0.9999） | **90** | 47% |
| ⚠️ 轻度敏感（0.99~0.9999） | 20 | 11% |
| ❌ **高度敏感**（≤ 0.99） | **80** | **42%** |

最敏感：`alpha191_032` **0.769**、`016` 0.792、`064` 0.799、`154` 0.848。

## 这意味着什么

1. **47% 的因子在换复权口径后完全不变，42% 会明显改变。**
   所以"改口径只影响绝对水平"这个说法**只对了一半**——必须实测才知道比例。

2. **那 80 个因子隐藏依赖了"每股累计分红/拆股历史"。**
   后复权下累计除权多的股票价格被放大得多，水平差因子随之变大，
   在横截面排序里被系统性抬升。**这不是 bug，是因子定义本身的量纲问题**
   ——`CLOSE − DELAY(CLOSE,5)` 是"价格差"，不是"收益率"。

3. **正确的修法是让因子尺度不变**（`CLOSE/DELAY(CLOSE,5) − 1`），
   但那**改变了因子定义**，属于"变体"，必须由研究者决定，不能静默替换。

## 判定与处置

| 情形 | 处置 |
|---|---|
| 尺度不变 | 可直接用 |
| 轻度敏感 | 可用，但跨口径比较时需注明 |
| 高度敏感 | **要么改写成尺度不变形式，要么在报告里明确"该因子含量纲依赖"** |

**绝不要**：改了复权口径却不检查哪些因子受影响 —— 那等于换了因子还在跟旧结果对比。


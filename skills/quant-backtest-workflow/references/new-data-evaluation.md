# 新数据源评估工作流

> 日期: 2026-07-01 | Tushare 5120积分

## 铁律: IC先行, 不赌论文

研究论文/社区帖子声称的因子IC不可直接采信。必须自己实测验证。

## 评估流程

### Step 1: 权限测试 (1分钟)
```python
pro = ts.pro_api()
# 逐一测试目标接口, 确认返回数据非空
for api_name in ['moneyflow','hk_hold','margin_detail',...]:
    df = getattr(pro, api_name)(...)
    print(f"{api_name}: {len(df) if df is not None else 0} rows")
```

### Step 2: 小样本IC检验 (拉到数据后立即做)
- 拉1-3个月数据 (约60-120个交易日)
- 锁定目标股票池 (如CSI500)
- 构造3-5个候选因子
- 逐日计算Rank IC + T统计量
- **只有至少3个因子 |T|>2 才值得全量拉取**

### Step 3: 全量验证 (通过Step 2后)
- 拉全量历史 (2010年起)
- 体制分段IC (Pre-924 / Post-924 / Post-0409)
- 因子相关性分析 (与现有因子池)
- 回测验证

## 实测结果 (2026-07-01)

| 接口 | 状态 | IC | 结论 |
|------|------|-----|------|
| moneyflow | ✅ 权限OK, 全A 5186条/日 | ~0 (5因子全不显著) | ❌ Tushare分类与商业数据差异大 |
| margin_detail | ✅ 权限OK, 4372条/日 | fin_buy_chg IC=0.065 (T=1.38, 30天) | ⚠️ 需要更多数据验证 |
| hk_hold (北向) | ❌ SH/SZ返回空 | N/A | 接口不通 |
| hk_hold (南向) | ✅ 946条/日 | N/A | 港股通数据, A股策略不用 |
| forecast | ❌ 参数校验失败 | N/A | 可能无权限 |
| stk_holdertrade | ✅ 稀疏 (19条/日) | N/A | CSI500单日0条, 太稀疏 |
| stk_holdernumber | ✅ 125条/股票 | 未测 | 季频, 用户认为滞后 |

## 关键教训

1. **不要因为研究说IC=0.05就全量拉取** — moneyflow论文IC 0.04-0.06, 我们实测≈0
2. **Tushare数据质量因接口而异** — 资金流分类标准可能与Wind/东财不同
3. **免费接口不一定没价值** — stk_holdernumber零成本, 但需评估时效性
4. **margin_detail是唯一有希望的** — fin_buy_chg IC=0.065, 需全量验证

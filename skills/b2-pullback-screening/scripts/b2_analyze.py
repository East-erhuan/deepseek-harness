# B2 强势回调分析脚本（用法说明已注释，脚本从下方 import 起）
#
#
# 用于对单批（≤10 只）股票的日 K 线数据运行 B2 算法。
# 输入：MCP daily 返回的 JSON 数据（已保存到文件）。
# 输出：每只股票的评分和信号明细。
#
## 使用方式
#
# 1. 先用 mcp_tushareMcp_daily 获取 K 线数据（逗号分隔多只股票）
# 2. MCP 响应自动保存到 /tmp/hermes-results/call_00_*.txt
# 3. 修改下方 `DATA_FILE` 为实际文件路径
# 4. 修改 `KNOWN_RESULTS` 包含之前批次的已有结果（可选）
# 5. 运行：python3 /tmp/b2_batch.py
#
## 依赖
# - Python 3.6+，标准库即可（json, collections）
#
# ---
#
# ```python
# import json
# from collections import defaultdict
#
# ====== 配置区 ======
# DATA_FILE = "/tmp/hermes-results/call_00_PLACEHOLDER.txt"
#
# 如果之前有其他批次的结果，加在这里（会合并排名）
# KNOWN_RESULTS = [
    # (code, close, score, pullback%, pos_pct%, vol_ratio, ma20_dist%, decline_days, high_30, flags_str)
# ]
# ====================
#
# with open(DATA_FILE) as f:
#     raw = f.read()
#
# outer = json.loads(raw)
# result = json.loads(outer['result'])
#
# stocks = defaultdict(list)
# for row in result:
#     stocks[row['ts_code']].append(row)
#
# for code in stocks:
#     stocks[code].sort(key=lambda x: x['trade_date'])
#
# def ma(values, w):
#     r = []
#     for i in range(len(values)):
#         if i < w-1: r.append(None)
#         else: r.append(sum(values[i-w+1:i+1])/w)
#     return r
#
# all_results = list(KNOWN_RESULTS)
#
# for code, klines in sorted(stocks.items()):
#     if len(klines) < 60: continue
#     closes = [k['close'] for k in klines]
#     vols = [k['vol'] for k in klines]
#     pcts = [k['pct_chg'] for k in klines]
#
#     ma20 = ma(closes, 20)
#     ma60 = ma(closes, 60)
#
#     c = closes[-1]; v = vols[-1]
#     m20 = ma20[-1]; m60 = ma60[-1]
#     trend = m60 and m20 and c > m60 and m20 > m60
#
#     c120 = closes[-120:]
#     hi120, lo120 = max(c120), min(c120)
#     pos = (c - lo120)/(hi120 - lo120)*100 if hi120!=lo120 else 50
#     hi30 = max(closes[-30:])
#     pb = (hi30 - c)/hi30*100
#     avgv20 = sum(vols[-20:])/20
#     vr = v/avgv20 if avgv20>0 else 1
#     m20d = abs(c - m20)/m20*100 if m20 else 999
#     r3 = [abs(x) for x in pcts[-3:] if x<0]
#     md = max(r3) if r3 else 0
#     dd = 0
#     for i in range(len(closes)-1, 0, -1):
#         if closes[i] < closes[i-1]: dd += 1
#         else: break
#
#     score = 0; flags = []
#     if trend: score+=30; flags.append("✅趋势")
#     else: flags.append("❌趋势")
#     if pos>60: score+=15; flags.append(f"✅位阶{pos:.0f}%")
#     elif pos>40: score+=8; flags.append(f"⚠️位阶{pos:.0f}%")
#     else: flags.append(f"❌位阶{pos:.0f}%")
#     if 5<=pb<=18: score+=25; flags.append(f"✅回调{pb:.1f}%")
#     elif 3<=pb<5: score+=15; flags.append(f"⚠️浅回调{pb:.1f}%")
#     elif pb>18: score+=5; flags.append(f"⚠️深回调{pb:.1f}%")
#     else: flags.append(f"❌无回调{pb:.1f}%")
#     if m20d<=3: score+=10; flags.append(f"✅近MA20({m20d:.1f}%)")
#     if md<3: score+=8; flags.append("✅跌幅缓")
#     if vr<1: score+=7; flags.append(f"✅缩量({vr:.2f})")
#     if dd>=3: score+=5; flags.append(f"✅连跌{dd}天")
#
#     all_results.append((code, c, score, pb, pos, vr, m20d, dd, hi30, ' '.join(flags)))
#
# print("="*60)
# print("B2 强势回调策略 · 分析结果")
# print("="*60)
#
# for i, (code, c, sc, pb, pos, vr, m20d, dd, hi30, flags) in enumerate(
#     sorted(all_results, key=lambda x: x[2], reverse=True)):
#     bar = "🟢" if sc >= 70 else ("🟡" if sc >= 50 else "🔴")
#     print(f"  {i+1}. {bar} {code} 现价{c:.2f} 评分{sc}/100")
#     print(f"     30日高{hi30:.2f} 回调{pb:.1f}% 位阶{pos:.0f}% 量比{vr:.2f} MA20距{m20d:.1f}% 连跌{dd}天")
#     print(f"     {flags}")
# ```

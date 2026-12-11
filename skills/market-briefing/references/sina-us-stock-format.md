# Sina Finance US Stock API Format

## Endpoint
```
https://hq.sinajs.cn/list=gb_$dji,gb_$ixic,gb_$inx,gb_baba,gb_vxx
```

Headers required: `Referer: https://finance.sina.com.cn`, `User-Agent: Mozilla/5.0`

Encoding: **GBK** — always pipe through `iconv -f gbk -t utf-8`

## Response format
```
var hq_str_gb_<symbol>="<28 comma-separated fields>";
```

## Field layout (0-indexed)
| Index | Field | Example |
|-------|-------|---------|
| 0 | Name (Chinese) | 道琼斯 |
| 1 | Current price | 50872.1094 |
| 2 | Change % | 0.17 |
| 3 | Timestamp | 2026-06-10 06:06:45 |
| 4 | Change amount | 86.1000 |
| 5 | Open | 50814.4219 |
| 6 | High | 51260.9219 |
| 7 | Low | 50211.1211 |
| 26 | Previous close | 50786.0117 |

## US Index symbols
| Index | Sina Symbol |
|-------|-------------|
| 道琼斯 | gb_$dji |
| 纳斯达克 | gb_$ixic |
| 标普500 | gb_$inx |

## Stock symbols
Lowercase ticker: `gb_<ticker>` (e.g., `gb_baba`, `gb_aapl`)

## Notable gaps
- VIX (gb_vix) returns empty — use gb_vxx (VXX ETF) as proxy
- VXX format is identical, field 2 = % change gives direction

# A-share Concept Code Quick Reference

## Tushare Concept IDs for Common Themes

### Semiconductor / Storage
| Concept | ID | Notes |
|---------|-----|-------|
| 存储芯片 | TS572 | DRAM/NAND/Flash chip companies |
| 内存 | TS711 | DRAM-specific (subset of TS572) |
| 集成电路概念 | TS35 | Broad semiconductor |
| 国家大基金持股 | TS620 | Government fund invested |
| 第三代半导体 | TS223 | SiC/GaN |
| 硅晶圆 | TS254 | Silicon wafers |
| 光刻胶 | TS730 | Photoresist materials |
| 靶材 | TS30 | Sputtering targets |
| EDA | TS873 | Electronic design automation |
| 华为海思概念股 | TS666 | HiSilicon ecosystem |
| 中芯国际概念 | TS804 | SMIC supply chain |
| 芯片/GPU | TS870 | GPU concept (⚠️ see Pitfall 1 in SKILL.md) |
| AI芯片 | TS876 | AI chip concept |

### Computing Power / Data Center
| Concept | ID | Notes |
|---------|-----|-------|
| 数据中心 | TS488 | IDC operators |
| 云计算 | TS785 | Cloud computing |
| 边缘计算 | TS106 | Edge computing |
| 光纤 | TS729 | Optical fiber |
| 东数西算 | (check concept list) | East-West computing transfer |

### Robotics / AI
| Concept | ID | Notes |
|---------|-----|-------|
| 工业机器人 | TS543 | Industrial robots |
| 服务机器人 | TS442 | Service robots |
| 机器视觉 | TS438 | Machine vision |
| 传感器 | TS751 | Sensors |

### AIPC / AI PC (2026.6 catalyst: NVIDIA GTC Taipei + N1X RTX Spark chip)
Supply chain layers:
- **上游芯片**: NVIDIA (N1X RTX Spark), Intel, AMD, 海光信息(688041)
- **OS/软件**: 微软(ARM Windows), 金山办公(688111), 达梦数据
- **ODM/代工**: 华勤技术(603296), 龙旗科技, 工业富联(601138), 软通动力
- **PCB**: 胜宏科技, 东山精密
- **结构件**: 春秋电子(603890), 英力股份, 胜利精密
- **品牌**: 联想集团(港股), 戴尔(美股)
- **弹性排序**: 龙旗科技(小市值高弹性) > 华勤技术(全球ODM龙头,平衡) > 工业富联(大市值确定性)

Key catalyst: NVIDIA CEO Jensen Huang announced RTX Spark at GTC Taipei 2026. NVIDIA + Microsoft + ARM alliance posted identical "A new era of PC". Omdia forecast: AIPC 189M units by 2028 (79.7% penetration).

True beneficiary filter: ODM/代工(真受益) > PCB(真受益) > 结构件(间接受益) >> 品牌(不在A股) >> 软件概念(间接) >> 视觉中国等(伪受益)

---

## Verified Competitive Positioning

### AI Chips / GPUs (listed A-shares)
| Tier | Company | Code | Core Strength | Weakness |
|------|---------|------|---------------|----------|
| 1 | 海光信息 | 688041 | 深算DCU compatible with ROCm; 100B+ revenue; x86 CPU + DCU dual-line | AMD-dependency on x86 |
| 1 | 寒武纪 | 688256 | Siyuan series; cloud+edge+terminal coverage; most mature AI ecosystem | Profitability still unproven |
| 3 | 景嘉微 | 300474 | Military embedded display GPU | NOT an AI compute chip; architecture for graphics, not ML |

### Unlisted Leaders (stronger tech, no A-share ticker)
- 摩尔线程 (Moore Threads): Consumer + data center GPU, MTT series
- 壁仞科技 (Biren): General-purpose GPU, BR100 series
- 燧原科技 (Enflame): AI training/inference, YunSui series

### DRAM Supply Chain (长鑫科技 ecosystem)
| Tier | Role | Key Stocks |
|------|------|-----------|
| Direct supplier | 封测 | 深科技(000021), 通富微电(002156), 长电科技(600584) |
| Direct supplier | 设备 | 北方华创(002371), 芯源微(688037) |
| Indirect | Design | 兆易创新(603986), 紫光国微(002049) |
| Indirect | Materials | 沪硅产业(688126), 安集科技(688019), 雅克科技(002409) |

### Semiconductor Equipment (国产化率参考)

| Equipment | Market Share | Localization | Leader (A-share) | Global Leader |
|-----------|-------------|-------------|-------------------|---------------|
| 光刻机 | ~24% | ≈0%(adv) | 上海微电子(未上市) | ASML |
| 刻蚀设备 | ~20% | ~20% | 中微公司 688012 | Lam Research |
| 薄膜沉积 | ~12% | ~15% | 北方华创 002371 | Applied Materials |
| 检测量测 | ~13% | <10% | 中科飞测 688361 | KLA |
| 离子注入 | ~5% | <5% | 万业企业 600641 | Axcelis |

### Semiconductor Materials (国产化率参考)

| Material | Localization | Leader (A-share) | Japan Monopoly |
|----------|-------------|-------------------|----------------|
| 12英寸大硅片 | ~10% | 沪硅产业 688126 | 信越+SUMCO>55% |
| ArF光刻胶 | ≈5% | 彤程新材 603650 | JSR+TOK>90% |
| CMP抛光液 | ~30% | 安集科技 688019 | Cabot>30% |
| 溅射靶材 | ~40% | 江丰电子 300666 | 日矿+东曹>40% |
| HBM前驱体 | ~15% | 雅克科技 002409 | 默克+SK>50% |

### HBM Supply Chain (A-share)

| Tier | Company | Code | Role |
|------|---------|------|------|
| 封测 | 长电科技 | 600584 | 2.5D/3D TSV |
| 封测 | 通富微电 | 002156 | 2.5D封装(AMD) |
| 封测 | 太极实业 | 600667 | SK海力士合资 |
| 材料 | 雅克科技 | 002409 | HBM前驱体(核心) |
| 设备 | 中微公司 | 688012 | TSV刻蚀 |

### CPO / Optical Communications
| Tier | Company | Code | Why |
|------|---------|------|-----|
| Core | 中际旭创 | 300308 | Global optical module leader, 800G/1.6T |
| Core | 天孚通信 | 300394 | Optical components leader |
| Strong | 新易盛 | 300502 | High-speed optical modules |
| Strong | 光迅科技 | 002281 | Optical devices/modules |

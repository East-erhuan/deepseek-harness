# CPO · NPO · CoWoS · EMIB 协同技术对比

> 研究日期：2026-06-08
> 用途：AI 基础设施瓶颈分析中的先进封装/光互连技术参考

## 坐标系

四个技术解决同一个问题：AI 芯片算力增速远超 I/O 带宽增速。112Gbps PAM4 电信号在 PCB 铜线上有效传输距离 < 10cm。

- **CPO / NPO**：光信号何时与电芯片汇合
- **CoWoS / EMIB**：多芯片如何在封装内互连

两者在 CPO 上汇合——CPO 用先进封装把光引擎和 ASIC 封在一起。

## 技术速查

### CPO（Co-Packaged Optics）
- 硅光引擎（PIC+EIC）与 ASIC 共基板封装
- 电连接 < 50mm，能耗目标 < 5 pJ/bit
- 主要玩家：NVIDIA（Spectrum-X）、Broadcom（Bailly）、TSMC（COUPE）
- 瓶颈：CW 激光器高温可靠性、光纤耦合良率、不可维修

### NPO（Near-Packaged Optics）
- 光引擎在 ASIC 封装边缘但独立基板，光-电 50-100mm
- vs CPO：可单独更换光引擎、散热解耦、良率各自保证
- 定位：CPO 的保险方案，2026-2027 窗口期主力

### CoWoS（TSMC 2.5D 封装）
- 多芯片放硅中介层上，中介层提供超高密度互连
- 三个变体：CoWoS-S（全硅）、CoWoS-R（RDL）、CoWoS-L（LSI+RDL）
- HBM 必须通过 CoWoS 连 GPU，2025 月产能 ~55K 晶圆仍供不应求
- 这是 AI 芯片出货的最大物理约束之一

### EMIB（Intel 嵌入式多芯片互连桥）
- 有机基板内部嵌入局部硅桥，只在需要高密度互连处放桥
- vs CoWoS：面积几乎无限制、成本更低、灵活性更高
- 适用超大芯片异构系统，HBM 支持不如 CoWoS 成熟

## 关系图

```
可插拔光模块 ──→ NPO（过渡）──→ CPO（终极）
    │                │              │
    └── 芯片间互连依赖 CoWoS / EMIB ──┘
```

## A 股映射

- 光模块：中际旭创、新易盛、天孚通信（CPO 时代角色从模块厂变为引擎封装厂）
- CW 激光器：源杰科技、长光华芯（方向正确，离 ELS 认证有距离）
- ⚠️ PAM4 DSP：A 股无对标（Marvell/Broadcom 独占，CPO 时代核心电芯片瓶颈）
- ⚠️ 硅光代工：A 股无对标（TSMC/GF/TowerJazz 三家垄断）

## 时间线

| 2024-2025 | 可插拔 800G/1.6T + CoWoS-S |
| 2026 | NPO 小批量 + CoWoS-L 上量 |
| 2027 | CPO 早期量产（NVIDIA/Broadcom） |
| 2028+ | CPO 成为高密度互连主流 |

## 后续研究方向

1. 硅光代工：TSMC COUPE vs GF Fotonix 工艺路线差异
2. ELS 认证：源杰/长华 CW 激光器 hyperscaler 认证进度
3. CoWoS 替代产能：三星 I-Cube / Intel EMIB 客户导入
4. NPO 短期受益者：1.6T 光模块 + LPO/线性驱动方案窗口期

# Advanced Packaging & Optical Interconnect Stack

Reusable stack map for CPO, NPO, CoWoS, EMIB, and related semiconductor advanced packaging analyses.

## Unified Framework: The Interconnect Density Continuum

These four technologies solve one problem: chip I/O bandwidth can't keep up with compute growth — 112Gbps PAM4 signals die within 10cm on standard PCB.

Two axes:
- **CPO / NPO**: WHERE optics meets electronics (optical-electrical convergence)
- **CoWoS / EMIB**: HOW multiple chips connect inside a package (die-to-die interconnect)

Both merge in CPO — CPO IS advanced packaging applied to optics.

## Technology Cards

### CPO (Co-Packaged Optics)
- Optical engine (PIC+EIC) on SAME substrate as switch/network ASIC
- Electrical trace: <50mm (vs 200mm+ pluggable)
- Power target: <5 pJ/bit (pluggable ~15-20 pJ/bit)
- Key players: NVIDIA (Spectrum-X, 2026), Broadcom (Bailly 51.2T), TSMC (COUPE), Intel
- Bottlenecks: CW laser lifetime at high temp, fiber coupling yield, non-repairability
- A-share gap: NO direct comparable for optical DSP bottleneck (Marvell/Broadcom ~80% share)

### NPO (Near-Packaged Optics)
- Optical engine NEAR ASIC but NOT co-packaged — separate substrate
- Lower risk than CPO: optics replaceable independently, thermal isolation
- Already manufacturable; transitional role for 2026-2027 before CPO matures

### CoWoS (Chip-on-Wafer-on-Substrate) — TSMC
- 2.5D: chips on silicon interposer, interposer on organic substrate
- Variants: CoWoS-S (full Si interposer, H100/B200), CoWoS-R (RDL, cheaper), CoWoS-L (LSI+RDL, GB200)
- 2025 capacity: 65-75K wpm, NVIDIA takes 63%
- THE physical bottleneck for AI chip shipments — HBM REQUIRES 2.5D packaging
- 2026E: supply-demand balance

### EMIB (Embedded Multi-die Interconnect Bridge) — Intel
- Localized silicon bridges embedded IN the organic substrate (no full interposer)
- Advantages: near-unlimited area, lowest cost theoretically, highest flexibility
- Fatal flaw: no volume manufacturing capability (sub-1K wpm)
- EMIB-T (2025): optimized for HBM4, targets 24+ HBM stacks per package by 2028
- Customers: Cisco, AWS

## Competitive Dynamics

| Player | Technology | 2025 Capacity | Unique Edge |
|--------|-----------|---------------|-------------|
| TSMC | CoWoS | 65-75K wpm | Mature + volume |
| Samsung | I-Cube | ~few K wpm | HBM+packaging bundle (TSMC can't match) |
| Intel | EMIB | sub-1K wpm | Cost + flexibility |

**Key variable**: Samsung HBM3E passing NVIDIA qualification — this unlocks the HBM+packaging bundle strategy and changes the competitive landscape.

## Silicon Photonics Foundry

- **TSMC COUPE**: piggybacks on CoWoS for photonics integration. COUPE 1.0 (2024) → 2.0 3D stacking (2026). Key moat: unified packaging for optics + electronics.
- **GF Fotonix**: 45nm SOI, open PDK, strong silicon photonics design ecosystem (Ayar Labs, Lightmatter). Weakness: no advanced packaging — customers need separate packaging house.

Verdict: TSMC wins CPO mass production era. GF Fotonix owns the silicon photonics chiplet IP path.

## A-Share CW Laser ELS (External Laser Source)

Silicon can't emit light — CW lasers are the external light source for silicon photonics engines.

| Tier | Company | Status |
|------|---------|--------|
| ★★★★ | 源杰科技 (688498) | CW silicon photonics光源 mass production; 1.41B RMB order; revenue contribution verified |
| ★★ | 长光华芯 (688048) | R&D/sampling stage; primary revenue still industrial fiber lasers |
| Has exposure | 仕佳光子, 光迅科技, 光库科技 | Various photonics/chip positions |

**Key catalyst**: North American hyperscaler ELS qualification announcement — no A-share company has publicly disclosed this yet.

## NPO/LPO Near-Term Beneficiaries

- **1.6T optical module vendors** (highest certainty): 中际旭创, 新易盛, 天孚通信 → 2-3 year window before CPO disrupts pluggable
- **LPO/linear drive**: eliminates DSP, benefits module makers (reduced BOM cost). Marvell/Broadcom PAM4 DSP still gold standard.
- **CPO packaging concept**: 天孚通信 (CPO engine packaging, NVIDIA supply chain discussions)

## Timeline

| Period | Mainstream | Notes |
|--------|-----------|-------|
| 2024-2025 | Pluggable 800G/1.6T + CoWoS-S | Current主力 |
| 2026 | NPO early + 1.6T + CoWoS-L scaling | NPO penetration begins |
| 2027 | CPO early production (NVIDIA/Broadcom) | CPO ramp year 1 |
| 2028+ | CPO becomes mainstream for high-density | EMIB or COUPE foundation |

## Recurring Finding: "Bottleneck Chip Not in A-Shares"

Optical DSP (Marvell/Broadcom) and silicon photonics PIC foundry (TSMC) have NO direct A-share comparables. A-shares play in optical module packaging, CW lasers, packaging equipment, and materials. This is the single most common honest answer in AI infrastructure bottleneck analysis — do not substitute a weak comparable just to have something to say.

# Insurance Feasibility Report: Key Reference Sources

This file lists the core data sources that proved authoritative when writing the 财险展业APP feasibility report (2026-05-19). For future insurance/insurtech feasibility reports, consult these sources first before doing broad web searches.

## Internal Research (泰山保险)
- **移动端展业工具需求调研**: 1040 valid responses, Cronbach's α=0.912, KMO=0.936
  - Location: OneDrive/文档/泰山财产保险股份有限公司 移动端展业工具需求调研报告.docx
  - Converted with: `markitdown`
- **External competitive research**: 20 apps analyzed via App Store API + Huawei AppGallery
  - Location: E:\HERMES DOC\财险展业APP外部调研报告-完整版.md

## China Property Insurance Market Data
| Source | What It Provides | Frequency |
|--------|-----------------|-----------|
| 国家金融监督管理总局 (NFRA) | Official premium statistics, regulatory announcements | Monthly/Annual |
| 东吴证券 保险行业保费点评 | Monthly premium data with YoY analysis | Monthly |
| 联合资信 财产险行业分析 | Annual industry review, market concentration, trends | Annual |
| 清华大学五道口金融学院 互联网保险发展报告 | Digital penetration rates, internet insurance metrics | Annual |
| 艾瑞咨询 保险科技/AI报告 | Technology adoption trends, AI use cases | Annual |

## Insurance-Specific Regulations (Active as of 2026)
1. 《互联网保险业务监管办法》(CBIRC Order No.13, 2020)
2. 《保险销售行为管理办法》(Effective 2024-03-01)
3. 《个人信息保护法》(Effective 2021-11-01)
4. 《数据安全法》(Effective 2021-09-01)
5. 《银行保险机构数据安全管理办法》
6. 《关于规范互联网保险销售行为可回溯管理的通知》
7. 《银行保险机构个人信息保护管理办法(征求意见稿)》

## Development Cost Benchmarks (China Market, 2025-2026)
- Insurance mobile app MVP: 305-550万 RMB (12-18 person team, 6-9 months)
- Annual maintenance: 370-650万 RMB
- OCR/face recognition: 腾讯云慧眼, 阿里云金融级 (mature, 99%+ accuracy)
- E-signature: e签宝, 法大大, 上上签 (industry standard)
- Cloud: 阿里云/华为云金融专区 (required for compliance)

## Competitive Landscape (Insurance Sales Apps)
| Tier | Examples | iOS Rating | Characteristics |
|------|----------|------------|-----------------|
| Third-party leaders | 向日葵保险人, 保险师 | 4.50-4.88 | Best UX, AI features |
| Insurer Tier 1 | 创保网(平安), 快保(大童) | 4.14-4.42 | Feature-rich but heavy |
| Insurer Tier 2 | 人保V盟, 国寿天财 | 2.79-3.50 | Low ratings, UX gaps |

Key finding: Property insurance (财险) sales apps significantly lag behind life insurance (寿险) in features and UX. Non-auto insurance tools are nearly blank — this is a structural opportunity.

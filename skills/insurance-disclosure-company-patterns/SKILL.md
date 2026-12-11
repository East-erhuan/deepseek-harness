---
name: insurance-disclosure-company-patterns
description: 已知保险公司官网披露路径速查表 — 2025年度信息披露报告PDF抓取时各公司的URL模式、域名陷阱和可用性状态。与 insurance-disclosure-crawler 配套使用。
version: 1.0.0
metadata:
  hermes:
    tags: [insurance, disclosure, crawl, 保险, 信息披露]
    category: investing
---

# 保险公司披露路径速查

## 触发条件

当用户需要从保险公司官网下载年度信息披露报告PDF时，配合 `insurance-disclosure-crawler` 技能使用，先查此表获取已知路径再开始爬取。

## 已验证成功（2025年度）

### 大型中资财险
| 公司 | 披露页面URL | PDF模式 | 方法 |
|------|-----------|---------|------|
| 人保财险 | property.picc.com.cn/gkxx/ndxx/ | 直接链接 | curl |
| 平安产险 | property.pingan.com/gongkaixinxipilu/nianduxinxipilubaogao.shtml | iframe内链 | iframe+curl |
| 国寿财险 | chinalife-p.com.cn | eportal接口 | 浏览器+cookie+curl |
| 浙商财险 | zsins.com | 直接链接 | curl |
| 中华联合财险 | property.cic.cn/basicInfo/index.jhtml | 年度信息→直接PDF（u/cms/zhcaixian/路径） | 浏览器+curl |
| 大地财险 | ccic-net.com.cn/gkxxpl/ndxx/ | 详情页→upload/resources/file直链 | 浏览器+curl |
| 众安在线 | zhongan.com/channel/public/publicInfo2018.html | 年度信息→static.zhongan.com直链 | 浏览器+curl |

### 中小/外资财险（2026-08批次新增）
| 公司 | 年度信息页URL | PDF URL模式 |
|------|-------------|-------------|
| 美亚财险 | aig.com.cn/individuals/information-disclosures/annual-info | /content/dam/aig/apac/china/documents/information-disclosures/2025-info-disclosure.pdf |
| 利宝互助 | libertymutual.com.cn/nian-du-xin-xi.html | /upload/xinxipilu/利宝保险有限公司2025年年度信息披露报告.pdf |
| 东京海上 | tokiomarine.com.cn/cn/news/nd_59.htm | /UploadImage/down/file/{uuid}.pdf |
| 三井住友 | ms-ins.com.cn/BaseInfo.html?md=2 | /bocupload/{date}/{id}.pdf |
| 永安保险 | yaic.com.cn 公开信息披露→年度信息 | /uploadfile/{date}/{id}.pdf |
| 永诚财险 | alltrust.com.cn/about-us/annual-information (SPA) | 点击DT元素后跳 /file/disclosure/clause/{URL编码文件名}.pdf |
| 泰康在线 | tk.cn/zxpublicinfo2023/#/ndxx (SPA) | POST /tk-cms-api/publicInfo/getPublicInfo → qingCloudUrl |
| 天安财险 | tianan-insurance.com/annual_information/750/ | 被接管，最新披露止于2019年度 |

## 问题公司

| 公司 | URL | 问题 |
|------|-----|------|
| 都邦财险 | dbic.com.cn | 新版披露缺年度信息；旧版(gkxxjbxx.jhtml)有年度信息但只到2017 |
| 安达保险 | chubb.com.cn | 清算中，首页仅显示清算公告 |
| 国任财险 | guorenpcic.com | 间歇可达 |
| 安诚财险 | ancheng.com.cn | 持续超时 |
| 泰山保险 | taishan-ins.com / taishanproperty.com | 不可达，原域名被劫持 |

## 域名陷阱

**用户指定的域名可能是错误的公司类型：**

| 用户给的URL | 实际网站 | 说明 |
|------------|----------|------|
| generalichina.com | 中意**人寿**保险 | 非财险，是寿险公司 |
| allianz.com.cn | 安联**人寿**保险 | 非财险，是寿险公司 |

**域名后缀变化（注意：.com 后缀可能根本不是目标公司）：**
- 锦泰财险: jtai.com.cn 超时；**jtai.com 是无关网站（美国Justransform公司）**，勿当替代
- 渤海财险: bpic.com.cn 超时；**bpic.com 是无关网站（美国眼科医疗器械公司）**，勿当替代
- 中华联合财险: 正确域名是 property.cic.cn（cic.com.cn 是其他主体）

## 高效并行策略

处理多家公司时按以下步骤提高效率：

1. **批量可达性检测**: 先用 `curl` 对所有官网URL做HTTP状态码检测，分出可达/不可达
2. **交错执行**: 浏览器探索A公司时，同步用 `curl` 下载B公司已找到的PDF
3. **console优先**: 用 `browser_console` 直接 `querySelectorAll('a')` 提取所有链接，比逐层点击+snapshot快得多
4. **已知路径直达**: 当browser_console找到披露页面URL后，直接 `browser_navigate` 到该URL而非模拟点击
5. **提取链接脚本**:
   ```js
   JSON.stringify(Array.from(document.querySelectorAll('a')).filter(a =>
     a.textContent.includes('披露') || a.textContent.includes('年度') ||
     a.href.includes('disclos') || a.href.includes('.pdf')
   ).map(a => ({text: a.textContent.trim().substring(0,60), href: a.href})))
   ```

## 验证要求

- 每个下载文件用 `file <路径>` 确认是 "PDF document"
- 命名规范: `{公司简称}_2025年度信息披露报告.pdf`

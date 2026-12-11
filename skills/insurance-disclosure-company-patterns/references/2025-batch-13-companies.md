# 2025年度信息披露报告 — 13家公司批次详情

> 执行日期: 2026-08-04

## 下载成果

| # | 公司 | 验证 | PDF路径 |
|---|------|------|---------|
| 1 | 美亚财险 | PDF v1.6 | 美亚财险_2025年度信息披露报告.pdf |
| 2 | 利宝互助 | PDF v1.7 | 利宝互助_2025年度信息披露报告.pdf |
| 3 | 东京海上 | PDF v1.7 | 东京海上_2025年度信息披露报告.pdf |
| 4 | 三井住友 | PDF v1.5, 42p | 三井住友_2025年度信息披露报告.pdf |

保存目录: `E:/HERMES DOC/02_保险工作/同业信息披露/2025年度/`

## 逐家公司发现日志

### 美亚财险 (aig.com.cn)
1. 首页有"公开信息披露"导航链接
2. Cookie弹窗先accept
3. 披露页面是SPA，snapshot显示内容为空
4. browser_console提取到年度信息页URL: `/individuals/information-disclosures/annual-info`
5. 直接navigate到该URL，列表第一项即"2025年度信息披露报告"
6. PDF: `/content/dam/aig/apac/china/documents/information-disclosures/2025-info-disclosure.pdf`

### 利宝互助 (libertymutual.com.cn)
1. 首页有"公开信息披露"导航
2. 点击后显示"公司概况"页，没有年度信息
3. browser_console提取到年度信息页URL: `/nian-du-xin-xi.html`
4. 直接navigate，列表有"2025年年度信息披露报告"
5. PDF: `/upload/xinxipilu/利宝保险有限公司2025年年度信息披露报告.pdf`

### 东京海上 (tokiomarine.com.cn)
1. 首页底部"公开信息披露" → "年度信息"
2. 年度信息URL: `/cn/news/nd_59.htm`
3. 列表第一项即"2025年度信息披露报告（2026年4月29日）"
4. PDF: `/UploadImage/down/file/e77b6800-0940-4d58-aaab-c8a48179b872.pdf`

### 三井住友 (ms-ins.com.cn)
1. 首页底部有"年度信息"链接（在footer DescriptionList中）
2. href指向: `/BaseInfo.html?md=2#base2`
3. 但直接navigate到`?md=2`仍显示基本信息，需点击"年度信息"tab
4. 年度信息列表在基本信息下方，有"2025年年度信息披露报告（20260428）"
5. PDF: `/bocupload/2026/04/28/17773358995909xnm6p.pdf`

### 都邦财险 (dbic.com.cn) — 未完成
1. 新版披露页(`/gkjbxx.jhtml`)只有产品清单、治理概要、概况
2. 旧版披露页(`/gkxxjbxx.jhtml`)有"年度信息"标签
3. 旧版年度信息列表止于2017年，无2025年报告
4. 需进一步探索新版网站或联系公司确认

### 安达保险 (chubb.com.cn) — 清算
1. 首页仅显示"安达保险有限公司清算公告"
2. 所有常见披露路径返回404
3. 结论: 2025年度报告不存在

### 中意财险 (generalichina.com) — 公司类型错误
1. 网站实际是"中意人寿保险有限公司"
2. 用户指定的URL对应的是寿险公司，非财险
3. 真正的"中意财险"需要确认域名

### 安联财险 (allianz.com.cn) — 公司类型错误
1. 网站实际是"安联人寿保险有限公司"
2. 页面有"年度信息"链接但href为空（JS驱动），且是寿险
3. 真正的"安联财险"需要确认域名

### 不可达公司
- 国任财险(guorenpcic.com): 先超时后可达(HTTP 200)，待浏览器打开
- 安诚财险(ancheng.com.cn): 持续超时
- 锦泰财险(jtai.com.cn): 超时，jtai.com可达
- 渤海财险(bpic.com.cn): 超时，bpic.com可达
- 泰山保险(taishan-ins.com): 超时；taishanproperty.com已被色情网站劫持

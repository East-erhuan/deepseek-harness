---
name: corporate-website-disclosure-crawling
description: 批量爬取中国公司官网"公开信息披露/年度信息"栏目的披露文件PDF（保险、上市公司、金融机构）。覆盖传统HTML、Vue/React SPA+session验证、iframe嵌入、AEM/CMS、JS菜单导航、CMS上传直链六种官网形态，以及域名失效、软404、受保护API等反爬场景。触发：用户要收集同业披露报告、年报、监管文件做对比分析时。
version: 1.0.0
metadata:
  hermes:
    tags: [crawler, disclosure, pdf, 爬虫, 信息披露, 年报]
    category: investing
---

# 公司官网披露文件爬取

## 触发条件

当用户需要收集公司（保险/金融/上市公司）的年度信息披露报告、年报、监管披露文件，用于同业对比或行业研究时使用。

> **下载完成后**：提取财务指标（应收保费率等）的完整方法论见 `references/financial-statement-parsing.md` —— 核心：不是所有公司都用了IFRS17新准则（旧准则有独立"应收保费"科目可直接提取，新准则无），且报表单位可能不同（元/千元/百万元），必须逐份检测。

## 数据源特点

中国保险公司依据《保险公司信息披露管理办法》在官网"公开信息披露"-"年度信息"栏目披露年度报告；上市公司依据监管要求在官网或巨潮资讯披露年报。各公司官网技术栈差异大，抓取方法需按场景分类。

## 六种官网形态与对应解法

### 场景一：传统HTML官网（curl直下）

**示例：人保财险** — 年度信息列表页 https://property.picc.com.cn/gkxx/ndxx/ ，PDF直链 curl 下载。
```bash
curl -sL -A "Mozilla/5.0 (Windows NT 10.0; Win64; x64)" "<pdf_url>" -o "<路径>.pdf"
```
常见URL模式（需探测）：/gkxx/ndxx/、/gongkaixinxipilu/...（平安）、/xxpl/ndxx/、/aboutus/xxpl/、/publicinfo/ 等。

### 场景二：Vue/React SPA + session验证（国寿财险模式）

**症状**：curl直接下载返回HTML而非PDF；浏览器直接访问PDF链接报ERR_ABORTED；页面是SPA(#/路由)。

**解法**：
1. browser_navigate 打开官网，等SPA加载
2. browser_console 用 fetch + credentials:'include' 验证PDF可获取（检查前4字节是 %PDF）
3. browser_console 取 `document.cookie` 拿到 session cookie
4. curl 带 cookie + Referer 下载：
   ```bash
   curl -sL -A "Mozilla/5.0" -H "Cookie: <cookie>" -H "Referer: https://<域名>/" "<pdf_url>" -o out.pdf
   ```
5. 实例：国寿财险 https://www.chinalife-p.com.cn/eportal/site/file/download?fileId=... 关键cookie是 8PHkpr8y=

### 场景三：iframe 嵌入列表（平安模式）

**症状**：披露列表在 iframe 内，普通 DOM 查不到。
```js
(() => { const f = document.querySelector('iframe'); const doc = f.contentDocument; return JSON.stringify(Array.from(doc.querySelectorAll('a')).filter(a=>a.textContent.includes('2025')).map(a=>a.href)); })()
```

### 场景四：AEM/CMS 系统（美亚模式）

**症状**：页面是SPA但HTML源码里藏着PDF链接。
```bash
curl -sL -A "Mozilla/5.0" "<官网>" | grep -oE 'https?://[^"]*\.pdf' | head
```

### 场景五：JS菜单导航到真实URL（太保产险模式）

**症状**：菜单项 `href="javascript:void(0)"` + `target="_blank"`，点击通过JS在新标签页导航到真实地址；SPA路由，curl探测无关键词（软404）。

**解法**：
1. browser_console monkey-patch 捕获 window.open，或点击后观察 location.href
2. 从已知 URL 模式推断同站其他栏目（太保：`gkxxbl/jbxx/gsgk/` → `gkxxbl/ndxx/`）
3. 点击报告标题后页面导航到 PDF 直链 `/upload/resources/file/<日期>/<id>.pdf`，curl 下载

**实例**：太保产险2025年度报告 = https://www.cpic.com.cn/xccbx/gkxxbl/ndxx/ → https://www.cpic.com.cn/upload/resources/file/2026/04/30/95654.pdf

### 场景六：CMS上传目录直链（华安模式）

**症状**：传统CMS，年度信息页直接列出PDF链接。

**解法**：curl 抓列表页，正则提取 `/upload/cms/shop/YYYYMM/xxx.pdf` 链接。注意华安保险 `/xxpl/ndxx/` 是临时披露列表，年度信息在 `/shop/about/gszl/`——容易走错。

**实例**：华安保险2025年度报告 = https://www.sinosafe.com.cn/upload/cms/shop/202604/28173656k4yf.pdf

### 场景七：SPA列表 API 挖掘（泰康在线模式）★2026-08新解法

**症状**：SPA页面 body.innerText 能看到报告标题列表，但元素是 Vue 组件（SPAN/DIV + @click），无 `<a href>`；点击后跳 about:blank 或触发下载，拿不到直链。**不要放弃——API 挖掘可行。**

**解法（从打包 JS 挖接口）**：
1. 抓 app 入口 JS：`curl "<域名>" | grep -oE 'src="[^"]*\.js"'`
2. 在 JS 里搜 API 路径：`grep -oE 'url:"[^"]{5,80}"' app.js | grep -iE "public|info|ndxx|list"`；懒加载组件 JS（如 `ndxx-DgRGIHW1.js`）里往往直接就是数据请求代码
3. 找 baseURL 变量定义（如 `CommonPath=\`${location.origin}\``），拼出完整端点
4. **注意接口可能是 POST**（GET 会返回 405 Method Not Allowed）：
   ```bash
   curl -sL -X POST -H "Content-Type: application/json" "https://<域名>/<api端点>" -d '{"columnCode":"tk01_ndxx","pageNum":1,"pageSize":300}'
   ```
5. 解析 JSON 拿 PDF 直链字段（泰康是 `qingCloudUrl`）→ curl 下载

**实例**：泰康在线 `POST /tk-cms-api/publicInfo/getPublicInfo`，body `{"columnCode":"tk01_ndxx","pageNum":1,"pageSize":300}`，返回 `data.list[].qingCloudUrl` = PDF 直链（`https://www.tk.cn/cms-zx/20260429/43a98c31e0b44299bd3be51e517bb17c.pdf`）。**此模式可复用到任何"列表是 Vue 组件、无 href"的保险/金融披露站**——挖 JS 找接口，比猜 URL 高效得多。

### 场景八：点击即跳转 PDF（永诚财险模式）★2026-08新解法

**症状**：SPA 列表项是 DT/SPAN 元素，点击后当前页导航到 PDF URL（不是新窗口、不触发下载）。

**解法**：
```js
// 找到元素点击，再读跳转后的 URL —— 就是 PDF 直链
(() => { const el = Array.from(document.querySelectorAll('*')).find(el => el.textContent.includes('<报告名>') && el.children.length === 0); el.click(); return 'clicked'; })()
// 然后 JSON.stringify(window.location.href)
```
**实例**：永诚财险点击"2025年度信息披露报告-网络版"的 DT 元素后，URL 变为 `https://www.alltrust.com.cn/file/disclosure/clause/<URL编码文件名>.pdf`。

## 批量处理策略

**不要用子代理逐家爬**（每家50次API限制，探索1-2家就耗尽；JS渲染网站需要交互式浏览器）。正确做法：
1. 主代理手动跑通1-2家典型公司，确认模式
2. 对已知URL模式的公司，用 curl 批量探测+下载脚本
3. 对需要session/JS的公司，逐个用"浏览器拿cookie→curl下载"

## 关键陷阱

1. **下载后必须验证**：`file <路径>` 确认是 "PDF document"，不是HTML。子代理曾把国寿的HTML当PDF保存（106KB假文件）。
2. **软404**：curl 探测返回200不代表页面有效——很多站对任意路径返回200。必须检查页面内容是否含目标关键词（"年度/信息披露"）。
3. **域名失效/被劫持**：泰山保险 taishanproperty.com 已失效被色情网站抢注；英大泰和/紫金财险官网连接拒绝。访问前先验证域名归属，遇到成人内容立即停止。
4. **集团 vs 子公司**：华泰 ehuatai.com 是集团站，披露的是集团报告非财险；安联 allianz.com.cn 实际是寿险公司。确认目标主体。
5. **curl下载带UA**：很多官网无UA返回403。
6. **SPA列表无href时挖API（泰康在线已验证可行）**：不要直接判定"SPA难搞"放弃——按场景七从打包JS挖POST接口，泰康在线就是这样拿到PDF直链的。只有挖不到接口且无点击跳转时才标记跳过。
7. **外资公司**：披露入口可能叫 Public Disclosure / Annual Report，或官网实际是寿险主体。

## 已知保险官网状态（2026-08收集）

| 公司 | 官网 | 披露路径 | 状态 |
|------|------|----------|------|
| 人保财险 | property.picc.com.cn | /gkxx/ndxx/ | ✅ curl直下 |
| 平安产险 | property.pingan.com | /gongkaixinxipilu/nianduxinxipilubaogao.shtml | ✅ iframe+curl |
| 太保产险 | cpic.com.cn | /xccbx/gkxxbl/ndxx/ | ✅ JS导航→upload直链 |
| 国寿财险 | chinalife-p.com.cn | Vue SPA eportal接口 | ✅ 带cookie |
| 华安保险 | sinosafe.com.cn | /shop/about/gszl/ | ✅ CMS直链 |
| 华泰财险 | ehuatai.com | 集团报告非财险 | ⚠️ |
| 浙商财险 | zsins.com | | ✅ |
| 美亚财险 | aig.com.cn | /content/dam/aig/apac/china/documents/information-disclosures/ | ✅ curl抓HTML |
| 中华联合财险 | property.cic.cn | /basicInfo/index.jhtml → 年度信息 | ✅ 直接PDF |
| 大地财险 | ccic-net.com.cn | /gkxxpl/ndxx/ | ✅ 详情页→upload直链 |
| 众安在线 | zhongan.com | /channel/public/publicInfo2018.html | ✅ 年度信息→static.zhongan.com直链 |
| 利宝互助 | libertymutual.com.cn | /nian-du-xin-xi.html | ✅ 直接PDF |
| 东京海上 | tokiomarine.com.cn | /cn/news/nd_59.htm | ✅ 直接PDF |
| 三井住友 | ms-ins.com.cn | /BaseInfo.html?md=2 | ✅ 直接PDF |
| 永诚财险 | alltrust.com.cn | /about-us/annual-information (SPA) | ✅ 点击跳PDF（场景八） |
| 天安财险 | tianan-insurance.com | /annual_information/750/ | ⚠️ 被接管，最新披露止于2019年度 |
| 安达保险 | chubb.com.cn | 清算中 | ❌ 仅清算公告 |
| 泰康在线 | tk.cn | /zxpublicinfo2023/#/ SPA | ✅ API挖掘（场景七） |
| 泰山保险 | （原 taishanproperty.com 已劫持） | | ⚠️ 需用户确认官网 |

## 完成标准

- 每个PDF用 `file` 验证是有效PDF
- 命名规范：<公司简称>_2025年度信息披露报告.pdf
- 保存到用户指定目录（保险场景：E:\HERMES DOC\02_保险工作\同业信息披露\2025年度\）
- 输出收集清单（成功：文件大小 / 失败：原因），供用户核对

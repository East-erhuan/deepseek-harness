---
name: insurance-disclosure-crawler
description: 批量抓取中国保险公司官网"公开信息披露-年度信息"栏目的年度信息披露报告PDF。覆盖大型财险公司（人保/平安/国寿/太保等）和中小型公司，处理Vue SPA、session验证、iframe嵌入、域名失效等多种反爬场景。
version: 1.0.0
metadata:
  hermes:
    tags: [crawler, insurance, disclosure, pdf, 保险, 信息披露]
    category: investing
---

# 保险公司年度信息披露报告爬取

## 触发条件

当用户需要收集保险公司的年度信息披露报告（用于同业对比分析、行业研究）时使用。

## 数据源特点

所有保险公司依据《保险公司信息披露管理办法》在官网"公开信息披露"-"年度信息"栏目披露年度报告，PDF直链。各公司官网技术栈不同，抓取方法需分场景。

## 核心方法

### 场景一：传统HTML官网（直接可curl）

**示例：人保财险**
```
1. 年度信息列表页: https://property.picc.com.cn/gkxx/ndxx/
2. 找"二零二五年度信息披露报告"链接 → PDF直链
3. curl下载: curl -sL -A "Mozilla/5.0 (Windows NT 10.0; Win64; x64)" "<pdf_url>" -o "<路径>.pdf"
```

常见URL模式（需探测）：
- /gkxx/ndxx/ （人保）
- /gongkaixinxipilu/nianduxinxipilubaogao.shtml （平安）
- /xxpl/ndxx/、/aboutus/xxpl/、/publicinfo/ 等

### 场景二：Vue/React SPA + session验证（国寿财险模式）

**症状**：curl直接下载返回HTML而非PDF；浏览器直接访问PDF链接报ERR_ABORTED；页面是SPA(#/路由)。

**解法（关键）**：
1. 用 browser_navigate 打开官网，等SPA加载
2. browser_console 执行 fetch 验证PDF可获取：
   ```js
   (async () => { const r = await fetch('<pdf_url>', {credentials:'include'}); const b = await r.blob(); const buf = await b.arrayBuffer(); const u = new Uint8Array(buf); return JSON.stringify({head: String.fromCharCode(u[0],u[1],u[2],u[3]), size: buf.byteLength}); })()
   ```
   head 应为 "%PDF"
3. browser_console 执行 `document.cookie` 获取 session cookie
4. 用 curl 带 cookie 下载：
   ```
   curl -sL -A "Mozilla/5.0" -H "Cookie: <cookie>" -H "Referer: https://<域名>/" "<pdf_url>" -o out.pdf
   ```
5. 国寿财险实例：PDF接口 https://www.chinalife-p.com.cn/eportal/site/file/download?fileId=... ，关键cookie是 8PHkpr8y=

### 场景三：iframe 嵌入列表（平安模式）

**症状**：年度报告列表在 iframe 内，普通 DOM 查不到。

**解法**：
```js
// 从iframe拿链接
(() => { const f = document.querySelector('iframe'); const doc = f.contentDocument; return JSON.stringify(Array.from(doc.querySelectorAll('a')).filter(a=>a.textContent.includes('2025')).map(a=>a.href)); })()
```

### 场景四：AEM/CMS 系统（美亚模式）

**症状**：页面是SPA，但HTML源码里藏着PDF链接。

**解法**：curl 直接抓首页HTML，grep "pdf\|disclosure" 找 /content/dam/ 路径：
```
curl -sL -A "Mozilla/5.0" "<官网>" | grep -oE 'https?://[^"]*\.pdf' | head
```

## 批量处理策略

**不要用子代理逐家爬**（每家50次API限制，探索1-2家就耗尽，且JS渲染网站需要交互式浏览器）。

正确做法：
1. 主代理手动跑通1-2家典型公司，确认模式
2. 对已知URL模式的公司，用 curl 批量探测+下载脚本
3. 对需要session/JS的公司，逐个用"浏览器拿cookie→curl下载"

## 已知公司官网与状态（2026-08收集）

| 公司 | 官网 | 披露路径 | 状态 |
|------|------|----------|------|
| 人保财险 | property.picc.com.cn | /gkxx/ndxx/ | ✅ curl直下 |
| 平安产险 | property.pingan.com | /gongkaixinxipilu/nianduxinxipilubaogao.shtml | ✅ iframe+curl |
| 国寿财险 | chinalife-p.com.cn | Vue SPA, eportal接口 | ✅ 带cookie |
| 华泰财险 | ehuatai.com | 注意是集团报告非财险 | ⚠️ |
| 浙商财险 | zsins.com | | ✅ |
| 美亚财险 | aig.com.cn | /content/dam/aig/apac/china/documents/information-disclosures/ | ✅ curl抓HTML |
| 泰山保险 | taishanproperty.com | **域名已失效被色情网站劫持** | ⚠️ 需用户确认官网 |

## 关键陷阱

1. **下载后必须验证**：`file <路径>` 确认是 "PDF document"，不是HTML。子代理曾把国寿的HTML当PDF保存。
2. **泰山保险官网已劫持**：www.taishanproperty.com 返回成人内容，不是泰山保险官网。不要在未确认时访问，需用户提供正确域名。
3. **华泰财险**：ehuatai.com 是华泰保险集团站，披露的是集团报告，华泰财险子公司可能有单独站点。
4. **英大泰和/紫金财险**：官网域名连接拒绝/超时，可能已停用。
5. **curl下载要带UA**：很多官网无UA返回403。
6. **外资公司**：美亚/安联/利宝等官网可能用英文（Public Disclosure / Annual Report），或网站实际是寿险公司（如 allianz.com.cn 是安联人寿）。

## 完成标准

- 每个PDF用 `file` 验证是有效PDF
- 命名规范：<公司简称>_2025年度信息披露报告.pdf
- 保存目录：E:\HERMES DOC\02_保险工作\同业信息披露\2025年度\

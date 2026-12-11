# 政策/激励方案发布类讲话稿 — 两页PPT配方与QA fallback

源自 2026-08 泰山保险《2026年营销专项激励方案》全辖大晨会交付。适用：宣布政策/方案/考核办法的晨会讲话配套 PPT，深蓝+金国企风格，两页结构。

## 一、PPT 结构（两页）

### 第1页 封面
- 背景：深藏蓝 `#12284A`
- 顶部 0.12in 金色细条 `#C9A227`（全宽）
- 主标题 44pt 白 微软雅黑：方案名称
- 副标题 30pt 浅金 `#E8D48B` 字距8："正 式 发 布"
- 底部信息 16pt `#9DB2D8`：全辖视频大晨会 · 日期
- 右下角两个金色圆点装饰

### 第2页 核心导向
- 顶部深蓝条 1.25in 高，标题 32pt 白："方案核心导向"
- 三张卡片（roundRect，白底 `#FFFFFF`，边线 `#D5DEEA`）：
  - 卡片尺寸 3.7 x 4.3in，间距 0.45in，起点 (0.9, 1.75)
  - 每卡：金色小横条 + 序号 01/02/03（金 26pt 粗体）+ 标题（深蓝 `#1B3A6B` 22pt 粗体）+ 描述（灰 `#5A6B85` 16pt，行距1.5）
  - 三卡内容示例：两类奖项 / 激励导向 / 庄严承诺
- 底部深蓝条 0.95in 高：标语居中 22pt 浅金 字距3（"吹响冲锋号 · 决胜优化突破年"）

## 二、pptxgenjs 生成要点

```js
const pptxgen = require("pptxgenjs");
const pptx = new pptxgen();
pptx.defineLayout({ name: "WIDE", width: 13.333, height: 7.5 });
pptx.layout = "WIDE";
// 背景: s1.background = { color: NAVY };
// 圆角卡片: pptx.ShapeType.roundRect + rectRadius: 0.12
// 字距: charSpacing: 8
// 运行: NODE_PATH=$(npm root -g) node make_ppt.js
```

字体用微软雅黑（公司电脑标配）。交付后提醒用户用 PowerPoint 打开确认字体。

## 三、QA fallback（无 soffice 时）

`soffice` 不可用时（WSL 常见），无法走 转PDF→图片→视觉检查 的标准流程。
用 python-pptx 程序化检查（venv: `E:/Deepseek Harness Doc/02-量化环境/.venv/Scripts/python.exe`，需 `pip install python-pptx`）：

```python
from pptx import Presentation
SLIDE_W = 13.333 * 914400; SLIDE_H = 7.5 * 914400
prs = Presentation("out.pptx")
issues = []
for si, slide in enumerate(prs.slides, 1):
    for shape in slide.shapes:
        l, t, w, h = shape.left, shape.top, shape.width, shape.height
        r, b = l + w, t + h
        if l < -10000 or t < -10000 or r > SLIDE_W + 10000 or b > SLIDE_H + 10000:
            issues.append(f"S{si} OUT_OF_BOUNDS")
    # 文本框互相重叠粗查
    shapes = [s for s in slide.shapes if s.has_text_frame and s.text_frame.text.strip()]
    for i in range(len(shapes)):
        for j in range(i+1, len(shapes)):
            a, c = shapes[i], shapes[j]
            ax1, ay1, ax2, ay2 = a.left, a.top, a.left+a.width, a.top+a.height
            bx1, by1, bx2, by2 = c.left, c.top, c.left+c.width, c.top+c.height
            if min(ax2,bx2) - max(ax1,bx1) > 0 and min(ay2,by2) - max(ay1,by1) > 0:
                issues.append(f"S{si} OVERLAP")
print(issues or "NO ISSUES")
```

检查项：元素越界、文本框重叠。注意：文字压色块（如底部标语在深蓝条上）是有意设计，不算重叠。

## 四、配套交付物

- 讲话稿 .md + .docx 双份（docx 用 python-docx：标题方正小标宋 22pt，正文仿宋 16pt 行距28pt 首行缩进32pt）
- PPT .pptx
- 路径：`E:\HERMES DOC\02_保险工作\`（用户默认保险工作目录）

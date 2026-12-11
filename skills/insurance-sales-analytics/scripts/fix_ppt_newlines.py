# -*- coding: utf-8 -*-
"""修复PPT中字面\\n未转义为换行的问题

背景：向 gen_ppt.py 这类脚本用 patch 工具插入含 \\n 的 Python 字符串时，
patch 可能把换行转义成字面反斜杠n，导致 python-pptx 生成的文本框显示
字面 "\\n" 而不是换行符。

用法：
    python fix_ppt_newlines.py <path.pptx>

原理：python-pptx 的 run.text 赋值 "\n" 会自动拆成多段落，
因此只需把字面 "\\n"（两个字符）替换为真 "\n"（换行符）。
"""
import sys
from pptx import Presentation


def main():
    if len(sys.argv) < 2:
        print("usage: python3 fix_ppt_newlines.py <path.pptx>")
        sys.exit(1)
    path = sys.argv[1]
    prs = Presentation(path)
    fixed = 0
    for slide in prs.slides:
        for shape in slide.shapes:
            if not shape.has_text_frame:
                continue
            tf = shape.text_frame
            needs = any("\\n" in r.text for p in tf.paragraphs for r in p.runs)
            if not needs:
                continue
            for p in tf.paragraphs:
                for r in p.runs:
                    if "\\n" in r.text:
                        r.text = r.text.replace("\\n", "\n")
                        fixed += 1
    prs.save(path)
    print(f"fixed runs: {fixed}")

    # 验证
    prs2 = Presentation(path)
    bad = 0
    for slide in prs2.slides:
        for shape in slide.shapes:
            if shape.has_text_frame:
                for p in shape.text_frame.paragraphs:
                    for r in p.runs:
                        if "\\n" in r.text:
                            bad += 1
    print(f"remaining literal \\\\n: {bad}")
    sys.exit(1 if bad else 0)


if __name__ == "__main__":
    main()

# -*- coding: utf-8 -*-
"""公文格式 docx 生成模板（2026-08 预算执行通知实战提炼）。

用法：复制本文件，改标题/正文内容后运行：
    E:/Deepseek Harness Doc/02-量化环境/.venv/Scripts/python.exe gen_gongwen_notice.py

关键点：
- 中文 run 必须设置 w:eastAsia 字体（set_run helper）
- 页边距/字号/行距符合党政机关公文格式（标题小标宋22pt、正文仿宋三号、黑体一级、楷体二级）
- 页脚 PAGE 域
"""
from docx import Document
from docx.shared import Pt, Cm
from docx.enum.text import WD_ALIGN_PARAGRAPH
from docx.enum.table import WD_TABLE_ALIGNMENT
from docx.oxml.ns import qn


def set_run(run, name='仿宋_GB2312', size=16, bold=False):
    run.font.name = 'Times New Roman'
    run._element.rPr.rFonts.set(qn('w:eastAsia'), name)
    run.font.size = Pt(size)
    run.bold = bold


def add_para(doc, text, font='仿宋_GB2312', size=16, bold=False, align=None,
             indent=True, space_after=0):
    p = doc.add_paragraph()
    if align is not None:
        p.alignment = align
    if indent:
        p.paragraph_format.first_line_indent = Pt(size * 2)
    p.paragraph_format.line_spacing = Pt(28)
    p.paragraph_format.space_after = Pt(space_after)
    run = p.add_run(text)
    set_run(run, font, size, bold)
    return p


def add_page_number_footer(sec):
    fp = sec.footer.paragraphs[0]
    fp.alignment = WD_ALIGN_PARAGRAPH.CENTER
    run = fp.add_run()
    fld1 = run._element.makeelement(qn('w:fldChar'), {qn('w:fldCharType'): 'begin'})
    instr = run._element.makeelement(qn('w:instrText'), {qn('xml:space'): 'preserve'})
    instr.text = 'PAGE'
    fld2 = run._element.makeelement(qn('w:fldChar'), {qn('w:fldCharType'): 'end'})
    run._element.append(fld1)
    run._element.append(instr)
    run._element.append(fld2)
    for r in fp.runs:
        r.font.size = Pt(14)


def make_doc():
    doc = Document()
    sec = doc.sections[0]
    sec.page_width = Cm(21)
    sec.page_height = Cm(29.7)
    sec.top_margin = Cm(3.7)
    sec.bottom_margin = Cm(3.5)
    sec.left_margin = Cm(2.8)
    sec.right_margin = Cm(2.6)
    return doc, sec


if __name__ == '__main__':
    doc, sec = make_doc()
    add_page_number_footer(sec)

    # 标题（长标题分两行）
    add_para(doc, '关于做好2026年7月末销售人力成本率',
             font='方正小标宋简体', size=22, align=WD_ALIGN_PARAGRAPH.CENTER, indent=False)
    add_para(doc, '超预算原因分析及预算管控工作的通知',
             font='方正小标宋简体', size=22, align=WD_ALIGN_PARAGRAPH.CENTER, indent=False)
    add_para(doc, '', indent=False)

    # 主送
    add_para(doc, '各分公司、各中心支公司：', indent=False)
    # 正文
    add_para(doc, '……正文……')
    # 一级标题
    add_para(doc, '一、各机构销售人力成本率执行情况', font='黑体')
    # 表格（Table Grid，表头黑体12pt，内容仿宋12pt）
    table = doc.add_table(rows=2, cols=4, style='Table Grid')
    table.alignment = WD_TABLE_ALIGNMENT.CENTER
    # 二级标题
    add_para(doc, '（一）深入分析超预算原因', font='楷体_GB2312', bold=True)
    # 落款
    add_para(doc, '营销管理部', align=WD_ALIGN_PARAGRAPH.RIGHT, indent=False)
    add_para(doc, '2026年8月10日', align=WD_ALIGN_PARAGRAPH.RIGHT, indent=False)

    out = 'E:/HERMES DOC/02_保险工作/out.docx'
    doc.save(out)
    print('saved:', out)

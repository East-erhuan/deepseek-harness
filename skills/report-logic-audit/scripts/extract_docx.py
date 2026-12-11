# -*- coding: utf-8 -*-
"""提取docx全文（段落+表格）为markdown，用于审查和重写
用法: python3 extract_docx.py <输入.docx> <输出.md>
"""
import sys
from docx import Document
from docx.table import Table
from docx.text.paragraph import Paragraph
from docx.oxml.ns import qn

def extract_docx(src, out):
    doc = Document(src)
    body = doc.element.body
    lines = []
    for child in body.iterchildren():
        if child.tag == qn('w:p'):
            p = Paragraph(child, doc)
            t = p.text.strip()
            if not t:
                continue
            style = p.style.name if p.style else ''
            if '一级标题' in style:
                lines.append(f'\n## {t}\n')
            elif '二级标题' in style:
                lines.append(f'\n### {t}\n')
            elif '三级标题' in style:
                lines.append(f'\n#### {t}\n')
            else:
                lines.append(t)
        elif child.tag == qn('w:tbl'):
            tbl = Table(child, doc)
            md_rows = []
            for row in tbl.rows:
                cells = [c.text.strip().replace('|', '\\|').replace('\n', ' ') for c in row.cells]
                md_rows.append('| ' + ' | '.join(cells) + ' |')
            if md_rows:
                lines.append('\n' + '\n'.join(md_rows) + '\n')
    with open(out, 'w', encoding='utf-8') as f:
        f.write('\n'.join(lines))
    print(f'SAVED {out} lines: {len(lines)}')

if __name__ == '__main__':
    extract_docx(sys.argv[1], sys.argv[2])

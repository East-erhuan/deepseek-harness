#!/usr/bin/env python3
"""Convert markdown to .docx with basic formatting: headings, bold, tables, hr."""
import re
import sys
from docx import Document
from docx.shared import Pt
from docx.enum.text import WD_ALIGN_PARAGRAPH

def convert(md_path, docx_path):
    with open(md_path, "r", encoding="utf-8") as f:
        content = f.read()

    doc = Document()
    style = doc.styles['Normal']
    style.font.name = '微软雅黑'
    style.font.size = Pt(11)

    sections = content.split('\n\n')

    for section in sections:
        section = section.strip()
        if not section:
            continue
        
        if section.startswith('# ') and not section.startswith('## '):
            p = doc.add_paragraph()
            run = p.add_run(section[2:])
            run.bold = True
            run.font.size = Pt(22)
            p.alignment = WD_ALIGN_PARAGRAPH.CENTER
            continue
        
        if section.startswith('## '):
            p = doc.add_paragraph()
            run = p.add_run(section[3:])
            run.bold = True
            run.font.size = Pt(16)
            continue
        
        if section.strip() == '---':
            doc.add_paragraph('─' * 50)
            continue
        
        # Table detection
        if '|' in section and section.count('|') >= 4:
            lines = section.strip().split('\n')
            data_lines = [l for l in lines if '---' not in l]
            if len(data_lines) >= 1:
                cells_per_row = len(data_lines[0].strip('|').split('|'))
                table = doc.add_table(rows=len(data_lines), cols=cells_per_row)
                table.style = 'Light Grid Accent 1'
                for r, line in enumerate(data_lines):
                    cells = [c.strip() for c in line.strip('|').split('|')]
                    for c, cell_text in enumerate(cells):
                        table.cell(r, c).text = cell_text
                doc.add_paragraph()
            continue
        
        # Regular paragraph with inline bold
        p = doc.add_paragraph()
        parts = re.split(r'(\*\*[^*]+\*\*)', section.replace('\n', ' '))
        for part in parts:
            if part.startswith('**') and part.endswith('**'):
                run = p.add_run(part[2:-2])
                run.bold = True
            else:
                p.add_run(part)

    doc.save(docx_path)
    print(f"Saved {docx_path}")

if __name__ == '__main__':
    if len(sys.argv) < 3:
        print("Usage: python3 md2docx.py input.md output.docx")
        sys.exit(1)
    convert(sys.argv[1], sys.argv[2])

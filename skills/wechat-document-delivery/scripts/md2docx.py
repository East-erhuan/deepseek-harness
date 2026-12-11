#!/usr/bin/env python3
"""Convert markdown to styled .docx. Parses headings, bold, tables, horizontal rules."""
import re, sys
from docx import Document
from docx.shared import Pt
from docx.enum.text import WD_ALIGN_PARAGRAPH

if len(sys.argv) < 2:
    print("Usage: md2docx.py input.md [output.docx]")
    sys.exit(1)

input_path = sys.argv[1]
output_path = sys.argv[2] if len(sys.argv) > 2 else input_path.replace('.md', '.docx')

with open(input_path, "r") as f:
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
        p = doc.add_paragraph('─' * 50)
        continue
    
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
    
    p = doc.add_paragraph()
    parts = re.split(r'(\*\*[^*]+\*\*)', section.replace('\n', ' '))
    for part in parts:
        if part.startswith('**') and part.endswith('**'):
            run = p.add_run(part[2:-2])
            run.bold = True
        else:
            p.add_run(part)

doc.save(output_path)
print(f"Saved to {output_path}")

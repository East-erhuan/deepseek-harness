# python-docx Editing Technique

## Quick reference for modifying .docx reports programmatically

### Setup
```python
from docx import Document
doc = Document("input.docx")
paras = doc.paragraphs
```

### Navigate by paragraph index
Print the document outline to find target paragraph indices:
```python
for i, para in enumerate(doc.paragraphs):
    text = para.text.strip()
    if text and (len(text) < 80 or text.startswith(("一","二","三"))):
        print(f"  [{i}] {text[:80]}")
```

### Replace paragraph text
```python
def set_text(para, text):
    for run in para.runs:
        run.text = ""
    if para.runs:
        para.runs[0].text = text
    else:
        para.add_run(text)

set_text(paras[71], "新的结论文本...")
```

### Pitfalls
- **Chinese quotes (""'') inside Python strings** can cause syntax errors if using the same quote delimiter. Use single quotes or Unicode escapes: `'\u201c企业微信\u201d'`
- **Tables in docx** are stored in `doc.tables`, not `doc.paragraphs`. Paragraph replacement won't affect table content.
- **Paragraph indices shift** when you insert new paragraphs. When doing bulk edits, work from the end of the document backward, or only replace existing paragraph text (don't insert).
- Always save to a **new filename** — never overwrite the original.
- The `E:/Deepseek Harness Doc/02-量化环境/.venv/Scripts/python.exe` has python-docx installed. Install with `pip3 install python-docx` if missing.

### Common docx issues
- **Bullet/numbering list items** may not appear as separate paragraphs — check paragraph.text for `\t` separators
- **Images and embedded charts** are in `doc.inline_shapes` and cannot be modified via `doc.paragraphs`
- **Track changes/comments** in docx are stored in XML elements outside the paragraph runs and are unaffected by text replacement

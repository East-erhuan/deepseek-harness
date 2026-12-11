# Chinese Excel Form Generation Pattern (openpyxl)

When generating formatted Chinese-language Excel workbooks from structured data
(e.g., filling standardized corporate survey forms, government reporting templates).

## Workflow

1. **Read template** to understand structure (XML fallback parsing from markitdown skill)
2. **Define structured data** as JSON — one object per entry/sheet, with all field values
3. **Generate multi-sheet workbook** with openpyxl, matching template format exactly

## JSON Data Pattern

```json
[
  {
    "num": 2,
    "name": "[姓名]",
    "scene": "场景名称",
    "bg": "需求提出背景...",
    "pain": "实际业务痛点...",
    "req": "AI场景应用需求...",
    "relation": "与现有业务流程的关系...",
    "data": "现有内部数据基础...",
    "source": "数据来源与外购需求...",
    "tech": "技术类型",
    "value": "预期价值...",
    "dep": "落地依赖...",
    "embed": "是否嵌入现有系统..."
  }
]
```

## openpyxl Key Patterns

### Font Setup for Chinese
```python
from openpyxl.styles import Font
label_font = Font(name='微软雅黑', size=11)
content_font = Font(name='微软雅黑', size=10.5)
title_font = Font(name='微软雅黑', size=13, bold=True, color='2E86AB')
```

### Border for Form Cells
```python
from openpyxl.styles import Border, Side
thin_border = Border(
    left=Side(style='thin'), right=Side(style='thin'),
    top=Side(style='thin'), bottom=Side(style='thin')
)
```

### Label Column Styling
```python
from openpyxl.styles import PatternFill
label_fill = PatternFill(start_color='D6E4F0', end_color='D6E4F0', fill_type='solid')
ws['A3'].fill = label_fill  # Light blue for field labels
```

### Row Height for Chinese Text
Long Chinese content needs generous row heights:
- Pain/requirement fields (背景/痛点/需求): height 180-200
- Medium fields (数据基础/预期价值): height 90-100
- Short fields (技术类型/落地依赖): height 32-60

### Multi-Sheet with Color-Coded Tabs
```python
COLORS = ['2E86AB','A23B72','F18F01','C73E1D','3B1F2B','6A994E','118AB2','EF476F']
ws = wb.create_sheet(title=f"需求{num}")
ws.sheet_properties.tabColor = color
```

## Pitfalls

1. **Chinese characters in Python code**: Full-width punctuation (，) inside f-strings with escaped quotes causes syntax errors. Solution: store data in external JSON file, read with `json.load()`.
2. **openpyxl not in sandbox**: The execute_code sandbox may not have openpyxl. Use `E:/Deepseek Harness Doc/02-量化环境/.venv/Scripts/python.exe` instead.
3. **write_file vs patch**: `write_file` replaces entire file. When appending to existing .md, use `patch`. When rebuilding a corrupted file, use single `write_file` with all content.
4. **Column B width**: Chinese text in column B often requires width 55-70 (vs default 8-10).

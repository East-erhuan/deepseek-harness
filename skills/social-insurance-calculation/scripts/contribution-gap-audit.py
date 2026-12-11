#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""销售人员社保补缴测算 — 反推基数法（back-inference audit）
输入: 薪酬清单.xlsx (源文件自带实缴列, 已验证63列布局)
输出: 社保补缴测算_YYYYMMDD.xlsx
  Sheet1 补缴测算总表: 机构×年度 A基数补缴 + B公司未缴 分行汇总
  Sheet2 A-基数低于下限明细: 反推基数 vs 当月下限
  Sheet3 B-公司未缴明细: 应发>0 但公司社保=0
用法: python3 contribution-gap-audit.py <源文件.xlsx> [输出文件.xlsx]
"""
import openpyxl, collections, sys
from openpyxl.styles import Font, PatternFill, Alignment
from openpyxl.utils import get_column_letter

SRC = sys.argv[1] if len(sys.argv) > 1 else "E:/HERMES DOC/02_保险工作/销售人员社保成本测算/销售人员薪酬清单.xlsx"
OUT = sys.argv[2] if len(sys.argv) > 2 else "E:/HERMES DOC/02_保险工作/销售人员社保成本测算/销售人员社保补缴测算.xlsx"

# 公司五险费率合计（养老+医疗+失业+工伤0.16%+生育0）—— 用户公司保险行业低风险档
TOTAL_RATE = {
    '北京分公司': 0.16 + 0.098 + 0.005 + 0.0016,
    '天津分公司': 0.16 + 0.10 + 0.005 + 0.0016,
    '内蒙古分公司': 0.16 + 0.075 + 0.005 + 0.0016,
    '四川分公司': 0.16 + 0.08 + 0.006 + 0.0016,
    '山东分公司': 0.16 + 0.08 + 0.007 + 0.0016,
    '青岛分公司': 0.16 + 0.085 + 0.007 + 0.0016,
    '山西分公司': 0.16 + 0.08 + 0.007 + 0.0016,
    '江苏分公司': 0.16 + 0.08 + 0.005 + 0.0016,
    '河北分公司': 0.16 + 0.08 + 0.007 + 0.0016,
    '河南分公司': 0.16 + 0.08 + 0.007 + 0.0016,
    '浙江分公司': 0.14 + 0.095 + 0.005 + 0.0016,
    '宁波分公司': 0.14 + 0.09 + 0.005 + 0.0016,
    '陕西分公司': 0.16 + 0.08 + 0.007 + 0.0016,
}

def main():
    wb = openpyxl.load_workbook(SRC, read_only=True)
    ws = wb[wb.sheetnames[0]]

    rows = []
    for i, row in enumerate(ws.iter_rows(min_row=2, values_only=True), 2):
        if row[0] is None:
            continue
        ym = str(row[0])[:6]
        year = int(ym[:4]); month = int(ym[4:6])
        org = str(row[1] or '').strip()
        rank_type = str(row[7] or '').strip()
        rank_cat = str(row[8] or '').strip()
        gross = row[34]; p_yl = row[36]; p_med = row[37]; c_all = row[56]; c_yl = row[49]
        try:
            gross = float(gross) if gross is not None else 0
            p_yl = float(p_yl) if p_yl is not None else 0
            p_med = float(p_med) if p_med is not None else 0
            c_all = float(c_all) if c_all is not None else 0
            c_yl = float(c_yl) if c_yl is not None else 0
        except (TypeError, ValueError):
            continue
        base = 0
        if p_yl > 0:
            base = p_yl / 0.08          # 反推基数: 养老个人固定8%
        elif p_med > 0:
            base = p_med / 0.02         # 养老缺失用医疗(2%)
        rows.append({'i': i, 'ym': ym, 'year': year, 'month': month, 'org': org,
                     'rank': f'{rank_type}|{rank_cat}', 'gross': gross, 'base': base,
                     'c_all': c_all, 'c_yl': c_yl})

    # A层: 基数低于当月下限 (P5分位)
    buckets = collections.defaultdict(list)
    for r in rows:
        if r['base'] > 0:
            buckets[(r['org'], r['year'], r['month'])].append(r['base'])
    floor_by_omy = {}
    for key, vals in buckets.items():
        vals_sorted = sorted(vals)
        idx = max(0, int(len(vals_sorted) * 0.05) - 1)
        floor_by_omy[key] = vals_sorted[idx]

    base_issues = []
    for r in rows:
        if r['base'] <= 0:
            continue
        key = (r['org'], r['year'], r['month'])
        floor = floor_by_omy.get(key, 0)
        if floor > 0 and r['base'] < floor * 0.95:
            r['floor'] = floor
            r['gap'] = floor - r['base']
            base_issues.append(r)

    # B层: 公司未缴 (应发>0 且 公司养老=0 且 公司合计=0)
    miss_rows = [r for r in rows if r['gross'] > 0 and r['c_all'] <= 0 and r['c_yl'] <= 0]

    print(f"总行数 {len(rows)}")
    print(f"A. 基数低于下限: {len(base_issues)} 行")
    print(f"B. 公司未缴: {len(miss_rows)} 行")

    a_agg = collections.defaultdict(lambda: {'n': 0, 'gap': 0.0, 'due': 0.0})
    for r in base_issues:
        rate = TOTAL_RATE.get(r['org'], 0.25)
        key = (r['org'], r['year'])
        a_agg[key]['n'] += 1
        a_agg[key]['gap'] += r['gap']
        a_agg[key]['due'] += r['gap'] * rate

    b_agg = collections.defaultdict(lambda: {'n': 0, 'gross': 0.0, 'due': 0.0})
    for r in miss_rows:
        rate = TOTAL_RATE.get(r['org'], 0.25)
        key = (r['org'], r['year'])
        b_agg[key]['n'] += 1
        b_agg[key]['gross'] += r['gross']
        b_agg[key]['due'] += r['gross'] * rate

    out = openpyxl.Workbook()
    hdr_fill = PatternFill(start_color='1F4E79', end_color='1F4E79', fill_type='solid')
    hdr_font = Font(color='FFFFFF', bold=True, size=10)

    def style_header(ws, ncols):
        for c in range(1, ncols + 1):
            cell = ws.cell(row=1, column=c)
            cell.fill = hdr_fill; cell.font = hdr_font
            cell.alignment = Alignment(horizontal='center', vertical='center', wrap_text=True)
        ws.freeze_panes = 'A2'

    ws1 = out.active; ws1.title = '补缴测算总表'
    h1 = ['机构', '年度', 'A基数补缴行数', 'A基数缺口(元)', 'A补缴额(元)', 'B未缴行数', 'B涉及应发(元)', 'B补缴额(元)', '合计补缴额(元)']
    ws1.append(h1)
    all_keys = sorted(set(list(a_agg.keys()) + list(b_agg.keys())))
    gt = {'an': 0, 'agap': 0, 'adue': 0, 'bn': 0, 'bgross': 0, 'bdue': 0}
    for key in all_keys:
        a = a_agg.get(key, {'n': 0, 'gap': 0, 'due': 0})
        b = b_agg.get(key, {'n': 0, 'gross': 0, 'due': 0})
        ws1.append([key[0], key[1], a['n'], round(a['gap']), round(a['due']),
                    b['n'], round(b['gross']), round(b['due']), round(a['due'] + b['due'])])
        gt['an'] += a['n']; gt['agap'] += a['gap']; gt['adue'] += a['due']
        gt['bn'] += b['n']; gt['bgross'] += b['gross']; gt['bdue'] += b['due']
    ws1.append(['全辖合计', '—', gt['an'], round(gt['agap']), round(gt['adue']),
                gt['bn'], round(gt['bgross']), round(gt['bdue']), round(gt['adue'] + gt['bdue'])])
    for c in range(1, len(h1) + 1):
        ws1.cell(row=ws1.max_row, column=c).font = Font(bold=True)
    style_header(ws1, len(h1))
    for r in range(2, ws1.max_row + 1):
        for c in range(3, len(h1) + 1):
            ws1.cell(row=r, column=c).number_format = '#,##0'
    for col, w in zip('ABCDEFGHI', [12, 6, 10, 12, 12, 10, 12, 12, 12]):
        ws1.column_dimensions[col].width = int(w)

    ws2 = out.create_sheet('A-基数低于下限明细')
    h2 = ['行号', '年月', '机构', '职级', '反推基数', '当月下限', '基数缺口', '应发工资']
    ws2.append(h2)
    for r in sorted(base_issues, key=lambda x: -x['gap'])[:5000]:
        ws2.append([r['i'], r['ym'], r['org'], r['rank'], round(r['base']), round(r['floor']), round(r['gap']), round(r['gross'])])
    style_header(ws2, len(h2))

    ws3 = out.create_sheet('B-公司未缴明细')
    h3 = ['行号', '年月', '机构', '职级', '应发工资', '公司合计', '个人代扣', '备注']
    ws3.append(h3)
    for r in sorted(miss_rows, key=lambda x: -x['gross'])[:5000]:
        note = '职级为空，需核实' if (not r['rank'].strip() or r['rank'] == '|') else ''
        ws3.append([r['i'], r['ym'], r['org'], r['rank'], round(r['gross']), round(r['c_all']), round(r['p_yl'] + r['p_med']), note])
    style_header(ws3, len(h3))

    out.save(OUT)
    print(f"\n输出: {OUT}")
    print(f"A. 基数低于下限: {gt['an']}行, 缺口 {gt['agap']:,.0f}元, 补缴约 {gt['adue']:,.0f}元")
    print(f"B. 公司未缴: {gt['bn']}行, 涉及应发 {gt['bgross']:,.0f}元, 补缴约 {gt['bdue']:,.0f}元")
    print(f"合计补缴约: {gt['adue'] + gt['bdue']:,.0f}元")
    print("注: B层为上限估算，需对照人员入职/离职状态确认后才算真漏缴")

if __name__ == '__main__':
    main()

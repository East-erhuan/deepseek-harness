#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""社保补缴测算 v5 —— 最终法律口径
只算五险补缴（法定比例），公积金比例自选(5-12%)不补缴
口径：
- 应缴基数 = clamp(AI列应发工资, 官方下限, 官方上限)
- 应缴五险(公司) = 基数 × (养老+医疗+失业+工伤+生育官方费率)
- 实际缴纳 = 表中公司各险种列合计(含大额医疗)
- 补缴(公司五险) = 应缴五险 - 实际缴纳
- 个人补缴 = 基数×(养老8%+医疗2%+失业个人) - 实际个人

用法: python3 social_bujiao_calc.py <薪酬清单.xlsx> [输出.xlsx]
列约定(与泰山薪酬清单一致): 0=薪酬月份 1=二级机构 33=非绩效应发(AH) 34=应发工资(AI)
36=养老个人 37=医疗个人 39=失业个人 49-55=公司五险 56=公司合计 57=公积金公司
"""
import openpyxl, collections, sys
from openpyxl.styles import Font, PatternFill, Alignment
from openpyxl.utils import get_column_letter

SRC = sys.argv[1] if len(sys.argv) > 1 else "E:/HERMES DOC/02_保险工作/销售人员社保成本测算/销售人员薪酬清单.xlsx"
OUT = sys.argv[2] if len(sys.argv) > 2 else "E:/HERMES DOC/02_保险工作/销售人员社保成本测算/销售人员社保补缴测算.xlsx"

RATES = {
    '北京分公司':   (0.16, 0.098, 0.005, 0.005, 0.004),
    '天津分公司':   (0.16, 0.10,  0.005, 0.005, 0.004),
    '内蒙古分公司': (0.16, 0.075, 0.005, 0.005, 0.004),
    '四川分公司':   (0.16, 0.08,  0.006, 0.004, 0.004),
    '山东分公司':   (0.16, 0.08,  0.007, 0.003, 0.004),
    '青岛分公司':   (0.16, 0.085, 0.007, 0.003, 0.004),
    '山西分公司':   (0.16, 0.08,  0.007, 0.003, 0.004),
    '江苏分公司':   (0.16, 0.08,  0.005, 0.005, 0.004),
    '河北分公司':   (0.16, 0.08,  0.007, 0.003, 0.004),
    '河南分公司':   (0.16, 0.08,  0.007, 0.003, 0.004),
    '浙江分公司':   (0.14, 0.095, 0.005, 0.005, 0.004),
    '宁波分公司':   (0.14, 0.09,  0.005, 0.005, 0.004),
    '陕西分公司':   (0.16, 0.08,  0.007, 0.003, 0.004),
}

BASE_24 = {
    '北京分公司':   (6821, 35283),
    '天津分公司':   (4751, 27525),
    '内蒙古分公司': (4481, 24333),
    '四川分公司':   (4246, 29353),
    '山东分公司':   (4242, 30709),
    '青岛分公司':   (4242, 30709),
    '山西分公司':   (3863, 23457),
    '江苏分公司':   (4494, 34700),
    '河北分公司':   (3727, 19603),
    '河南分公司':   (3579, 18780),
    '浙江分公司':   (4462, 38574),
    '宁波分公司':   (4462, 39672),
    '陕西分公司':   (4559, 21095),
}
LOWER_FIX = {
    '北京分公司': {2021: 3613, 2022: 3613, 2023: 5360, 2025: 6821, 2026: 7162},
    '天津分公司': {2021: 3364, 2022: 3930, 2023: 4242, 2025: 5013, 2026: 5124},
    '内蒙古分公司': {2021: 3610, 2022: 3610, 2023: 4051, 2025: 4863, 2026: 4907},
    '四川分公司': {2021: 3175, 2022: 3726, 2023: 4071, 2025: 4511, 2026: 4588},
    '山东分公司': {2021: 3457, 2022: 4121, 2023: 4242, 2025: 4416, 2026: 4504},
    '青岛分公司': {2021: 3457, 2022: 4121, 2023: 4242, 2025: 4416, 2026: 4504},
    '山西分公司': {2021: 2739, 2022: 3235, 2023: 3548, 2025: 4113, 2026: 4198},
    '江苏分公司': {2021: 3367, 2022: 4121, 2023: 4378, 2025: 4879, 2026: 4952},
    '河北分公司': {2021: 2836, 2022: 3245, 2023: 3473, 2025: 3920, 2026: 4007},
    '河南分公司': {2021: 2745, 2022: 3179, 2023: 3409, 2025: 3756, 2026: 3831},
    '浙江分公司': {2021: 3322, 2022: 3957, 2023: 3957, 2025: 4812, 2026: 4986},
    '宁波分公司': {2021: 3815, 2022: 3958, 2023: 4198, 2025: 4812, 2026: 4986},
    '陕西分公司': {2021: 3350, 2022: 3632, 2023: 4217, 2025: 4559, 2026: 4650},
}

def get_bounds(org, year):
    lo24, hi24 = BASE_24[org]
    if year == 2024:
        return lo24, hi24
    lo = LOWER_FIX[org].get(year, lo24)
    ratio = hi24 / lo24
    return lo, round(lo * ratio)

def main():
    wb = openpyxl.load_workbook(SRC, read_only=True)
    ws = wb[wb.sheetnames[0]]

    detail = []
    for i, row in enumerate(ws.iter_rows(min_row=2, values_only=True), 2):
        if row[0] is None:
            continue
        ym = str(row[0])[:6]
        year = int(ym[:4]); month = int(ym[4:6])
        org = str(row[1] or '').strip()
        emp_code = str(row[6] or '').strip()
        gross = row[34]
        if org not in RATES or org not in BASE_24:
            continue
        try:
            gross = float(gross) if gross is not None else 0
            c_yl = float(row[49]) if row[49] is not None else 0
            c_med = float(row[50]) if row[50] is not None else 0
            c_da = float(row[51]) if row[51] is not None else 0
            c_sy = float(row[52]) if row[52] is not None else 0
            c_sy2 = float(row[53]) if row[53] is not None else 0
            c_gs = float(row[54]) if row[54] is not None else 0
            c_other = float(row[55]) if row[55] is not None else 0
            p_yl = float(row[36]) if row[36] is not None else 0
            p_med = float(row[37]) if row[37] is not None else 0
            p_sy = float(row[39]) if row[39] is not None else 0
        except (TypeError, ValueError):
            continue
        if gross <= 0:
            continue

        lo, hi = get_bounds(org, year)
        base_due = max(lo, min(gross, hi))
        yl_r, med_r, sy_r, sy_p, gs_r = RATES[org]
        total_r = yl_r + med_r + sy_r + gs_r

        due_social = base_due * total_r
        actual_social = c_yl + c_med + c_da + c_sy + c_sy2 + c_gs + c_other
        diff_social = due_social - actual_social
        diff_p = base_due * (0.08 + 0.02 + sy_p) - (p_yl + p_med + p_sy)

        detail.append({
            'org': org, 'year': year, 'gross': gross, 'base_due': base_due,
            'due_social': due_social, 'actual_social': actual_social, 'diff_social': diff_social,
            'diff_p': diff_p, 'emp_code': emp_code,
        })

    # 人数去重统计：按 (机构,年度) 与 (年度) 与 全辖
    emp_by_org_year = collections.defaultdict(set)
    emp_by_year = collections.defaultdict(set)
    emp_all = set()
    for d in detail:
        if d['emp_code']:
            emp_by_org_year[(d['org'], d['year'])].add(d['emp_code'])
            emp_by_year[d['year']].add(d['emp_code'])
            emp_all.add(d['emp_code'])

    agg = collections.defaultdict(lambda: collections.defaultdict(float))
    for d in detail:
        key = (d['org'], d['year'])
        a = agg[key]
        a['gross'] += d['gross']
        a['due_social'] += d['due_social']
        a['actual_social'] += d['actual_social']
        a['diff_social'] += d['diff_social']
        a['diff_p'] += d['diff_p']
        a['n'] = len(emp_by_org_year[key])  # 去重人数

    out = openpyxl.Workbook()
    hdr_fill = PatternFill(start_color='1F4E79', end_color='1F4E79', fill_type='solid')
    hdr_font = Font(color='FFFFFF', bold=True, size=10)
    bold = Font(bold=True)
    sub_fill = PatternFill(start_color='D6E4F0', end_color='D6E4F0', fill_type='solid')

    def style_header(ws, ncols):
        for c in range(1, ncols + 1):
            cell = ws.cell(row=1, column=c)
            cell.fill = hdr_fill; cell.font = hdr_font
            cell.alignment = Alignment(horizontal='center', vertical='center', wrap_text=True)
        ws.freeze_panes = 'A2'

    ws1 = out.active
    ws1.title = '汇总-机构年度'
    h1 = ['机构', '年度', '人数(去重)', '应发工资(AI)', '应缴公司五险', '实缴公司五险', '公司补缴金额',
          '个人应缴差', '公司+个人补缴合计']
    ws1.append(h1)
    for key in sorted(agg.keys()):
        a = agg[key]
        ws1.append([key[0], key[1], a['n'], round(a['gross']),
                    round(a['due_social']), round(a['actual_social']), round(a['diff_social']),
                    round(a['diff_p']), round(a['diff_social'] + a['diff_p'])])
    t = collections.defaultdict(float)
    for key, a in agg.items():
        for k in ['gross','due_social','actual_social','diff_social','diff_p']:
            t[k] += a[k]
    ws1.append(['全辖合计', '—', len(emp_all), round(t['gross']),
                round(t['due_social']), round(t['actual_social']), round(t['diff_social']),
                round(t['diff_p']), round(t['diff_social'] + t['diff_p'])])
    # 公司补缴金额列高亮
    for r in range(2, ws1.max_row + 1):
        cell = ws1.cell(row=r, column=7)
        cell.font = Font(bold=True, color='C00000')
        cell.number_format = '#,##0'
    for c in range(1, len(h1) + 1):
        ws1.cell(row=ws1.max_row, column=c).font = bold
        ws1.cell(row=ws1.max_row, column=c).fill = sub_fill
    style_header(ws1, len(h1))
    for r in range(2, ws1.max_row + 1):
        for c in range(3, len(h1) + 1):
            ws1.cell(row=r, column=c).number_format = '#,##0'
    for col, w in zip('ABCDEFGHI', [12, 6, 9, 12, 13, 13, 13, 12, 14]):
        ws1.column_dimensions[col].width = int(w)

    ws2 = out.create_sheet('汇总-全辖年度')
    yagg = collections.defaultdict(lambda: collections.defaultdict(float))
    for key, a in agg.items():
        for k in ['gross','due_social','actual_social','diff_social','diff_p']:
            yagg[key[1]][k] += a[k]
    h2 = ['年度', '人数(去重)', '应发工资(AI)', '应缴公司五险', '实缴公司五险', '公司补缴金额', '个人应缴差', '公司+个人补缴合计']
    ws2.append(h2)
    for year in sorted(yagg.keys()):
        a = yagg[year]
        ws2.append([year, len(emp_by_year[year]), round(a['gross']), round(a['due_social']), round(a['actual_social']),
                    round(a['diff_social']), round(a['diff_p']), round(a['diff_social'] + a['diff_p'])])
    t2 = collections.defaultdict(float)
    for year, a in yagg.items():
        for k in a: t2[k] += a[k]
    ws2.append(['全辖合计', len(emp_all), round(t2['gross']), round(t2['due_social']), round(t2['actual_social']),
                round(t2['diff_social']), round(t2['diff_p']), round(t2['diff_social'] + t2['diff_p'])])
    for c in range(1, len(h2) + 1):
        ws2.cell(row=ws2.max_row, column=c).font = bold
        ws2.cell(row=ws2.max_row, column=c).fill = sub_fill
    style_header(ws2, len(h2))
    for r in range(2, ws2.max_row + 1):
        for c in range(3, len(h2) + 1):
            ws2.cell(row=r, column=c).number_format = '#,##0'
    for col, w in zip('ABCDEFGH', [6, 7, 12, 13, 13, 13, 12, 14]):
        ws2.column_dimensions[col].width = int(w)

    out.save(OUT)
    print(f"输出: {OUT}")
    print("\n===== 全辖年度补缴汇总（元，五险口径）=====")
    for year in sorted(yagg.keys()):
        a = yagg[year]
        print(f"{year}: 应发 {a['gross']:>13,.0f} | 应缴五险 {a['due_social']:>12,.0f} 实缴 {a['actual_social']:>12,.0f} | "
              f"公司补缴 {a['diff_social']:>11,.0f} | 个人补缴 {a['diff_p']:>11,.0f} | 合计 {a['diff_social']+a['diff_p']:>12,.0f}")
    print(f"\n全辖合计: 公司补缴 {t2['diff_social']:,.0f} | 个人补缴 {t2['diff_p']:,.0f} | 总计 {t2['diff_social']+t2['diff_p']:,.0f}")

if __name__ == '__main__':
    main()

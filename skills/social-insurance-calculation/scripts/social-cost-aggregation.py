#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""销售人员社保成本测算 — 实缴口径聚合脚本
输入: 销售人员薪酬清单.xlsx (源文件自带每行实缴列, 已验证列布局)
输出: 销售人员社保成本测算汇总_YYYYMMDD.xlsx
  Sheet1 汇总-机构年度: 按机构×年度 公司五险/公积金/个人扣缴/人力成本
  Sheet2 汇总-全辖年度: 全辖×年度 + 合计行
用法: python3 social-cost-aggregation.py <源文件.xlsx> [输出文件.xlsx]
"""
import openpyxl
from openpyxl.styles import Font, PatternFill, Alignment, Border, Side
from openpyxl.utils import get_column_letter
import collections
import sys

SRC = sys.argv[1] if len(sys.argv) > 1 else "E:/HERMES DOC/02_保险工作/销售人员社保成本测算/销售人员薪酬清单.xlsx"
OUT = sys.argv[2] if len(sys.argv) > 2 else "E:/HERMES DOC/02_保险工作/销售人员社保成本测算/销售人员社保成本测算汇总.xlsx"

# 已验证列布局（2026-08，63列）: 0=薪酬月份 1=二级机构 2=三级机构
COL = {
    'month': 0, 'org2': 1, 'org3': 2,
    'gross': 34,
    'p_gjj': 35, 'p_yanglao': 36, 'p_yiliao': 37, 'p_daee': 38, 'p_shiye': 39, 'p_other': 40,
    'c_yanglao': 49, 'c_yiliao': 50, 'c_daee': 51, 'c_shiye': 52, 'c_shengyu': 53, 'c_gongshang': 54, 'c_other': 55,
    'c_gjj': 57, 'total_labor': 62,
}

def num(v):
    try:
        f = float(v)
        return f if f == f else 0.0
    except (TypeError, ValueError):
        return 0.0

def main():
    wb = openpyxl.load_workbook(SRC, read_only=True)
    ws = wb[wb.sheetnames[0]]
    org_year = collections.defaultdict(lambda: collections.defaultdict(float))
    year_all = collections.defaultdict(lambda: collections.defaultdict(float))
    row_count = skipped = 0

    for row in ws.iter_rows(min_row=2, values_only=True):
        if row[COL['month']] is None:
            skipped += 1; continue
        month = str(row[COL['month']])
        if len(month) < 6:
            skipped += 1; continue
        year = month[:4]
        org = str(row[COL['org2']] or '未知').strip()
        if not org or org == 'None':
            org = '未知'
        d = {
            'gross': num(row[COL['gross']]),
            'p_yanglao': num(row[COL['p_yanglao']]), 'p_yiliao': num(row[COL['p_yiliao']]),
            'p_daee': num(row[COL['p_daee']]), 'p_shiye': num(row[COL['p_shiye']]),
            'p_gjj': num(row[COL['p_gjj']]), 'p_other': num(row[COL['p_other']]),
            'c_yanglao': num(row[COL['c_yanglao']]), 'c_yiliao': num(row[COL['c_yiliao']]),
            'c_daee': num(row[COL['c_daee']]), 'c_shiye': num(row[COL['c_shiye']]),
            'c_shengyu': num(row[COL['c_shengyu']]), 'c_gongshang': num(row[COL['c_gongshang']]),
            'c_other': num(row[COL['c_other']]), 'c_gjj': num(row[COL['c_gjj']]),
            'total_labor': num(row[COL['total_labor']]),
        }
        d['p_social'] = d['p_yanglao'] + d['p_yiliao'] + d['p_daee'] + d['p_shiye']
        d['c_social'] = d['c_yanglao'] + d['c_yiliao'] + d['c_daee'] + d['c_shiye'] + d['c_shengyu'] + d['c_gongshang'] + d['c_other']
        d['c_all'] = d['c_social'] + d['c_gjj']
        for k, v in d.items():
            org_year[(org, year)][k] += v
            year_all[year][k] += v
        row_count += 1
    wb.close()
    print(f"读取完成: {row_count} 行有效, 跳过 {skipped} 行")

    out_wb = openpyxl.Workbook()
    hdr_fill = PatternFill(start_color='1F4E79', end_color='1F4E79', fill_type='solid')
    hdr_font = Font(color='FFFFFF', bold=True, size=10)
    sub_fill = PatternFill(start_color='D6E4F0', end_color='D6E4F0', fill_type='solid')
    bold = Font(bold=True)
    thin = Side(style='thin', color='BFBFBF')
    border = Border(left=thin, right=thin, top=thin, bottom=thin)

    def style_header(ws, ncols):
        for c in range(1, ncols + 1):
            cell = ws.cell(row=1, column=c)
            cell.fill = hdr_fill; cell.font = hdr_font
            cell.alignment = Alignment(horizontal='center', vertical='center', wrap_text=True)
        ws.freeze_panes = 'A2'

    def write_table(ws, header, rows, total_row=None):
        ws.append(header)
        for r in rows:
            ws.append(r)
        if total_row:
            ws.append(total_row)
            for c in range(1, len(header) + 1):
                ws.cell(row=ws.max_row, column=c).font = bold
                ws.cell(row=ws.max_row, column=c).fill = sub_fill
        style_header(ws, len(header))
        for idx, h in enumerate(header, 1):
            ws.column_dimensions[get_column_letter(idx)].width = max(10, len(str(h)) * 2.2 + 4)
        for r in range(2, ws.max_row + 1):
            for c in range(2, len(header) + 1):
                ws.cell(row=r, column=c).number_format = '#,##0'

    h1 = ['机构', '年度', '应发工资', '个人五险小计', '个人公积金', '个人合计',
          '公司养老', '公司医疗', '公司大额', '公司失业', '公司生育', '公司工伤', '公司其他',
          '公司五险小计', '公司公积金', '公司五险一金合计', '总人力成本']
    ws1 = out_wb.active; ws1.title = '汇总-机构年度'
    rows1 = []
    for (org, year) in sorted(org_year.keys()):
        d = org_year[(org, year)]
        rows1.append([org, year,
                      round(d['gross']), round(d['p_social']), round(d['p_gjj']), round(d['p_social'] + d['p_gjj']),
                      round(d['c_yanglao']), round(d['c_yiliao']), round(d['c_daee']), round(d['c_shiye']),
                      round(d['c_shengyu']), round(d['c_gongshang']), round(d['c_other']),
                      round(d['c_social']), round(d['c_gjj']), round(d['c_all']), round(d['total_labor'])])
    total_row1 = ['全辖合计', '—'] + [
        round(sum(d[k] for d in org_year.values())) for k in
        ['gross', 'p_social', 'p_gjj']] + [round(sum(d['p_social'] + d['p_gjj'] for d in org_year.values()))] + [
        round(sum(d[k] for d in org_year.values())) for k in
        ['c_yanglao', 'c_yiliao', 'c_daee', 'c_shiye', 'c_shengyu', 'c_gongshang', 'c_other',
         'c_social', 'c_gjj', 'c_all', 'total_labor']]
    write_table(ws1, h1, rows1, total_row=total_row1)

    ws2 = out_wb.create_sheet('汇总-全辖年度')
    rows2 = []
    for year in sorted(year_all.keys()):
        d = year_all[year]
        rows2.append([year,
                      round(d['gross']), round(d['p_social']), round(d['p_gjj']), round(d['p_social'] + d['p_gjj']),
                      round(d['c_yanglao']), round(d['c_yiliao']), round(d['c_daee']), round(d['c_shiye']),
                      round(d['c_shengyu']), round(d['c_gongshang']), round(d['c_other']),
                      round(d['c_social']), round(d['c_gjj']), round(d['c_all']), round(d['total_labor'])])
    total_row2 = ['全辖合计'] + [round(sum(d[k] for d in year_all.values())) for k in
        ['gross', 'p_social', 'p_gjj']] + [round(sum(d['p_social'] + d['p_gjj'] for d in year_all.values()))] + [
        round(sum(d[k] for d in year_all.values())) for k in
        ['c_yanglao', 'c_yiliao', 'c_daee', 'c_shiye', 'c_shengyu', 'c_gongshang', 'c_other',
         'c_social', 'c_gjj', 'c_all', 'total_labor']]
    write_table(ws2, ['年度'] + h1[2:], rows2, total_row=total_row2)

    out_wb.save(OUT)
    print(f"输出: {OUT}")
    print("\n===== 全辖年度汇总（元） =====")
    for year in sorted(year_all.keys()):
        d = year_all[year]
        print(f"{year}: 应发 {d['gross']:>13,.0f} | 公司五险 {d['c_social']:>12,.0f} | 公司公积金 {d['c_gjj']:>11,.0f} | 五险一金 {d['c_all']:>12,.0f} | 总人力 {d['total_labor']:>13,.0f}")

if __name__ == '__main__':
    main()

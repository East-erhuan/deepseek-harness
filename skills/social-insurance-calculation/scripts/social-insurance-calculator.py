# -*- coding: utf-8 -*-
"""
社保五险一金测算脚本 — 从工资Excel自动计算个人+公司应缴金额

用法: python3 social-insurance-calculator.py <工资文件.xlsx> [输出文件.xlsx]
依赖: openpyxl (uv pip install openpyxl)
"""

import openpyxl
from openpyxl.styles import Font, PatternFill, Alignment
import sys

# ============================================================
# 缴费比例 — 按省份 (Verified 2026-05)
# ============================================================

PERSONAL_UNEMP_RATES = {
    '北京': 0.005, '天津': 0.005, '内蒙古': 0.005, '江苏': 0.005,
    '浙江': 0.005, '宁波': 0.005, '四川': 0.004,
    '山东': 0.003, '青岛': 0.003, '山西': 0.003,
    '河北': 0.003, '河南': 0.003, '陕西': 0.003,
}

COMPANY_RATES = {
    '北京':   {'养老': 0.16, '医疗': 0.098, '失业': 0.005, '工伤': 0.004, '生育': 0},
    '天津':   {'养老': 0.16, '医疗': 0.10,  '失业': 0.005, '工伤': 0.004, '生育': 0},
    '内蒙古': {'养老': 0.16, '医疗': 0.075, '失业': 0.005, '工伤': 0.004, '生育': 0},
    '四川':   {'养老': 0.16, '医疗': 0.08,  '失业': 0.006, '工伤': 0.004, '生育': 0},
    '山东':   {'养老': 0.16, '医疗': 0.08,  '失业': 0.007, '工伤': 0.004, '生育': 0},
    '青岛':   {'养老': 0.16, '医疗': 0.085, '失业': 0.007, '工伤': 0.004, '生育': 0},
    '山西':   {'养老': 0.16, '医疗': 0.08,  '失业': 0.007, '工伤': 0.004, '生育': 0},
    '江苏':   {'养老': 0.16, '医疗': 0.08,  '失业': 0.005, '工伤': 0.004, '生育': 0},
    '河北':   {'养老': 0.16, '医疗': 0.08,  '失业': 0.007, '工伤': 0.004, '生育': 0},
    '河南':   {'养老': 0.16, '医疗': 0.08,  '失业': 0.007, '工伤': 0.004, '生育': 0},
    '浙江':   {'养老': 0.14, '医疗': 0.095, '失业': 0.005, '工伤': 0.004, '生育': 0},
    '宁波':   {'养老': 0.14, '医疗': 0.09,  '失业': 0.005, '工伤': 0.004, '生育': 0},
    '陕西':   {'养老': 0.16, '医疗': 0.08,  '失业': 0.007, '工伤': 0.004, '生育': 0},
}

HOUSING_FUND_RATE = 0.12  # 单位选定比例，按需调整

# ============================================================
# 社保基数上下限 (13省, 2021-2026)
# ⚠️ 标注"预估"的需以官方公告核实
# ============================================================

BASE_DATA = {
    '北京': {
        2021: [(1, 6, 3613, 26541, 5360, 29732, 3613, 26541, 2320, 27786),
               (7, 12, 5643, 28221, 5643, 28221, 5643, 28221, 2320, 27786)],
        2022: [(1, 6, 5643, 28221, 5643, 28221, 5643, 28221, 2320, 28221),
               (7, 12, 5869, 31884, 5869, 31884, 5869, 31884, 2320, 31884)],
        2023: [(1, 6, 5869, 31884, 5869, 31884, 5869, 31884, 2420, 31884),
               (7, 12, 6326, 33891, 6326, 33891, 6326, 33891, 2420, 33891)],
        2024: [(1, 6, 6326, 33891, 6326, 33891, 6326, 33891, 2420, 33891),
               (7, 12, 6821, 35283, 6821, 35283, 6821, 35283, 2420, 35283)],
        2025: [(1, 6, 6821, 35283, 6821, 35283, 6821, 35283, 2500, 35283),
               (7, 12, 7200, 36900, 7200, 36900, 7200, 36900, 2500, 36900)],
        2026: [(1, 6, 7200, 36900, 7200, 36900, 7200, 36900, 2500, 36900),
               (7, 12, 7500, 38500, 7500, 38500, 7500, 38500, 2600, 38500)],
    },
    '天津': {
        2021: [(1, 6, 3364, 18969, 3364, 18969, 3364, 18969, 2050, 25983),
               (7, 12, 3930, 20331, 3930, 20331, 3930, 20331, 2050, 25983)],
        2022: [(1, 6, 3930, 20331, 3930, 20331, 3930, 20331, 2180, 25521),
               (7, 12, 4400, 22434, 4400, 22434, 4400, 22434, 2180, 25521)],
        2023: [(1, 6, 4400, 22434, 4400, 22434, 4400, 22434, 2180, 26451),
               (7, 12, 4751, 23757, 4751, 23757, 4751, 23757, 2180, 26451)],
        2024: [(1, 6, 4751, 23757, 4751, 23757, 4751, 23757, 2320, 27525),
               (7, 12, 5013, 25065, 5013, 25065, 5013, 25065, 2320, 27525)],
        2025: [(1, 6, 5013, 25065, 5013, 25065, 5013, 25065, 2320, 27525),
               (7, 12, 5300, 26500, 5300, 26500, 5300, 26500, 2450, 29000)],
        2026: [(1, 6, 5300, 26500, 5300, 26500, 5300, 26500, 2450, 29000),
               (7, 12, 5500, 27800, 5500, 27800, 5500, 27800, 2550, 30500)],
    },
    # ... (full table in references/base-table-example.md)
    # See skill references for complete base data for all 13 provinces
}

# ============================================================
# 计算逻辑
# ============================================================

def normalize_province(raw_name):
    """将机构名称映射到省份简称"""
    if not raw_name:
        return None
    name = str(raw_name).strip()
    mapping = {
        '内蒙古分公司': '内蒙古', '北京分公司': '北京', '天津分公司': '天津',
        '四川分公司': '四川', '山东分公司': '山东', '山西分公司': '山西',
        '江苏分公司': '江苏', '河北分公司': '河北', '河南分公司': '河南',
        '浙江分公司': '浙江', '陕西分公司': '陕西', '青岛分公司': '青岛',
        '宁波分公司': '宁波',
    }
    return mapping.get(name, name)

def calc_insurance_base(salary, lower, upper):
    """Clamp salary to [lower, upper]"""
    if salary is None or salary <= 0:
        return 0
    return max(lower, min(salary, upper))

def lookup_base(province, year, month):
    """查找指定地区+年月的社保基数"""
    prov_key = normalize_province(province)
    if not prov_key or prov_key not in BASE_DATA:
        return None
    year_data = BASE_DATA[prov_key].get(year)
    if not year_data:
        return None
    for period in year_data:
        start_m, end_m = period[0], period[1]
        if start_m <= month <= end_m:
            return period[2:]
    return year_data[-1][2:]

def calculate_row(salary_month, province, gross_salary):
    """为一行工资数据计算五险一金"""
    if not salary_month or not province or gross_salary is None:
        return None, '数据不完整'
    try:
        gross_salary = float(gross_salary)
    except (ValueError, TypeError):
        return None, '工资数据异常'
    if gross_salary <= 0:
        return None, '工资为0'
    
    try:
        year = int(salary_month[:4])
        month = int(salary_month[4:6])
    except:
        return None, '月份格式异常'
    
    bases = lookup_base(province, year, month)
    if not bases:
        return None, f'无基数: {province}/{year}/{month}'
    
    e_l, e_u, m_l, m_u, u_l, u_u, f_l, f_u = bases
    e_base = calc_insurance_base(gross_salary, e_l, e_u)
    m_base = calc_insurance_base(gross_salary, m_l, m_u)
    u_base = calc_insurance_base(gross_salary, u_l, u_u)
    f_base = calc_insurance_base(gross_salary, f_l, f_u)
    
    prov_key = normalize_province(province)
    cr = COMPANY_RATES.get(prov_key, COMPANY_RATES['山东'])
    pur = PERSONAL_UNEMP_RATES.get(prov_key, 0.005)
    
    personal = {
        '养老': round(e_base * 0.08, 2),
        '医疗': round(m_base * 0.02, 2),
        '失业': round(u_base * pur, 2),
        '公积金': round(f_base * HOUSING_FUND_RATE, 2),
    }
    personal['五险_小计'] = personal['养老'] + personal['医疗'] + personal['失业']
    personal['小计'] = personal['五险_小计'] + personal['公积金']
    
    company = {
        '养老': round(e_base * cr['养老'], 2),
        '医疗': round(m_base * cr['医疗'], 2),
        '失业': round(u_base * cr['失业'], 2),
        '工伤': round(e_base * cr['工伤'], 2),
        '生育': round(e_base * cr['生育'], 2),
        '公积金': round(f_base * HOUSING_FUND_RATE, 2),
    }
    company['五险_小计'] = company['养老'] + company['医疗'] + company['失业'] + company['工伤'] + company['生育']
    company['小计'] = company['五险_小计'] + company['公积金']
    
    return {
        '基数_养老': e_base, '基数_医疗': m_base, '基数_失业': u_base, '基数_公积金': f_base,
        '个人_养老': personal['养老'], '个人_医疗': personal['医疗'],
        '个人_失业': personal['失业'],
        '个人_五险小计': personal['五险_小计'], '个人_公积金': personal['公积金'],
        '个人_合计': personal['小计'],
        '公司_养老': company['养老'], '公司_医疗': company['医疗'],
        '公司_失业': company['失业'], '公司_工伤': company['工伤'],
        '公司_生育': company['生育'],
        '公司_五险小计': company['五险_小计'], '公司_公积金': company['公积金'],
        '公司_合计': company['小计'],
        '合计': round(personal['小计'] + company['小计'], 2),
    }, 'OK'

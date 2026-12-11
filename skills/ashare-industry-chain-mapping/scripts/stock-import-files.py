#!/usr/bin/env python3
"""
选股报告 → 通达信/同花顺 自选股导入文件生成器

用法：
    python generate_import_files.py [报告文件路径]

如果不指定报告路径，默认读取同目录下的 "A股多主题选股研究报告*.md"
输出目录：报告所在目录/自选股导入文件/

支持的输出格式：
    - 通达信 .blk 板块文件（放入 T0002/blocknew/ 即可）
    - 同花顺 .txt 导入文件（工具 → 自选股导入）
    - 通用 .txt（纯代码，备用）

格式说明：
    - 通达信 .blk: 每行 "市场代码|股票代码", 0=深圳/北交所, 1=上海, GBK编码
    - 同花顺 .txt: 纯6位代码一行一个 ⚠️ 同花顺用TXT不用XML
    - 北交所(8xxxx/92xxxx): 通达信用0, 同花顺无特殊标记

作者：Hermes Agent
日期：2026-05-26
"""

import re
import os
import glob
import sys
import argparse


def extract_themes(content):
    """从报告中按主题提取股票代码"""
    themes_markers = {
        "机器人": "## 一、机器人",
        "晶圆生产": "### 2a. 晶圆生产",
        "蚀刻": "### 2b. 蚀刻",
        "封装": "### 2c. 封装",
        "玻璃基板": "### 2d. 玻璃基板",
        "PCB": "### 2e. PCB",
        "AI芯片": "### 3.1 AI芯片",
        "MCU存储芯片": "### 3.2 MCU",
        "模拟芯片": "### 3.3 模拟芯片",
        "其他IC设计": "### 3.4 其他IC",
        "光模块": "## 四、光模块",
        "CPO": "## 五、CPO",
        "算力租赁": "## 六、算力租赁",
        "服务器液冷": "## 七、服务器液冷",
        "可控核聚变": "## 八、可控核聚变",
        "脑机接口": "## 九、脑机接口",
        "创新药": "### 10.1 创新药",
        "CXO": "### 10.2 CXO",
        "储能": "## 十一、储能",
        "固态电池": "## 十二、固态电池",
    }

    lines = content.split('\n')
    theme_stocks = {}
    current_theme = None

    for line in lines:
        for theme_name, marker in themes_markers.items():
            if marker in line:
                current_theme = theme_name
                break
        if current_theme:
            match = re.match(r'\|\s*(\d{6})\s*\|', line)
            if match:
                code = match.group(1)
                if current_theme not in theme_stocks:
                    theme_stocks[current_theme] = []
                if code not in theme_stocks[current_theme]:
                    theme_stocks[current_theme].append(code)

    # 合并半导体设计
    design_stocks = []
    for key in ["AI芯片", "MCU存储芯片", "模拟芯片", "其他IC设计"]:
        if key in theme_stocks:
            design_stocks.extend(theme_stocks[key])
            del theme_stocks[key]
    theme_stocks["半导体设计"] = design_stocks

    # 合并半导体制造
    mfg_stocks = []
    for key in ["晶圆生产", "蚀刻", "封装", "玻璃基板", "PCB"]:
        if key in theme_stocks:
            mfg_stocks.extend(theme_stocks[key])
    seen = set()
    mfg_dedup = []
    for c in mfg_stocks:
        if c not in seen:
            seen.add(c)
            mfg_dedup.append(c)
    theme_stocks["半导体制造(全)"] = mfg_dedup

    return theme_stocks


def to_tdx_market(code):
    """通达信市场代码: 0=深圳/北交所, 1=上海"""
    if code.startswith(('60', '68')):  # 上海主板 + 科创板
        return '1'
    return '0'  # 深圳(00/30/002/003) + 北交所(8/92)


def to_ths_market(code):
    """同花顺市场代码"""
    if code.startswith(('60', '68')):  # 上海主板 + 科创板
        return 'SH'
    elif code.startswith(('8', '92')):  # 北交所
        return 'BJ'
    return 'SZ'  # 深圳


def generate_tdx_blk(theme_stocks, output_dir):
    """生成通达信 .blk 板块文件"""
    tdx_dir = os.path.join(output_dir, "通达信板块")
    os.makedirs(tdx_dir, exist_ok=True)

    for name, codes in theme_stocks.items():
        filepath = os.path.join(tdx_dir, f"{name}.blk")
        with open(filepath, 'w', encoding='gbk') as f:
            for code in codes:
                mkt = to_tdx_market(code)
                f.write(f"{mkt}|{code}\n")

    print(f"✅ 通达信板块文件: {len(theme_stocks)} 个 → {tdx_dir}/")


def generate_ths_txt(theme_stocks, output_dir):
    """生成同花顺 TXT 导入文件（一行一个代码）"""
    ths_dir = os.path.join(output_dir, "同花顺")
    os.makedirs(ths_dir, exist_ok=True)

    # 分主题
    for name, codes in theme_stocks.items():
        filepath = os.path.join(ths_dir, f"{name}.txt")
        with open(filepath, 'w') as f:
            f.write('\n'.join(codes))

    # 全部汇总
    all_codes = set()
    for codes in theme_stocks.values():
        all_codes.update(codes)

    filepath = os.path.join(ths_dir, "全部主题汇总.txt")
    with open(filepath, 'w') as f:
        f.write('\n'.join(sorted(all_codes)))

    print(f"✅ 同花顺 TXT 文件: {len(theme_stocks)} + 1 汇总 → {ths_dir}/")


def generate_txt(theme_stocks, output_dir):
    """生成通用 TXT 文件"""
    txt_dir = os.path.join(output_dir, "通用TXT")
    os.makedirs(txt_dir, exist_ok=True)

    for name, codes in theme_stocks.items():
        filepath = os.path.join(txt_dir, f"{name}.txt")
        with open(filepath, 'w') as f:
            f.write('\n'.join(codes))

    # 全部汇总
    all_codes = set()
    for codes in theme_stocks.values():
        all_codes.update(codes)
    filepath = os.path.join(txt_dir, "全部汇总.txt")
    with open(filepath, 'w') as f:
        f.write('\n'.join(sorted(all_codes)))

    print(f"✅ 通用 TXT 文件: {len(theme_stocks)} + 1 汇总 → {txt_dir}/")


def main():
    parser = argparse.ArgumentParser(description="选股报告 → 自选股导入文件生成器")
    parser.add_argument('report', nargs='?', help='报告文件路径（.md），默认自动查找')
    parser.add_argument('-o', '--output', help='输出目录，默认在报告同目录下创建"自选股导入文件"')
    args = parser.parse_args()

    # 查找报告文件
    report_path = args.report
    if not report_path:
        candidates = glob.glob("A股多主题选股研究报告*.md")
        candidates += glob.glob("**/A股多主题选股研究报告*.md", recursive=True)
        if not candidates:
            print("❌ 未找到报告文件，请指定路径")
            sys.exit(1)
        report_path = candidates[0]
        print(f"📄 自动选择报告: {report_path}")

    if not os.path.exists(report_path):
        print(f"❌ 文件不存在: {report_path}")
        sys.exit(1)

    # 读取报告
    with open(report_path, 'r', encoding='utf-8') as f:
        content = f.read()

    # 提取主题股票
    theme_stocks = extract_themes(content)
    print(f"\n📊 提取到 {len(theme_stocks)} 个主题，共 {sum(len(v) for v in theme_stocks.values())} 只股票（含跨主题重复）")

    # 输出目录
    output_dir = args.output or os.path.join(os.path.dirname(report_path) or '.', '自选股导入文件')

    # 生成文件
    generate_tdx_blk(theme_stocks, output_dir)
    generate_ths_txt(theme_stocks, output_dir)
    generate_txt(theme_stocks, output_dir)

    print(f"\n🎯 全部完成！文件位置: {os.path.abspath(output_dir)}/")
    print()
    print("═══════════ 导入指南 ═══════════")
    print("【通达信】")
    print("  1. 找到通达信安装目录下的 T0002/blocknew/ 文件夹")
    print("  2. 将「通达信板块」文件夹里的 .blk 文件复制进去")
    print("  3. 重启通达信，在自选股/板块中即可看到")
    print()
    print("【同花顺】")
    print("  1. 打开同花顺 → 工具 → 自选股设置 → 导入")
    print("  2. 选择「同花顺」文件夹里的 .txt 文件")
    print("  3. 如果XML格式不兼容，用「通用TXT/全部汇总.txt」手动导入")


if __name__ == '__main__':
    main()

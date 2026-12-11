# Excel Output Column Structure

The standard output appends calculation columns to the right of the original salary data.
Original data occupies columns A-BK (1-63). Calculation columns start at BL (64).

## Column layout (19 calculation columns)

| Col | Excel | Header | Description |
|:---:|:-----:|--------|-------------|
| 64 | BL | 测算_养老基数 | Pension insurance base (clamped salary) |
| 65 | BM | 测算_医疗基数 | Medical insurance base |
| 66 | BN | 测算_失业基数 | Unemployment insurance base |
| 67 | BO | 测算_公积金基数 | Housing fund base |
| 68 | BP | 测算_养老个人 | Personal pension (base × 8%) |
| 69 | BQ | 测算_医疗个人 | Personal medical (base × 2%) |
| 70 | BR | 测算_失业个人 | Personal unemployment (base × province-specific rate) |
| 71 | BS | 测算_个人五险小计 | Subtotal: BP+BQ+BR |
| 72 | BT | 测算_公积金个人 | Personal housing fund (base × fund rate) |
| 73 | BU | 测算_个人合计 | Total personal: BS+BT |
| 74 | BV | 测算_养老公司 | Company pension (base × 16% or 14% for Zhejiang) |
| 75 | BW | 测算_医疗公司 | Company medical (province-specific rate) |
| 76 | BX | 测算_失业公司 | Company unemployment (province-specific rate) |
| 77 | BY | 测算_工伤公司 | Company work injury (~0.4% for insurance industry) |
| 78 | BZ | 测算_生育公司 | Company maternity (0 — merged into medical nationwide) |
| 79 | CA | 测算_公司五险小计 | Subtotal: BV+BW+BX+BY+BZ |
| 80 | CB | 测算_公积金公司 | Company housing fund (base × fund rate) |
| 81 | CC | 测算_公司合计 | Total company: CA+CB |
| 82 | CD | 测算_五险一金合计 | Grand total: BU+CC |
| 83 | CE | 测算_备注 | Status: OK, data-incomplete, zero-salary, etc. |

## Key splits

The structure deliberately separates:

1. **五险 vs 公积金**: BS (personal social insurance) separate from BT (personal housing fund); CA (company social insurance) separate from CB (company housing fund)
2. **个人 vs 公司**: BU (personal total) vs CC (company total)
3. **Detail vs subtotal**: Individual insurance types shown with subtotals for verification

## When user requests merged format (legacy)

Some users prefer the old format where housing fund is just another line item. Keep that file intact — save the split version to a new filename, never overwrite.
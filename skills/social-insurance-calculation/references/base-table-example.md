# Social Insurance Base Table — Data Structure & Example

## Data structure

The base table is a Python dict with this shape:

```python
BASE_DATA = {
    '省份或直辖市名': {
        2021: [
            (start_month, end_month,  养老下限, 养老上限, 医疗下限, 医疗上限, 失业下限, 失业上限, 公积金下限, 公积金上限),
            ...
        ],
        2022: [...],
        ...
    }
}
```

Each year contains a list of period tuples. A `(1, 12, ...)` tuple means the bases apply for the full year. A `(1, 6, ...)` + `(7, 12, ...)` pair means a mid-year adjustment.

## Fields in each tuple

| Index | Field | Description |
|:---:|------|-------------|
| 0 | start_month | First month this period applies (1-12) |
| 1 | end_month | Last month this period applies (1-12) |
| 2 | 养老下限 | Pension insurance lower base |
| 3 | 养老上限 | Pension insurance upper base |
| 4 | 医疗下限 | Medical insurance lower base |
| 5 | 医疗上限 | Medical insurance upper base |
| 6 | 失业下限 | Unemployment insurance lower base |
| 7 | 失业上限 | Unemployment insurance upper base |
| 8 | 公积金下限 | Housing fund lower base (≈ minimum wage) |
| 9 | 公积金上限 | Housing fund upper base (≈ 3× average wage) |

## Example: 山东 (Shandong) 2021-2024

```python
'山东': {
    # 2021: full year, no mid-year change
    2021: [(1, 12, 3746, 18726, 3746, 18726, 3746, 18726, 1910, 27036)],
    
    # 2022: adjustment in September (month 9)
    2022: [(1, 8,  3746, 18726, 3746, 18726, 3746, 18726, 2100, 28638),
           (9, 12, 4121, 20599, 4121, 20599, 4121, 20599, 2100, 28638)],
    
    # 2023: adjustment in August (month 8)
    2023: [(1, 7,  4121, 20599, 4121, 20599, 4121, 20599, 2100, 29630),
           (8, 12, 4242, 21207, 4242, 21207, 4242, 21207, 2100, 29630)],
    
    # 2024: adjustment in August (month 8)
    2024: [(1, 7,  4242, 21207, 4242, 21207, 4242, 21207, 2200, 30709),
           (8, 12, 4416, 22078, 4416, 22078, 4416, 22078, 2200, 30709)],
}
```

Key observation: 山东 in 2021 had NO mid-year adjustment (full-year same base), then from 2022 onward adjusts in Aug/Sep.

## Example: 北京 (Beijing) — shows medical/pension split

```python
'北京': {
    # 2021: Beijing had a unique situation — pension base changed in July
    # while medical base had its own upper limit
    2021: [(1, 6,  3613, 26541, 5360, 29732, 3613, 26541, 2320, 27786),
           (7, 12, 5643, 28221, 5643, 28221, 5643, 28221, 2320, 27786)],
}
```

Note: 北京 medical base (5,360-29,732) differed from pension base (3,613-26,541) in H1 2021. After July, they unified.

## 2025-2026: Estimation approach

For years where official data is not yet published, estimate by applying the province's historical average wage growth rate (~5% YoY) to the most recent known base. Always tag these as `# 预估`.

```python
# 2025 H2 = 预估(2024 H2 × 1.05)
2025: [(1, 7,  4416, 22078, 4416, 22078, 4416, 22078, 2200, 32360),   # confirmed H1
       (8, 12, 4600, 23000, 4600, 23000, 4600, 23000, 2200, 32360)],  # 预估 H2
```

## 13 provinces covered in the reference implementation

The full base table in the calculator script covers:
北京, 天津, 河北, 山西, 内蒙古, 山东, 青岛(计划单列市), 河南, 江苏, 浙江, 宁波(计划单列市), 四川, 陕西

Data range: 2021-2026 (2025 H2 and 2026 are estimates).

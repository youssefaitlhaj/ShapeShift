"""
Builds public/foods/bls-4.0.json from the official BLS 4.0 spreadsheet.

The Bundeslebensmittelschlüssel is Germany's national food composition table,
published by the Max Rubner-Institut under CC BY 4.0:

  Max Rubner-Institut (2025): Bundeslebensmittelschlüssel (BLS), Version 4.0 -
  Deutsche Nährstoffdatenbank. DOI 10.25826/Data20251217-134202-0
  https://blsdb.de/download

Only the six values the app tracks are kept, per 100 g, so the file the
browser downloads is a few hundred kilobytes instead of the 14 MB workbook.
Values are copied, never recomputed: energy is BLS's own ENERCC, which it
derives with the EU 1169/2011 conversion factors.

Usage (needs openpyxl):

  python3 -m venv .venv && .venv/bin/pip install openpyxl
  .venv/bin/python scripts/build-bls.py path/to/BLS_4_0_Daten_2025_DE.xlsx
"""

import json
import sys
from pathlib import Path

import openpyxl

# BLS component code -> what the app calls it. Units are per 100 g of food.
COLUMNS = {
    "ENERCC": "kcal",
    "PROT625": "protein",
    "CHO": "carbs",
    "FAT": "fat",
    "FIBT": "fiber",
    # mg/100 g, unlike the rest. Iron is the one micronutrient tracked, because
    # the reference intake differs so much by sex and life stage.
    "FE": "iron",
}


def number(value):
    """
    Blank and '-' cells are 'not determined', 'TR' is a trace, and '<LOD' /
    '<LOQ' are below the limit of detection or quantification. All of them are
    read as zero, which is what they amount to in a meal.
    """
    if value is None:
        return 0
    if isinstance(value, str):
        text = value.strip().replace(",", ".")
        if text in ("", "-", "TR") or text.startswith("<"):
            return 0
        return float(text)
    return float(value)


def main(source: str) -> None:
    sheet = openpyxl.load_workbook(source, read_only=True).active
    rows = sheet.iter_rows(values_only=True)
    header = next(rows)

    # Value columns are headed "<CODE> <German name> [unit/100g]"; the source and
    # reference columns beside them share the prefix, so match on the unit too.
    index = {}
    for i, title in enumerate(header):
        if title is None:
            continue
        code = str(title).split(" ", 1)[0]
        if code in COLUMNS and "/100g]" in str(title):
            index[code] = i
    missing = set(COLUMNS) - set(index)
    if missing:
        sys.exit(f"Columns not found: {sorted(missing)}")

    foods = []
    for row in rows:
        code, name_de, name_en = row[0], row[1], row[2]
        if code is None or name_de is None:
            continue
        values = [number(row[index[c]]) for c in COLUMNS]
        foods.append(
            [
                str(code),
                str(name_de).strip(),
                str(name_en or "").strip(),
                round(values[0]),
                *(round(v, 1) for v in values[1:]),
            ]
        )

    out = Path(__file__).resolve().parent.parent / "public" / "foods" / "bls-4.0.json"
    out.parent.mkdir(parents=True, exist_ok=True)
    payload = {
        "source": "Max Rubner-Institut (2025): Bundeslebensmittelschlüssel (BLS), Version 4.0",
        "licence": "CC BY 4.0",
        "doi": "10.25826/Data20251217-134202-0",
        "fields": ["code", "de", "en", "kcal", "protein", "carbs", "fat", "fiber", "iron"],
        "foods": foods,
    }
    out.write_text(json.dumps(payload, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    print(f"Wrote {len(foods)} foods to {out}")


if __name__ == "__main__":
    if len(sys.argv) != 2:
        sys.exit(__doc__)
    main(sys.argv[1])

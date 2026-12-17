# -*- coding: utf-8 -*-
"""Núcleo local do Cálculo de Dose. Sem internet e sem dependências externas."""
from __future__ import annotations

import json
import os
import re
import uuid
import zipfile
from datetime import datetime
from pathlib import Path
from xml.sax.saxutils import escape

APP_NAME = "CalculoDeDose"

FORMULATIONS = [
    ("CS", "Suspensão de cápsulas", "Líquido"),
    ("EC", "Concentrado emulsionável", "Líquido"),
    ("EW", "Emulsão óleo em água", "Líquido"),
    ("ME", "Microemulsão", "Líquido"),
    ("OD", "Dispersão oleosa", "Líquido"),
    ("SC", "Suspensão concentrada", "Líquido"),
    ("SE", "Suspoemulsão", "Líquido"),
    ("SL", "Concentrado solúvel", "Líquido"),
    ("ZC", "Formulação mista CS + SC", "Líquido"),
    ("GR", "Granulado", "Sólido"),
    ("SG", "Granulado solúvel em água", "Sólido"),
    ("SP", "Pó solúvel em água", "Sólido"),
    ("WG", "Granulado dispersível em água", "Sólido"),
    ("WP", "Pó molhável", "Sólido"),
]
FORMULATION_ALIASES = {
    "WDG": "WG", "DF": "WG", "DG": "WG", "GDA": "WG",
    "GRD": "WG", "GRDA": "WG", "FL": "SC", "F": "SC", "CE": "EC",
}
FORMULATION_MAP = {code: (label, state) for code, label, state in FORMULATIONS}
BLOCKED_FORMULATIONS = {"GA", "KK", "KL", "KP", "PS"}
BLOCKED_MESSAGES = {
    "GA": "A formulação GA é gasosa e não pode ser convertida em mL ou g por recipiente.",
    "KK": "KK é uma embalagem combinada sólido/líquido. Cadastre cada componente separadamente.",
    "KL": "KL é uma embalagem combinada líquido/líquido. Cadastre cada componente separadamente.",
    "KP": "KP é uma embalagem combinada sólido/sólido. Cadastre cada componente separadamente.",
    "PS": "PS indica semente revestida, não uma formulação para cálculo de calda.",
}


def app_data_dir() -> Path:
    if os.name == "nt":
        base = os.environ.get("APPDATA") or str(Path.home() / "AppData" / "Roaming")
        path = Path(base) / "Calculo de Dose"
    else:
        path = Path.home() / ".local" / "share" / "calculo-de-dose"
    path.mkdir(parents=True, exist_ok=True)
    return path


def database_path() -> Path:
    return app_data_dir() / "dados.json"


def default_database() -> dict:
    return {"products": [], "calculations": [], "sessionResults": [], "theme": "light"}


def load_database() -> dict:
    path = database_path()
    if not path.exists():
        return default_database()
    try:
        data = json.loads(path.read_text(encoding="utf-8"))
        base = default_database()
        if isinstance(data, dict):
            for key in base:
                if key in data:
                    base[key] = data[key]
        for key in ("products", "calculations", "sessionResults"):
            if not isinstance(base[key], list):
                base[key] = []
        if base.get("theme") not in ("light", "dark"):
            base["theme"] = "light"
        return base
    except (OSError, json.JSONDecodeError):
        return default_database()


def save_database(data: dict) -> None:
    path = database_path()
    tmp = path.with_suffix(".tmp")
    tmp.write_text(json.dumps(data, ensure_ascii=False, indent=2), encoding="utf-8")
    tmp.replace(path)


def make_id() -> str:
    return uuid.uuid4().hex


def parse_number(value) -> float:
    text = str(value if value is not None else "").strip().replace("\u00a0", "").replace(" ", "")
    if not text:
        raise ValueError("Informe um valor numérico.")
    if "," in text and "." in text:
        if text.rfind(",") > text.rfind("."):
            text = text.replace(".", "").replace(",", ".")
        else:
            text = text.replace(",", "")
    elif "," in text:
        text = text.replace(",", ".")
    try:
        number = float(text)
    except ValueError as exc:
        raise ValueError(f"Valor numérico inválido: {value}") from exc
    if number != number or number in (float("inf"), float("-inf")):
        raise ValueError("Informe um número válido.")
    return number


def fmt(value: float, max_decimals: int = 8) -> str:
    rounded = f"{float(value):.{max_decimals}f}".rstrip("0").rstrip(".")
    if rounded in ("-0", ""):
        rounded = "0"
    return rounded.replace(".", ",")


def formulation_state(code: str, manual_state: str = "") -> str:
    raw = (code or "").strip().upper()
    if raw in BLOCKED_FORMULATIONS:
        return ""
    normalized = FORMULATION_ALIASES.get(raw, raw)
    found = FORMULATION_MAP.get(normalized)
    if found:
        return found[1]
    return manual_state if manual_state in ("Líquido", "Sólido") else ""


def is_solid(physical_state: str) -> bool:
    return physical_state == "Sólido"


def dose_unit(physical_state: str) -> str:
    return "g/ha" if is_solid(physical_state) else "L/ha"


def amount_unit(physical_state: str) -> str:
    return "g" if is_solid(physical_state) else "mL"


def validate_product_record(record: dict, existing_products: list | None = None) -> dict:
    name = str(record.get("name", "")).strip()
    active = str(record.get("activeIngredient", "")).strip()
    code = str(record.get("formulationCode", "")).strip().upper()
    manual = str(record.get("physicalState", record.get("form", ""))).strip()
    if not name:
        raise ValueError("Informe o nome comercial do produto.")
    if not active:
        raise ValueError("Informe o ingrediente ativo.")
    if not code:
        raise ValueError("Selecione a formulação.")
    if code in BLOCKED_FORMULATIONS:
        raise ValueError(BLOCKED_MESSAGES[code])
    state = formulation_state(code, manual)
    if not state:
        raise ValueError("Não foi possível identificar o estado físico dessa formulação.")
    if existing_products and any(p.get("name", "").casefold() == name.casefold() for p in existing_products):
        raise ValueError("Este produto já está cadastrado.")
    concentration_raw = record.get("concentration")
    concentration = None
    if concentration_raw not in (None, ""):
        concentration = parse_number(concentration_raw)
        if concentration <= 0:
            raise ValueError("A concentração deve ser maior que zero.")
    return {
        "id": record.get("id") or make_id(),
        "name": name,
        "activeIngredient": active,
        "formulationCode": code,
        "form": state,
        "physicalState": state,
        "concentration": concentration,
        "concentrationUnit": str(record.get("concentrationUnit", "") or ""),
    }


def calculate_treatment(treatment: str, spray_volume, product_inputs: list[dict]) -> dict:
    treatment = str(treatment or "").strip()
    if not treatment:
        raise ValueError("Informe a identificação do tratamento (ex.: T1).")
    volume = parse_number(spray_volume)
    if volume <= 0:
        raise ValueError("Informe um volume de calda maior que zero.")
    if not 1 <= len(product_inputs) <= 3:
        raise ValueError("Cada tratamento deve ter de um a três produtos.")

    products = []
    for item in product_inputs:
        name = str(item.get("name", "")).strip()
        code = str(item.get("formulationCode", "")).strip().upper()
        if not name:
            raise ValueError("Informe o nome comercial de todos os produtos.")
        if code in BLOCKED_FORMULATIONS:
            raise ValueError(BLOCKED_MESSAGES[code])
        if not code:
            raise ValueError("Selecione a formulação de cada produto.")
        state = formulation_state(code, item.get("physicalState", item.get("form", "")))
        if not state:
            raise ValueError(f"Confirme o estado físico da formulação de {name}.")
        dose = parse_number(item.get("dose", ""))
        if dose <= 0:
            raise ValueError(f"Informe uma dose comercial maior que zero para {name}.")
        solid = is_solid(state)
        q100 = dose * (0.1 if solid else 100.0) / volume
        q2000 = dose * (2.0 if solid else 2000.0) / volume
        products.append({
            "name": name,
            "activeIngredient": str(item.get("activeIngredient", "") or ""),
            "formulationCode": code,
            "form": state,
            "physicalState": state,
            "dose": dose,
            "doseUnit": dose_unit(state),
            "q100": q100,
            "q2000": q2000,
            "unit": amount_unit(state),
            "stock": (not solid and q100 < 0.1),
        })
    return {
        "id": make_id(),
        "treatment": treatment,
        "sprayVolume": volume,
        "products": products,
        "createdAt": datetime.now().isoformat(timespec="seconds"),
        "saved": False,
    }


def convert_active_dose(physical_state: str, ia_dose, concentration, basis: str = "ia", concentration_unit: str = "") -> dict:
    ia = parse_number(ia_dose)
    conc = parse_number(concentration)
    if ia <= 0:
        raise ValueError("Informe a dose do ingrediente ativo maior que zero.")
    if conc <= 0:
        raise ValueError("Informe uma concentração maior que zero.")
    base_label = "e.a." if basis == "ea" else "i.a."
    if physical_state == "Líquido":
        if concentration_unit not in ("", "g/L"):
            raise ValueError("Para produtos líquidos, informe a concentração em g/L.")
        amount = ia / conc
        return {"amount": amount, "unit": "L/ha", "concentrationUnit": f"g {base_label}/L"}
    if physical_state == "Sólido":
        if concentration_unit == "% m/m":
            conc *= 10.0  # 1% m/m = 10 g/kg
        amount = ia / conc * 1000.0
        unit = "% m/m convertido para g/kg" if concentration_unit == "% m/m" else f"g {base_label}/kg"
        return {"amount": amount, "unit": "g/ha", "concentrationUnit": unit}
    raise ValueError("Selecione o estado físico do produto.")


def report_rows(calculations: list[dict]) -> list[dict]:
    rows = []
    for calc in calculations:
        rows.append({
            "treatment": calc.get("treatment", "Sem identificação"),
            "d100": "\n".join(f"{p.get('name', '')} — {fmt(p.get('q100', 0))} {p.get('unit', '')}" for p in calc.get("products", [])),
            "d2": "\n".join(f"{p.get('name', '')} — {fmt(p.get('q2000', 0))} {p.get('unit', '')}" for p in calc.get("products", [])),
        })
    return rows


def export_xlsx(calculations: list[dict], filepath: str | Path) -> Path:
    """Gera XLSX clean, sem necessidade de Excel ou bibliotecas de terceiros."""
    if not calculations:
        raise ValueError("Não há tratamentos selecionados para exportar.")
    headers = ["Tratamento", "Dose para 100 mL", "Dose para 2 L"]
    rows = report_rows(calculations)

    def col_name(n: int) -> str:
        result = ""
        while n:
            n, rem = divmod(n - 1, 26)
            result = chr(65 + rem) + result
        return result

    def xml_cell(ref: str, value: str, style: int) -> str:
        text = escape(str(value)).replace("\n", "&#10;")
        return f'<c r="{ref}" t="inlineStr" s="{style}"><is><t xml:space="preserve">{text}</t></is></c>'

    sheet_rows = ['<row r="1" ht="25" customHeight="1">' + ''.join(xml_cell(f"{col_name(i+1)}1", h, 1) for i, h in enumerate(headers)) + '</row>']
    for index, row in enumerate(rows, start=2):
        vals = [row["treatment"], row["d100"], row["d2"]]
        lines = max(1, *(str(v).count("\n") + 1 for v in vals[1:]))
        height = min(100, max(28, 18 * lines))
        cells = ''.join(xml_cell(f"{col_name(i+1)}{index}", val, 2) for i, val in enumerate(vals))
        sheet_rows.append(f'<row r="{index}" ht="{height}" customHeight="1">{cells}</row>')
    last = len(rows) + 1
    sheet_xml = (
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
        '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">'
        '<sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>'
        '<sheetFormatPr defaultRowHeight="18"/><cols>'
        '<col min="1" max="1" width="22" customWidth="1"/>'
        '<col min="2" max="3" width="42" customWidth="1"/>'
        f'</cols><sheetData>{"".join(sheet_rows)}</sheetData><autoFilter ref="A1:C{last}"/></worksheet>'
    )
    files = {
        '[Content_Types].xml': '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>',
        '_rels/.rels': '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>',
        'xl/workbook.xml': '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="Relatorio de doses" sheetId="1" r:id="rId1"/></sheets></workbook>',
        'xl/_rels/workbook.xml.rels': '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>',
        'xl/styles.xml': '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><fonts count="2"><font><sz val="11"/><name val="Aptos"/></font><font><b/><sz val="11"/><color rgb="FF252B35"/><name val="Aptos"/></font></fonts><fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FFE9EDF2"/><bgColor indexed="64"/></patternFill></fill></fills><borders count="2"><border><left/><right/><top/><bottom/><diagonal/></border><border><left style="thin"><color rgb="FFE0E4E9"/></left><right style="thin"><color rgb="FFE0E4E9"/></right><top style="thin"><color rgb="FFE0E4E9"/></top><bottom style="thin"><color rgb="FFE0E4E9"/></bottom><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="3"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/><xf numFmtId="0" fontId="1" fillId="2" borderId="1" applyFont="1" applyFill="1" applyBorder="1"/><xf numFmtId="0" fontId="0" fillId="0" borderId="1" applyBorder="1" applyAlignment="1"><alignment vertical="center" wrapText="1"/></xf></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>',
        'xl/worksheets/sheet1.xml': sheet_xml,
    }
    path = Path(filepath)
    path.parent.mkdir(parents=True, exist_ok=True)
    with zipfile.ZipFile(path, 'w', zipfile.ZIP_DEFLATED) as zf:
        for name, content in files.items():
            zf.writestr(name, content)
    return path


def backup_database(filepath: str | Path, data: dict) -> Path:
    path = Path(filepath)
    path.write_text(json.dumps(data, ensure_ascii=False, indent=2), encoding="utf-8")
    return path


def restore_database(filepath: str | Path) -> dict:
    data = json.loads(Path(filepath).read_text(encoding="utf-8"))
    if not isinstance(data, dict):
        raise ValueError("Arquivo de backup inválido.")
    for key in ("products", "calculations", "sessionResults"):
        if not isinstance(data.get(key, []), list):
            raise ValueError("Arquivo de backup inválido.")
    base = default_database()
    base.update(data)
    return base

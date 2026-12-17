# -*- coding: utf-8 -*-
"""Testes locais do núcleo de cálculo. Execute com: py -3 testar_calculos.py"""
from pathlib import Path
from tempfile import TemporaryDirectory
from calculo_dose_core import calculate_treatment, formulation_state, convert_active_dose, export_xlsx


def run():
    assert formulation_state("CS") == "Líquido"
    assert formulation_state("WG") == "Sólido"
    assert formulation_state("WDG") == "Sólido"

    liquid = calculate_treatment("T1", "200", [{"name": "Reator 360 CS", "formulationCode": "CS", "dose": "0,6"}])
    assert abs(liquid["products"][0]["q100"] - 0.3) < 1e-10
    assert abs(liquid["products"][0]["q2000"] - 6.0) < 1e-10
    assert liquid["products"][0]["unit"] == "mL"

    solid = calculate_treatment("T2", "200", [{"name": "Produto WG", "formulationCode": "WG", "dose": "50"}])
    assert abs(solid["products"][0]["q100"] - 0.025) < 1e-10
    assert abs(solid["products"][0]["q2000"] - 0.5) < 1e-10
    assert solid["products"][0]["unit"] == "g"

    mix = calculate_treatment("T3", "200", [
        {"name": "Reator 360 CS", "formulationCode": "CS", "dose": "0,6"},
        {"name": "Produto WG", "formulationCode": "WG", "dose": "50"},
    ])
    assert len(mix["products"]) == 2
    assert mix["products"][0]["unit"] == "mL"
    assert mix["products"][1]["unit"] == "g"

    assert abs(convert_active_dose("Líquido", 400, 200)["amount"] - 2.0) < 1e-10
    assert abs(convert_active_dose("Sólido", 35, 840)["amount"] - 41.6666666667) < 1e-8
    assert abs(convert_active_dose("Sólido", 35, 84, concentration_unit="% m/m")["amount"] - 41.6666666667) < 1e-8

    with TemporaryDirectory() as temp:
        output = Path(temp) / "Relatorio_de_Doses.xlsx"
        export_xlsx([liquid, solid, mix], output)
        assert output.exists() and output.stat().st_size > 1000
        try:
            import openpyxl
            wb = openpyxl.load_workbook(output, data_only=True)
            ws = wb.active
            assert ws.max_row == 4 and ws.max_column == 3
            assert ws["A2"].value == "T1"
            assert "0,3 mL" in ws["B2"].value
        except ImportError:
            pass

    print("Todos os testes passaram.")


if __name__ == "__main__":
    run()

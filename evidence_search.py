"""Find source references for the Kaspersky hypothesis in local customer materials."""

from io import BytesIO
import re
from zipfile import ZipFile

from openpyxl import load_workbook

PRODUCT = re.compile(r"kaspersky|касперск", re.IGNORECASE)
TOPICS = {
    "подбор лицензии": re.compile(r"конфигуратор|подбор|редакци", re.IGNORECASE),
    "корзина и оформление": re.compile(r"корзин|оформлен", re.IGNORECASE),
    "помощь менеджера": re.compile(r"менеджер|консультац", re.IGNORECASE),
}
INTERVIEW_LIMIT = 300


def find_interviews(path):
    matches = []
    with ZipFile(path) as archive:
        for name in archive.namelist():
            if not name.endswith(".xlsx"):
                continue
            workbook = load_workbook(BytesIO(archive.read(name)), read_only=True, data_only=True)
            try:
                for sheet in workbook:
                    for number, row in enumerate(sheet.iter_rows(max_row=INTERVIEW_LIMIT, values_only=True), 1):
                        cells = [cell for cell in row if isinstance(cell, str)]
                        if not any(PRODUCT.search(cell) for cell in cells):
                            continue
                        topics = [label for label, pattern in TOPICS.items() if any(pattern.search(cell) for cell in cells)]
                        if topics:
                            matches.append({
                                "source": f"{name.rsplit('/', 1)[-1]} / {sheet.title}",
                                "row": number,
                                "detail": ", ".join(topics),
                            })
            finally:
                workbook.close()
    return matches


def find_competitors(path):
    workbook = load_workbook(path, read_only=True, data_only=True)
    matches = []
    try:
        for name in ("04_Покупка_Счет", "03_Цена"):
            sheet = workbook[name]
            for number, row in enumerate(sheet.values, 1):
                competitor, product = row[:2]
                if isinstance(competitor, str) and isinstance(product, str) and PRODUCT.search(product):
                    matches.append({
                        "source": f"{path.name} / {name}",
                        "row": number,
                        "detail": f"{competitor} · {product}",
                    })
    finally:
        workbook.close()
    return matches


def search_context(interviews=None, competitors=None):
    groups = []
    if interviews:
        groups.append({
            "title": "Интервью",
            "note": f"Поиск по первым {INTERVIEW_LIMIT} строкам каждого листа. Темы отмечены по словам в той же строке. Содержание нужно проверить по первоисточнику.",
            "matches": find_interviews(interviews),
        })
    if competitors:
        groups.append({
            "title": "Конкурентное исследование",
            "note": "Строки Kaspersky в сравнении цен и покупки. Проверьте редакцию, срок и сценарий перед сравнением.",
            "matches": find_competitors(competitors),
        })
    return groups

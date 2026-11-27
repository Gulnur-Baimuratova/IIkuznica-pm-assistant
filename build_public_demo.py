"""Generate public demo pages using only synthetic inputs."""

from datetime import date, timedelta
from pathlib import Path
from tempfile import TemporaryDirectory

from openpyxl import Workbook

from decision_card import COMPARISON, PERIODS, PRODUCT, build_card
from render_card import render

DOCS = Path(__file__).resolve().parent / "docs"


def write_fixture(path):
    workbook = Workbook()
    sales = workbook.active
    sales.title = "Продажи"
    sales.append(["week_start", "product_family", "orders_index", "comment"])
    for index, (start, end) in enumerate(PERIODS):
        for offset in range(0, (end - start).days + 1, 7):
            week = start + timedelta(days=offset)
            partial = "Неполная неделя" if week == date(2026, 11, 16) else ""
            sales.append([week.isoformat(), PRODUCT, 150 if index == 0 else 105, partial])
            sales.append([week.isoformat(), COMPARISON, 100, partial])

    releases = workbook.create_sheet("Релизы")
    releases.append(["release_id", "release_date", "description"])
    releases.append(["R-08", "2026-09-29", "Синтетический пример изменения учёта визитов."])
    releases.append(["R-09", "2026-10-01", "Синтетический пример запуска нового подбора лицензии."])

    backlog = workbook.create_sheet("Бэклог_задачи")
    backlog.append(["task_id", "description_short", "status"])
    backlog.append(["T-08", "Синтетическая задача о проверке разметки корзины.", "New"])

    metrics = workbook.create_sheet("Метрики_справочник")
    metrics.append(["metric_id", "comment"])
    metrics.append(["cfg_add_to_cart_rate", "В демонстрационных данных нет надёжного измерения перехода."])
    workbook.save(path)
    workbook.close()


def main():
    with TemporaryDirectory() as directory:
        workbook = Path(directory) / "synthetic-demo.xlsx"
        write_fixture(workbook)
        pages = (
            ("index.html", 20, "no-signal.html", "Проверить порог 40%"),
            ("no-signal.html", 40, "index.html", "Вернуться к порогу 20%"),
        )
        for filename, threshold, link, label in pages:
            card = build_card(workbook, threshold)
            html = render(card).replace(
                "Источник · историческая выгрузка Softline",
                "Источник · синтетические данные для публичного демо",
            )
            html = html.replace(
                "<main>",
                f'<main><nav aria-label="Режимы демонстрации"><p>Порог падения {threshold}% · '
                f'<a href="{link}">{label}</a> · '
                '<a href="metrica-test.html">Проверка счётчика Метрики</a></p></nav>',
                1,
            )
            (DOCS / filename).write_text(html, encoding="utf-8")


if __name__ == "__main__":
    main()

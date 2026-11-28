"""Assemble the Kaspersky decision card from a local PM workbook."""

import argparse
import json
from datetime import date
from pathlib import Path

from openpyxl import load_workbook

from orders_signal import build_signal

PRODUCT = "Kaspersky Endpoint Security"
COMPARISON = "Astra Linux Special Edition"
PERIODS = (
    (date(2026, 6, 29), date(2026, 9, 21)),
    (date(2026, 10, 5), date(2026, 11, 16)),
)
CART_METRIC = "cfg_add_to_cart_rate"


def records(workbook, sheet, id_field):
    rows = iter(workbook[sheet].values)
    headers = next(rows)
    result = {}
    for row in rows:
        record = dict(zip(headers, row))
        key = record[id_field]
        if key is not None:
            result[key] = record
    return result


def build_card(path, threshold=20):
    signal = build_signal(path, PERIODS, PRODUCT, COMPARISON, threshold)
    workbook = load_workbook(path, read_only=True, data_only=True)
    try:
        releases = records(workbook, "Релизы", "release_id")
        tasks = records(workbook, "Бэклог_задачи", "task_id")
        metrics = records(workbook, "Метрики_справочник", "metric_id")
    finally:
        workbook.close()
    return assemble_card(signal, releases, tasks, metrics)


def assemble_card(signal, releases, tasks, metrics):
    evidence = []
    for release_id in ("R-08", "R-09", "R-10"):
        release = releases.get(release_id)
        if release:
            evidence.append({
                "source": "Релизы",
                "id": release_id,
                "date": str(release["release_date"])[:10],
                "detail": release["description"],
            })

    cart_metric = metrics.get(CART_METRIC)
    if cart_metric:
        evidence.append({
            "source": "Метрики_справочник",
            "id": CART_METRIC,
            "detail": cart_metric["comment"],
        })

    task = tasks.get("T-08")
    if task:
        evidence.append({
            "source": "Бэклог_задачи",
            "id": task["task_id"],
            "detail": task["description_short"],
            "status": task["status"],
        })

    action = "Проверить путь от выбора лицензии до корзины и сверить отправку события электронной торговли."
    if task:
        action += " Связать результат с T-08 и предложить пересмотр приоритета."
    else:
        action += " Найти существующую задачу по разметке перед добавлением новой."

    card = {
        "signal": signal,
        "evidence": evidence,
        "conclusion": "Причина изменения индекса пока не установлена.",
        "limitations": [
            "Продажи включают только самостоятельные заказы.",
            "Astra служит сравнительным ориентиром. Сравнение не устанавливает причинность.",
            "Переход от конфигуратора Kaspersky к корзине не измерен надёжно.",
            "Прямые свидетельства причины в исследованиях и конкурентном анализе ещё не проверены в этом прогоне.",
        ],
    }
    if signal["signal_detected"] is not True:
        card["conclusion"] = "Порог сигнала не подтверждён. Проверьте достаточность наблюдений и параметры сравнения."
        return card

    card.update({
        "next_action": action,
        "hypotheses": [
            {
                "statement": "На пути от выбора лицензии до корзины есть препятствие.",
                "check": "Пройти редакции Standard, Advanced и Cloud на десктопе и мобильном.",
            },
            {
                "statement": "Событие теряется при рабочей корзине, а падение заказов связано с другим фактором.",
                "check": "Сопоставить успешное добавление с отправкой события. При необходимости проверить смену канала и другие релизы.",
            },
        ],
        "backlog_draft": {
            "title": "Проверить путь от конфигуратора Kaspersky до корзины",
            "description": action,
            "tag": "сгенерирована ИИ-помощником",
            "related_task_ids": [task["task_id"]] if task else [],
            "status": "draft",
        },
        "followup": {
            "status": "awaiting_fix_and_data",
            "full_weeks": 4,
            "metric": "self_service_orders_index",
            "comparison": COMPARISON,
            "success_rule": "Согласовать порог восстановления к базовому уровню до начала контрольного замера.",
        },
    })
    return card


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("workbook", type=Path)
    parser.add_argument("--drop-threshold", type=float, default=20)
    args = parser.parse_args()
    if not 0 < args.drop_threshold <= 100:
        parser.error("Choose a drop threshold in (0, 100].")
    try:
        card = build_card(args.workbook, args.drop_threshold)
    except (OSError, KeyError, ValueError) as error:
        parser.error(str(error))
    print(json.dumps(card, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()

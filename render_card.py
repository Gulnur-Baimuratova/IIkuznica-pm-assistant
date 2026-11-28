"""Render an offline decision card from the local customer workbook."""

import argparse
from datetime import date
from math import isfinite
import os
from html import escape
import json
from pathlib import Path
from string import Template
from urllib.parse import quote

from agent_review import AgentError, run_agent
from decision_card import build_card
from evidence_search import search_context
from followup import evaluate_followup
from orders_signal import read_orders
from metrika import MetricaError, goal_counts, list_goals, positive_id

TEMPLATE = Path(__file__).with_name("decision_card.html")


def render_metrica(report):
    if not report:
        return ""
    rows = "".join(
        f"<tr><th scope='row'>{escape(name)}</th>"
        f"<td>{count if count is not None else 'Нет данных'}</td></tr>"
        for name, count in report["goals"]
    )
    sampling = {True: "Да", False: "Нет", None: "Метрика не указала"}.get(
        report["sampled"], "Метрика не указала"
    )
    return (
        "<section aria-labelledby='metrica'><h2 id='metrica'>Яндекс.Метрика · тестовый счётчик команды</h2>"
        f"<p>Период отчёта {escape(report['start'])} — {escape(report['end'])}.</p>"
        f"<p>Семплирование — {sampling}.</p>"
        "<div class='table'><table><thead><tr><th scope='col'>Цель</th>"
        f"<th scope='col'>Достижения</th></tr></thead><tbody>{rows}</tbody></table></div>"
        "<p class='muted'>Тестовые события. Исторический разбор Softline использует выданную выгрузку.</p></section>"
    )


def read_metrica_demo(counter_id, goal_ids, start, end, token):
    names = {goal["id"]: goal["name"] for goal in list_goals(counter_id, token)}
    if any(goal_id not in names for goal_id in goal_ids):
        raise MetricaError("Указанная цель отсутствует в ответе тестового счётчика.")
    report = goal_counts(counter_id, token, goal_ids, start, end)
    report["goals"] = [
        (str(names[goal_id] or goal_id), report["goal_reaches"][goal_id]) for goal_id in goal_ids
    ]
    if any(value is not None and type(value) not in (int, float) for _, value in report["goals"]):
        raise MetricaError("Ответ Метрики содержит некорректный итог по цели.")
    return report


def render(card, *, model_label="Локальная модель"):
    signal = card["signal"]
    product = signal["product"]
    comparison = signal["comparison"]

    def metric_row(name):
        baseline = signal["baseline"]["means"][name]
        followup = signal["followup"]["means"][name]
        change = signal["change_percent"][name]
        base_text = f"{baseline:.2f}".replace(".", ",") if baseline is not None else "—"
        after_text = f"{followup:.2f}".replace(".", ",") if followup is not None else "—"
        delta = f"{change:+.1f}%".replace(".", ",") if change is not None else "Нет базы"
        return (
            f"<tr><th scope='row'>{escape(name)}</th><td>{base_text}</td>"
            f"<td>{after_text}</td><td>{delta}</td></tr>"
        )

    review = card.get("agent_review")
    action = review["recommended_action"] if review else card.get("next_action")
    sections = []
    if action:
        hypotheses = "".join(
            f"<li><strong>{escape(item['statement'])}</strong><p>{escape(item['check'])}</p></li>"
            for item in card["hypotheses"]
        )
        draft = card["backlog_draft"]
        export = {
            **draft,
            "description": f"{action} {draft['description']}" if review else draft["description"],
            "followup": {
                key: card["followup"][key]
                for key in ("status", "full_weeks", "metric", "comparison", "success_rule")
            },
        }
        draft_url = "data:application/json;charset=utf-8," + quote(
            json.dumps(export, ensure_ascii=False, indent=2), safe=""
        )

        followup = card["followup"]
        result = followup.get("result")
        followup_html = ""
        if result:
            statuses = {
                "awaiting_data": "Недостаточно полных данных. Контроль открыт.",
                "recovery_threshold_met": "Порог достигнут. Продакт может рассмотреть закрытие после проверки разметки.",
                "review_hypotheses": "Индекс ниже порога. Пересмотрите гипотезы.",
            }
            means = result["means"]
            comparison_text = ""
            if means:
                comparison_text = (
                    f"<p>Средние индексы за контрольный период — {escape(product)} {means[product]:.2f}, "
                    f"{escape(comparison)} {means[comparison]:.2f}.</p>"
                )
            gaps = "".join(
                f"<li>{escape(gap['family'])} · {escape(gap['week'])} · "
                f"{'неполная неделя' if gap['reason'] == 'partial' else 'нет данных'}</li>"
                for gap in result["gaps"]
            )
            gap_html = f"<ul>{gaps}</ul>" if gaps else ""
            followup_html = (
                f"<p><strong>{statuses[result['status']]}</strong></p>"
                f"<p>Дата исправления {result['fix_date']}. Окно {result['start']} — {result['end']}. "
                f"Порог индекса {result['target']:.2f}.</p>{comparison_text}{gap_html}"
            )
        sections.append(
            f"<details><summary>Гипотезы и способы проверки</summary><ol>{hypotheses}</ol></details>"
            f"<details><summary>Черновик задачи и контроль</summary><h3>{escape(draft['title'])}</h3>"
            f"<p>{escape(export['description'])}</p><p>Тег — {escape(draft['tag'])}</p>"
            f"<p><a class='download' download='backlog-draft.json' href='{draft_url}'>Скачать черновик задачи</a></p>"
            f"<h3>Повторный замер</h3><p>{followup['full_weeks']} полные недели после исправления. "
            f"{escape(followup['success_rule'])}</p>{followup_html}</details>"
        )

    evidence = "".join(
        f"<li><strong>{escape(item['id'])}</strong> · {escape(item['source'])}"
        f"{' · ' + escape(item['date']) if item.get('date') else ''}"
        f"<p>{escape(item['detail'] or 'Описание отсутствует')}</p></li>"
        for item in card["evidence"]
    )
    limits = "".join(f"<li>{escape(item)}</li>" for item in card["limitations"])
    sections.append(
        f"<details><summary>Источники и ограничения</summary><ul>{evidence}</ul>"
        f"<h3>Что учитывать при выводах</h3><ul>{limits}</ul></details>"
    )

    if card.get("context"):
        groups = []
        for group in card["context"]:
            matches = group["matches"]
            rows = "".join(
                f"<li>{escape(item['detail'])}<br><small>{escape(item['source'])} · строка {item['row']}</small></li>"
                for item in matches[:8]
            )
            body = f"<ul>{rows}</ul>" if rows else "<p>Совпадений в просмотренных строках нет.</p>"
            if len(matches) > 8:
                body += f"<p>Показано 8 из {len(matches)} совпадений.</p>"
            groups.append(f"<h3>{escape(group['title'])}</h3><p>{escape(group['note'])}</p>{body}")
        sections.append(
            "<details><summary>Контекст из интервью и конкурентного анализа</summary>"
            "<p>Совпадения помогают выбрать проверки. Связь с причиной падения пока не установлена.</p>"
            + "".join(groups) + "</details>"
        )

    if review:
        steps = []
        for step in review["trace"]:
            refs = ", ".join(str(item.get("id", item["source"])) for item in step["evidence"])
            summaries = []
            for item in step["evidence"]:
                if "matches" in item:
                    summaries.append(f"{item['source']} — совпадений {item['matches']}.")
                elif item.get("detail"):
                    summaries.append(str(item["detail"]))
            details = "".join(f"<p>{escape(summary)}</p>" for summary in summaries)
            steps.append(
                f"<li><strong>{escape(step['title'])}</strong> · "
                f"{escape(refs or 'Свидетельства не найдены')}{details}</li>"
            )
        sections.append(
            "<details open><summary>Проверки, выбранные моделью</summary>"
            f"<p>{escape(model_label)} {escape(review['model'])}</p><ol>{''.join(steps)}</ol>"
            f"<p><strong>Рекомендация модели</strong> — {escape(review['recommended_action'])}</p>"
            f"<p class='muted'>Время агентного разбора {review['elapsed_seconds']:.2f} с.</p></details>"
        )

    def period(window):
        weeks = window["weeks"]
        return f"{weeks[0]} — {weeks[-1]} · {len(weeks)} недель"

    omissions = []
    for window in (signal["baseline"], signal["followup"]):
        for item in window["excluded_weeks"]:
            reason = {"partial": "неполная неделя", "missing": "нет сопоставимых данных"}[item["reason"]]
            omissions.append(f"{item['week']} — {reason}")
    omitted = "".join(f"<li>{escape(item)}</li>" for item in omissions)
    delta = signal["change_percent"][product]
    status = {True: "Сигнал обнаружен", False: "Порог не достигнут", None: "Нет базы"}[signal["signal_detected"]]
    values = {
        "metrica": render_metrica(card.get("metrica_demo")),
        "product": escape(product),
        "status": status,
        "delta": f"{delta:+.1f}%".replace(".", ",") if delta is not None else "—",
        "conclusion": escape(card["conclusion"]),
        "action": f"<aside><h2>Следующий шаг</h2><p>{escape(action)}</p></aside>" if action else "",
        "base": period(signal["baseline"]),
        "after": period(signal["followup"]),
        "rows": metric_row(product) + metric_row(comparison),
        "omissions": f"<ul class='muted'>{omitted}</ul>" if omitted else "",
        "details": "".join(sections),
    }
    return Template(TEMPLATE.read_text(encoding="utf-8-sig")).substitute(values)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("workbook", type=Path)
    parser.add_argument("--drop-threshold", type=float, default=20)
    parser.add_argument("--interviews", type=Path)
    parser.add_argument("--competitors", type=Path)
    parser.add_argument("--fix-date", type=date.fromisoformat)
    parser.add_argument("--recovery-target", type=float)
    parser.add_argument("--followup-workbook", type=Path)
    parser.add_argument("--metrica-counter-id", type=positive_id)
    parser.add_argument("--metrica-goal-id", type=positive_id, action="append")
    parser.add_argument("--metrica-start", type=date.fromisoformat)
    parser.add_argument("--metrica-end", type=date.fromisoformat)
    parser.add_argument("--agent-model", help="Локальная модель Ollama")
    parser.add_argument("--output", type=Path, default=Path(__file__).resolve().parent / "Рабочие файлы" / "local-decision-card.html")
    args = parser.parse_args()
    if not 0 < args.drop_threshold <= 100:
        parser.error("Choose a drop threshold in (0, 100].")
    if (args.fix_date is None) != (args.recovery_target is None):
        parser.error("--fix-date and --recovery-target must be supplied together.")
    if args.followup_workbook and args.fix_date is None:
        parser.error("--followup-workbook requires a fix date and a recovery target.")
    if args.recovery_target is not None and (not isfinite(args.recovery_target) or args.recovery_target <= 0):
        parser.error("Recovery target must be finite and positive.")
    card = build_card(args.workbook, args.drop_threshold)
    if args.fix_date:
        if "followup" not in card:
            parser.error("Follow-up requires a detected signal.")
        signal = card["signal"]
        if args.fix_date < date.fromisoformat(signal["followup"]["weeks"][0]):
            parser.error("Fix date must fall on or after the start of the incident window.")
        orders = read_orders(args.followup_workbook or args.workbook)
        card["followup"]["result"] = evaluate_followup(
            orders, args.fix_date, signal["product"], signal["comparison"], args.recovery_target
        )
    card["context"] = search_context(args.interviews, args.competitors)
    metrica_args = (args.metrica_counter_id, args.metrica_goal_id, args.metrica_start, args.metrica_end)
    if any(metrica_args):
        if not all(metrica_args) or args.metrica_start > args.metrica_end:
            parser.error("Укажите ID тестового счётчика, ID цели и корректный период Метрики.")
        goal_ids = list(dict.fromkeys(args.metrica_goal_id))
        if len(goal_ids) > 20:
            parser.error("API поддерживает не более 20 целей за запрос.")
        token = os.environ.get("YANDEX_METRIKA_TOKEN", "").strip()
        if not token:
            parser.error("Задайте YANDEX_METRIKA_TOKEN в окружении процесса.")
        try:
            card["metrica_demo"] = read_metrica_demo(
                args.metrica_counter_id, goal_ids, args.metrica_start, args.metrica_end, token
            )
        except MetricaError as error:
            parser.exit(1, f"{error}\n")
    if args.agent_model:
        try:
            card["agent_review"] = run_agent(card, args.agent_model)
        except AgentError as error:
            parser.exit(1, f"{error}\n")
        if review := card["agent_review"]:
            print(json.dumps(
                {"model": review["model"], "usage": review["usage"], "elapsed_seconds": review["elapsed_seconds"]},
                ensure_ascii=False,
            ))
    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_text(render(card), encoding="utf-8")
    print(args.output.resolve())


if __name__ == "__main__":
    main()

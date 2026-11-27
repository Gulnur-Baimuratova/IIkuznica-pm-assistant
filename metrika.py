"""Read goals and aggregate goal counts from a Yandex Metrica test counter."""

import argparse
from datetime import date
import json
import os
from urllib.error import HTTPError, URLError
from urllib.parse import urlencode
from urllib.request import HTTPRedirectHandler, Request, build_opener

API = "https://api-metrika.yandex.net"


class MetricaError(Exception):
    pass


class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None


def error_detail(error, token):
    try:
        payload = json.loads(error.read(8192))
    except (OSError, ValueError):
        return ""
    if not isinstance(payload, dict):
        return ""
    message = payload.get("message")
    errors = payload.get("errors")
    if isinstance(errors, list):
        for item in errors:
            if isinstance(item, dict) and isinstance(item.get("message"), str) and item["message"].strip():
                message = item["message"]
                break
    if not isinstance(message, str):
        return ""
    return " ".join(message.replace(token, "[скрыто]").split())[:400]


def read_json(path, token, params=None):
    url = API + path
    if params:
        url += "?" + urlencode(params)
    request = Request(url, headers={"Authorization": f"OAuth {token}", "Accept": "application/json"})
    try:
        with build_opener(NoRedirect()).open(request, timeout=15) as response:
            payload = json.load(response)
    except HTTPError as error:
        hints = {
            401: "Проверьте OAuth-токен.",
            403: "Проверьте права просмотра счётчика.",
            429: "Повторите запрос позже.",
        }
        detail = error_detail(error, token) if error.code == 400 else hints.get(error.code, "")
        raise MetricaError(f"Метрика вернула HTTP {error.code}. {detail}".rstrip()) from None
    except (URLError, TimeoutError):
        raise MetricaError("Не удалось подключиться к API Метрики.") from None
    except (ValueError, UnicodeError):
        raise MetricaError("Ответ Метрики не удалось прочитать как JSON.") from None
    if not isinstance(payload, dict):
        raise MetricaError("Неожиданный формат ответа Метрики.")
    return payload


def list_goals(counter_id, token):
    payload = read_json(f"/management/v1/counter/{counter_id}/goals", token)
    goals = payload.get("goals")
    if not isinstance(goals, list):
        raise MetricaError("В ответе Метрики отсутствует список целей.")
    return [{key: goal.get(key) for key in ("id", "name", "type", "status")} for goal in goals]


def goal_counts(counter_id, token, goal_ids, start, end):
    start = start.isoformat() if isinstance(start, date) else start
    end = end.isoformat() if isinstance(end, date) else end
    metrics = [f"ym:s:goal{goal_id}reaches" for goal_id in goal_ids]
    payload = read_json("/stat/v1/data", token, {
        "ids": counter_id,
        "metrics": ",".join(metrics),
        "date1": start,
        "date2": end,
    })
    totals = payload.get("totals")
    if not isinstance(totals, list) or len(totals) != len(goal_ids):
        raise MetricaError("Ответ не содержит ожидаемых итогов по целям.")
    sampled = payload.get("sampled")
    return {
        "start": start,
        "end": end,
        "sampled": sampled,
        "goal_reaches": dict(zip(goal_ids, totals)),
        "note": "Итоги по всему счётчику. Нулевой счётчик цели сам по себе не подтверждает отсутствие действий.",
    }


def positive_id(value):
    result = int(value)
    if result <= 0:
        raise argparse.ArgumentTypeError("ID должен быть положительным.")
    return result


def report_date(value):
    return value if value == "today" else date.fromisoformat(value)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--counter-id", type=positive_id, required=True)
    parser.add_argument("--goal-id", type=positive_id, action="append")
    parser.add_argument("--start", type=report_date)
    parser.add_argument("--end", type=report_date)
    args = parser.parse_args()
    if args.goal_id:
        if not args.start or not args.end:
            parser.error("Для отчёта по целям укажите --start и --end.")
        if isinstance(args.start, date) != isinstance(args.end, date):
            parser.error("Используйте две даты или today в обоих параметрах.")
        if args.start > args.end:
            parser.error("Начало периода должно быть не позже конца.")
    if not args.goal_id and (args.start or args.end):
        parser.error("Даты используются вместе с --goal-id.")
    goal_ids = list(dict.fromkeys(args.goal_id or []))
    if len(goal_ids) > 20:
        parser.error("API поддерживает не более 20 целей за запрос.")
    token = os.environ.get("YANDEX_METRIKA_TOKEN", "").strip()
    if not token:
        parser.error("Задайте YANDEX_METRIKA_TOKEN в окружении процесса.")
    try:
        if goal_ids:
            result = goal_counts(args.counter_id, token, goal_ids, args.start, args.end)
        else:
            result = {"goals": list_goals(args.counter_id, token)}
    except MetricaError as error:
        parser.exit(1, f"{error}\n")
    print(json.dumps(result, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()

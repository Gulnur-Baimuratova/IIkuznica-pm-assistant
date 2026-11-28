"""WSGI workspace and agent review of the approved public aggregates."""

import argparse
from collections import deque
from datetime import timedelta
from functools import partial
from html import escape
import json
from math import isfinite
import os
from pathlib import Path
from threading import Lock
from time import monotonic
from urllib.parse import parse_qs
from wsgiref.simple_server import make_server

from agent_review import AgentError, run_agent
from decision_card import CART_METRIC, COMPARISON, PERIODS, PRODUCT, assemble_card
from groq_agent import MODEL as GROQ_MODEL, choose_on_groq
from ollama_cloud_agent import MODEL as OLLAMA_MODEL, choose_on_cloud
from render_card import render

RUN_LIMIT = 12
RUN_WINDOW = 3600
recent_runs = deque()
model_lock = Lock()
WORKSPACE_FILES = {
    "/": ("workspace.html", "text/html; charset=utf-8"),
    "/workspace": ("workspace.html", "text/html; charset=utf-8"),
    "/workspace.css": ("workspace.css", "text/css; charset=utf-8"),
    "/workspace.js": ("workspace.js", "text/javascript; charset=utf-8"),
}
WORKSPACE_CSP = "default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'"


def public_card(threshold):
    baseline_start, baseline_end = PERIODS[0]
    followup_start, followup_end = PERIODS[1]
    baseline_count = (baseline_end - baseline_start).days // 7 + 1
    followup_count = (followup_end - followup_start).days // 7
    baseline_mean = 2156 / baseline_count
    followup_mean = 658 / followup_count
    change = (followup_mean / baseline_mean - 1) * 100
    signal = {
        "baseline": {
            "start": baseline_start.isoformat(),
            "end": baseline_end.isoformat(),
            "weeks": [(baseline_start + timedelta(weeks=i)).isoformat() for i in range(baseline_count)],
            "excluded_weeks": [],
            "means": {PRODUCT: baseline_mean, COMPARISON: None},
        },
        "followup": {
            "start": followup_start.isoformat(),
            "end": followup_end.isoformat(),
            "weeks": [(followup_start + timedelta(weeks=i)).isoformat() for i in range(followup_count)],
            "excluded_weeks": [{"week": followup_end.isoformat(), "reason": "partial"}],
            "means": {PRODUCT: followup_mean, COMPARISON: None},
        },
        "change_percent": {PRODUCT: change, COMPARISON: 3.0},
        "metric": "self_service_orders_index",
        "product": PRODUCT,
        "comparison": COMPARISON,
        "drop_threshold_percent": threshold,
        "signal_detected": change <= -threshold,
        "source": "Исторические агрегаты Softline по продажам",
    }
    releases = {
        "R-08": {"release_date": "2026-09-29", "description": "Изменён учёт визитов."},
        "R-09": {"release_date": "2026-10-01", "description": "Выпущен конфигуратор Kaspersky."},
        "R-10": {"release_date": "2026-10-08", "description": "Разовая рассылка."},
    }
    tasks = {"T-08": {"task_id": "T-08", "description_short": "Проверка события корзины.", "status": "Открыта"}}
    metrics = {CART_METRIC: {"comment": "Событие корзины регистрируется ненадёжно."}}
    return assemble_card(signal, releases, tasks, metrics)


def demo_page(card, notice=""):
    toolbar = """
    <section aria-labelledby="demo-title">
      <h2 id="demo-title">Запуск агентного анализа</h2>
      <p>Сигнал пересчитывается по опубликованным агрегатам Softline за полные недели.</p>
      <p><a href="/">Вернуться в кабинет</a></p>
      <form method="post" action="/run">
        <button type="submit">Запустить анализ</button>
        <button type="submit" formaction="/run/no-signal">Проверить порог 40%</button>
      </form>
    """
    if notice:
        toolbar += f'<p role="status">{escape(notice)}</p>'
    return render(card, model_label="Облачная модель").replace(
        "Источник · историческая выгрузка Softline",
        "Источник · исторические агрегаты Softline",
    ).replace("<main>", f"<main>{toolbar}</section>", 1)


def live_review(card, model, choose):
    with model_lock:
        now = monotonic()
        while recent_runs and now - recent_runs[0] >= RUN_WINDOW:
            recent_runs.popleft()
        if len(recent_runs) >= RUN_LIMIT:
            return "429 Too Many Requests", "Лимит демонстрационных запусков исчерпан. Повторите позже."
        recent_runs.append(now)

    try:
        card["agent_review"] = run_agent(card, model, choose)
    except AgentError as error:
        return "502 Bad Gateway", f"{error} Ниже показан расчёт по правилам."
    return "200 OK", "Расчёт и агентный разбор завершены."


def analyze_card(card):
    if not card["signal"]["signal_detected"]:
        return "200 OK", "Порог сигнала не достигнут. Вызов модели пропущен."
    ollama_key = os.environ.get("OLLAMA_API_KEY", "").strip()
    groq_key = os.environ.get("GROQ_API_KEY", "").strip()
    if ollama_key:
        return live_review(card, OLLAMA_MODEL, partial(choose_on_cloud, ollama_key))
    if groq_key:
        return live_review(card, GROQ_MODEL, partial(choose_on_groq, groq_key))
    return "503 Service Unavailable", "Облачная модель пока не настроена. Ниже показан расчёт по правилам."


def workspace_analysis(path, environ):
    if path.endswith("/run") and environ.get("HTTP_SEC_FETCH_SITE") == "cross-site":
        return "403 Forbidden", {"message": "Откройте кабинет и запустите анализ с его страницы."}
    try:
        values = parse_qs(environ.get("QUERY_STRING", ""), max_num_fields=8)
        threshold = float(values.get("threshold", ["20"])[0])
        if not isfinite(threshold) or not 0 < threshold <= 100:
            raise ValueError
    except ValueError:
        return "400 Bad Request", {"message": "Порог должен быть больше 0 и не превышать 100%."}

    card = public_card(threshold)
    if path.endswith("/run"):
        status, message = analyze_card(card)
    else:
        status, message = "200 OK", "Показан расчёт по опубликованным агрегатам Softline."
    return status, {"card": card, "message": message}


def application(environ, start_response):
    method = environ["REQUEST_METHOD"]
    path = environ["PATH_INFO"]
    status = "200 OK"
    content_type = "text/html; charset=utf-8"
    csp = "default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; frame-ancestors 'none'"
    if method == "GET" and path == "/healthz":
        body = "ok"
        content_type = "text/plain; charset=utf-8"
    elif method == "GET" and path == "/demo":
        body = demo_page(public_card(20), "Нажмите «Запустить анализ», чтобы получить живой результат модели.")
    elif method == "GET" and path in WORKSPACE_FILES:
        filename, content_type = WORKSPACE_FILES[path]
        body = Path(__file__).with_name(filename).read_text(encoding="utf-8")
        csp = WORKSPACE_CSP
    elif (method, path) in {("GET", "/api/workspace/preview"), ("POST", "/api/workspace/run")}:
        status, result = workspace_analysis(path, environ)
        body = json.dumps(result, ensure_ascii=False)
        content_type = "application/json; charset=utf-8"
    elif method == "POST" and path in {"/run", "/run/no-signal"}:
        if environ.get("HTTP_SEC_FETCH_SITE") == "cross-site":
            status, body = "403 Forbidden", "Откройте стенд и запустите анализ с его страницы."
        else:
            card = public_card(40 if path.endswith("/no-signal") else 20)
            status, notice = analyze_card(card)
            body = demo_page(card, notice)
    else:
        status, body = "404 Not Found", "Страница не найдена."

    encoded = body.encode("utf-8")
    start_response(status, [
        ("Content-Type", content_type),
        ("Content-Length", str(len(encoded))),
        ("Cache-Control", "no-store"),
        ("X-Content-Type-Options", "nosniff"),
        ("Content-Security-Policy", csp),
    ])
    return [encoded]


def check_cloud(key):
    if not key:
        raise AgentError("Задайте OLLAMA_API_KEY для проверки облачного API.")
    review = run_agent(public_card(20), OLLAMA_MODEL, partial(choose_on_cloud, key))
    return {
        "model": review["model"],
        "checks": [step["tool"] for step in review["trace"]],
        "recommendation": review["recommended_action"],
        "usage": review["usage"],
        "elapsed_seconds": review["elapsed_seconds"],
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--check-cloud", action="store_true", help="Проверить Ollama Cloud на публичных агрегатах.")
    args = parser.parse_args()
    if args.check_cloud:
        try:
            result = check_cloud(os.environ.get("OLLAMA_API_KEY", "").strip())
        except AgentError as error:
            parser.exit(1, f"{error}\n")
        print(json.dumps(result, ensure_ascii=False, indent=2))
        return

    port = int(os.environ.get("PORT", "8000"))
    with make_server("127.0.0.1", port, application) as server:
        print(f"http://127.0.0.1:{port}", flush=True)
        server.serve_forever()


if __name__ == "__main__":
    main()

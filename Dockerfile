FROM python:3.11-slim

WORKDIR /app
ENV PYTHONUNBUFFERED=1 PYTHONDONTWRITEBYTECODE=1

COPY requirements.txt ./
RUN pip install --no-cache-dir -r requirements.txt

COPY stand.py agent_review.py build_public_demo.py decision_card.py evidence_search.py followup.py groq_agent.py metrika.py ollama_cloud_agent.py orders_signal.py render_card.py decision_card.html ./
COPY workspace.html workspace.css workspace.js ./
USER 10001:10001
EXPOSE 8080
CMD ["sh", "-c", "exec gunicorn --bind 0.0.0.0:${PORT:-8080} --workers 1 --threads 4 --timeout 60 stand:application"]

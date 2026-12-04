FROM python:3.12-slim AS dependencies
WORKDIR /build
COPY apps/ai-service/requirements.txt .
RUN python -m venv /opt/sentraops \
    && /opt/sentraops/bin/python -m pip install --no-cache-dir pip==26.3 setuptools==84.2.1 \
    && /opt/sentraops/bin/python -m pip install --no-cache-dir -r requirements.txt \
    && /opt/sentraops/bin/python -m pip check

FROM python:3.12-slim
ENV PATH="/opt/sentraops/bin:${PATH}" PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1
COPY --from=dependencies /opt/sentraops /opt/sentraops
WORKDIR /app
COPY --chown=10001:10001 apps/ai-service/main.py apps/ai-service/openai_compat.py ./
USER 10001:10001
EXPOSE 8000
CMD ["uvicorn", "main:app", "--host", "0.0.0.0", "--port", "8000", "--limit-concurrency", "30"]

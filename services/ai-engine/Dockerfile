# Slim non-root build for EnergyIQ AI Engine (Python 3.12 + FastAPI)
FROM python:3.12-slim AS runtime
ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PIP_NO_CACHE_DIR=1

RUN groupadd --system energyiq && useradd --system --gid energyiq --home /app energyiq
WORKDIR /app

COPY pyproject.toml uv.lock ./
# Install strictly locked runtime dependencies (Phase 4-5 ML/OR-Tools extras stay excluded)
RUN python -m pip install --upgrade pip \
    && python -m pip install uv \
    && uv export --frozen --no-dev --no-hashes --format requirements-txt -o /tmp/requirements.txt \
    && python -m pip install --no-cache-dir -r /tmp/requirements.txt \
    && python -m pip uninstall -y uv \
    && rm -f /tmp/requirements.txt

COPY --chown=energyiq:energyiq app ./app
USER energyiq
EXPOSE 8000

HEALTHCHECK --interval=15s --timeout=3s --start-period=10s --retries=3 \
  CMD python -c "import urllib.request; urllib.request.urlopen('http://127.0.0.1:8000/health/live', timeout=2)" || exit 1

CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000"]

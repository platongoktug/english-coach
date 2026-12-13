# Optional self-hosted server mode (the main app needs no server: see README).
# ---- web app ----
FROM node:22-alpine AS web
WORKDIR /src/frontend
COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY frontend/ ./
COPY content /src/content
RUN npm run build

# ---- open datasets (CMUdict, CEFR-J) ----
FROM python:3.12-slim AS data
WORKDIR /src
COPY scripts/fetch_data.py scripts/
RUN DATA_DIR=/seed python scripts/fetch_data.py

# ---- server ----
FROM python:3.12-slim
ARG WITH_SPEECH=0
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1 DATA_DIR=/data \
    CMUDICT_PATH=/seed/cmudict.dict CEFRJ_PATH=/seed/cefrj-vocabulary-profile-1.5.csv \
    CONTENT_DIR=/content STATIC_DIR=/app/static
WORKDIR /app
COPY server/requirements.txt server/requirements-speech.txt ./
RUN pip install --no-cache-dir -r requirements.txt \
 && if [ "$WITH_SPEECH" = "1" ]; then \
      apt-get update && apt-get install -y --no-install-recommends ffmpeg && rm -rf /var/lib/apt/lists/* \
      && pip install --no-cache-dir -r requirements-speech.txt piper-tts; \
    fi
COPY server/app ./app
COPY content /content
COPY --from=web /src/frontend/dist ./static
COPY --from=data /seed /seed
RUN useradd --create-home coach && mkdir -p /data && chown coach /data
USER coach
VOLUME ["/data"]
EXPOSE 8000
HEALTHCHECK --interval=30s --timeout=5s CMD python -c "import urllib.request;urllib.request.urlopen('http://localhost:8000/api/health')"
CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000"]

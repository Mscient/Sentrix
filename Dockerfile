FROM node:24-bookworm-slim AS app
WORKDIR /app
RUN apt-get update && apt-get install -y --no-install-recommends openssl ca-certificates && rm -rf /var/lib/apt/lists/*
COPY package*.json ./
RUN npm ci --ignore-scripts --no-audit --no-fund
COPY prisma ./prisma
COPY api ./api
COPY shared ./shared
COPY web ./web
COPY tests ./tests
COPY tsconfig.json vite.config.ts ./
RUN npm run build
USER node
ENV NODE_ENV=production BIND=0.0.0.0
CMD ["node","--import","tsx","api/index.ts"]

FROM python:3.12-slim AS ml
WORKDIR /app
RUN apt-get update && apt-get install -y --no-install-recommends libstdc++6 libgomp1 && rm -rf /var/lib/apt/lists/* && useradd --create-home --uid 10001 sentrix
COPY requirements.txt ./
RUN pip install --no-cache-dir -r requirements.txt
COPY ml ./ml
RUN mkdir /models && chown sentrix:sentrix /models
ENV OPENBLAS_NUM_THREADS=2 OMP_NUM_THREADS=2 PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1 SENTRIX_HOME=/models
USER sentrix
CMD ["python","-m","uvicorn","ml.service:app","--host","0.0.0.0","--port","8010"]

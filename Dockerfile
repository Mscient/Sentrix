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

# Compose uses the app target and its local port. Vercel builds this final stage.
FROM app AS hosted
ENV SENTRIX_HOSTED=1 PORT=80
EXPOSE 80

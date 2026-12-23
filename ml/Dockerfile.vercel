FROM python:3.12-slim AS ml
WORKDIR /app
RUN apt-get update && apt-get install -y --no-install-recommends libstdc++6 libgomp1 && rm -rf /var/lib/apt/lists/* && useradd --create-home --uid 10001 sentrix
COPY requirements.txt ./
RUN pip install --no-cache-dir -r requirements.txt
COPY *.py ./ml/
RUN mkdir /models && chown sentrix:sentrix /models
ENV OPENBLAS_NUM_THREADS=2 OMP_NUM_THREADS=2 PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1 SENTRIX_HOME=/models
USER sentrix
CMD ["python","-m","uvicorn","ml.service:app","--host","0.0.0.0","--port","8010"]

# Build the deterministic baselines once per image. No live credentials or
# service bindings are available during this step.
FROM ml AS hosted
RUN python -m ml.learning
ENV SENTRIX_HOSTED=1 PORT=80
EXPOSE 80
CMD ["sh","-c","exec python -m uvicorn ml.service:app --host 0.0.0.0 --port ${PORT:-80}"]

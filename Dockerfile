FROM python:3.12-slim
ENV PYTHONUNBUFFERED=1 PYTHONDONTWRITEBYTECODE=1 OPENBLAS_NUM_THREADS=2 OMP_NUM_THREADS=2
WORKDIR /app
RUN apt-get update && apt-get install -y --no-install-recommends libgomp1 libstdc++6 \
    && rm -rf /var/lib/apt/lists/* && useradd --create-home --uid 10001 sentrix
COPY requirements.txt ./
RUN pip install --no-cache-dir -r requirements.txt
COPY public/ public/
COPY sentrix/ sentrix/
RUN mkdir -p /data && chown sentrix:sentrix /data
ENV SENTRIX_HOME=/data SENTRIX_BIND=0.0.0.0
USER sentrix
EXPOSE 8000
CMD ["python","-m","sentrix"]

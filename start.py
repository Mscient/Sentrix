"""Portable launcher. Python standard library + Docker Compose v2."""

from pathlib import Path
import os
import secrets
import subprocess
import sys
import time
from urllib.request import urlopen

os.chdir(Path(__file__).resolve().parent)
config = Path(".env.sentrix")
if not config.exists():
    with open(os.open(config, os.O_EXCL | os.O_CREAT | os.O_WRONLY, 0o600), "w") as f:
        for k in ["SENTRIX_PRESENTER_KEY", "POSTGRES_PASSWORD", "SENTRIX_DB_PASSWORD"]:
            f.write(k + "=" + secrets.token_hex(24) + "\n")
if "--prepare-only" in sys.argv:
    print("Local secrets prepared in .env.sentrix")
    sys.exit()
command = ["docker", "compose", "--env-file", str(config)]
try:
    subprocess.run(command + ["up", "-d", "--build"], check=True)
except FileNotFoundError:
    sys.exit("Docker not found. Install and start Docker Desktop or use the native Python setup.")
except subprocess.CalledProcessError:
    sys.exit("Docker Compose did not start. Check the Docker output above.")
print("Waiting for the database and first model training run…", flush=True)
for _ in range(300):
    try:
        with urlopen("http://127.0.0.1:8000/api/health", timeout=3) as r:
            if r.status == 200:
                print("Open http://127.0.0.1:8000")
                print("Use SENTRIX_PRESENTER_KEY from .env.sentrix to sign in. Keep this file private.")
                break
    except OSError:
        pass
    time.sleep(2)
else:
    sys.exit("Read the startup logs with docker compose --env-file .env.sentrix logs app")

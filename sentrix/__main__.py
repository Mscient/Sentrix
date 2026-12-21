"""One entry point for model training, local schema setup and FastAPI."""

import os
from pathlib import Path
import secrets
import sys

os.environ.setdefault("OMP_NUM_THREADS", "2")
os.environ.setdefault("OPENBLAS_NUM_THREADS", "2")

from .learning import HOME, train


def main():
    if not os.environ.get("SENTRIX_DATABASE_URL"):
        sys.exit("Set SENTRIX_DATABASE_URL to a dedicated PostgreSQL database or use python start.py.")
    HOME.mkdir(parents=True, exist_ok=True)
    if not os.getenv("SENTRIX_PRESENTER_KEY"):
        path = HOME / "presenter.key"
        if not path.exists():
            with open(os.open(path, os.O_CREAT | os.O_EXCL | os.O_WRONLY, 0o600), "w") as f:
                f.write(secrets.token_urlsafe(24))
        os.environ["SENTRIX_PRESENTER_KEY"] = path.read_text().strip()
        print("Local presenter key saved in", path, flush=True)
    paths = ["results.json", "v1.joblib", "v2.joblib"] + [f"bank-{b}.npz" for b in "ABC"]
    if not all((HOME / n).is_file() for n in paths):
        print("Fitting local models on seeded synthetic profiles…", flush=True)
        train()
    import uvicorn

    uvicorn.run(
        "sentrix.api:app",
        host=os.getenv("SENTRIX_BIND", "127.0.0.1"),
        port=int(os.getenv("SENTRIX_PORT", "8000")),
        workers=1,
        proxy_headers=False,
    )


if __name__ == "__main__":
    main()

"""uv run python -m taw3iya_data   (reads MONGODB_URI and ANALYTICS_TZ from the environment or ../.env)"""

import json
import os
import sys
from pathlib import Path

from .extract import extract
from .pipeline import QualityError, run

ROOT = Path(__file__).resolve().parents[1]


def setting(name: str, default: str | None = None) -> str | None:
    if os.environ.get(name):
        return os.environ[name]
    env = ROOT.parent / ".env"
    for line in env.read_text(encoding="utf-8").splitlines() if env.exists() else []:
        key, sep, value = line.partition("=")
        if sep and key.strip() == name and value.strip():
            return value.strip().strip("\"'")
    return default


uri = setting("MONGODB_URI")
if not uri:
    sys.exit("MONGODB_URI is not set. Run `npm run setup` in the project folder first.")
try:
    print(json.dumps(run(extract(uri), ROOT / "data", setting("ANALYTICS_TZ", "UTC")), indent=2))
except QualityError as error:
    sys.exit(f"Stopped: {error}")

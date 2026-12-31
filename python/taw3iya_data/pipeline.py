from __future__ import annotations

import json
import shutil
from pathlib import Path

import pandas as pd

from . import metrics
from .quality import clean_events, reconcile

MAX_REJECTED = 0.05


class QualityError(RuntimeError):
    pass


def run(data: dict[str, pd.DataFrame], out: Path, tz: str = "UTC", now: pd.Timestamp | None = None) -> dict:
    """Builds every file in a temporary folder and publishes only if the checks pass, so a bad run keeps the previous results."""
    now = now or pd.Timestamp.now(tz="UTC")
    started = pd.Timestamp.now(tz="UTC")
    clean, rejected = clean_events(data["events"], now)
    share = len(rejected) / max(1, len(data["events"]))
    clean = metrics.add_day(clean, tz)
    by_day = metrics.daily(clean)
    mismatch = reconcile(by_day, data["stored_daily"], now.tz_convert(tz).strftime("%Y-%m-%d"))
    by_post = metrics.totals(clean, "post_id")
    tables = {
        "daily": by_day,
        "categories": metrics.totals(clean, "category_id").merge(data["categories"], on="category_id", how="left"),
        "retention": metrics.retention(clean, data["members"], tz, now),
        "post_features": metrics.post_features(data["posts"], by_post, tz),
        # People become numbers that mean nothing outside this file.
        "events": clean.assign(actor=pd.factorize(clean["actor"])[0]),
    }
    report = {
        "started_at": started.isoformat(), "time_zone": tz, "read": len(data["events"]), "kept": len(clean), "rejected": len(rejected),
        "rejected_by_reason": {str(k): int(v) for k, v in rejected.get("reason", pd.Series(dtype=str)).value_counts().items()},
        "days_differing_from_dashboard": mismatch["day"].tolist(), "rows": {k: len(v) for k, v in tables.items()},
    }
    out.mkdir(parents=True, exist_ok=True)
    report["status"] = "failed" if share > MAX_REJECTED else "ok"
    report["finished_at"] = pd.Timestamp.now(tz="UTC").isoformat()
    (out / "last_run.json").write_text(json.dumps(report, indent=2), encoding="utf-8")
    if report["status"] == "failed":
        raise QualityError(f"{share:.1%} of events were rejected (limit {MAX_REJECTED:.0%}); previous results kept. See last_run.json.")
    tmp = out / ".building"
    shutil.rmtree(tmp, ignore_errors=True)
    tmp.mkdir()
    for name, table in tables.items():
        table.to_parquet(tmp / f"{name}.parquet", index=False)
        if name != "events":
            table.to_csv(tmp / f"{name}.csv", index=False, encoding="utf-8-sig")
    rejected.drop(columns=["actor"]).to_csv(tmp / "rejected.csv", index=False, encoding="utf-8-sig")
    latest = out / "latest"
    old = out / ".previous"
    shutil.rmtree(old, ignore_errors=True)
    if latest.exists():
        latest.rename(old)
    tmp.rename(latest)
    shutil.rmtree(old, ignore_errors=True)
    return report

import json

import pandas as pd
import pytest

from taw3iya_data import metrics
from taw3iya_data.extract import EVENT_COLUMNS, POST_COLUMNS
from taw3iya_data.pipeline import QualityError, run
from taw3iya_data.quality import clean_events, reconcile

NOW = pd.Timestamp("2026-03-18T12:00:00Z")  # a Wednesday


def events(*rows):
    base = [(f"e{i}", kind, actor, not actor.startswith("v:"), post, "c1", None, at) for i, (kind, actor, post, at) in enumerate(rows)]
    return pd.DataFrame(base, columns=EVENT_COLUMNS)


def clean(*rows, tz="UTC"):
    good, bad = clean_events(events(*rows), NOW)
    assert bad.empty
    return metrics.add_day(good, tz)


def test_bad_rows_are_set_aside_with_a_reason():
    raw = events(
        ("post_view", "u1", "p1", "2026-03-17T10:00Z"), ("post_view", "u1", None, "2026-03-17T10:00Z"), ("hacked", "u1", "p1", "2026-03-17T10:00Z"),
        ("login", "u1", None, "2027-01-01T00:00Z"), ("login", "u1", None, "not a date"),
    )
    raw = pd.concat([raw, raw.iloc[[0]]], ignore_index=True)
    good, bad = clean_events(raw, NOW)
    assert len(good) == 1
    assert sorted(bad["reason"]) == ["bad_date", "duplicate_id", "future_date", "missing_post", "unknown_type"]


def test_an_action_counts_once_per_person_post_and_day():
    df = clean(
        ("reaction_added", "u1", "p1", "2026-03-17T10:00Z"), ("reaction_added", "u1", "p1", "2026-03-17T11:00Z"),
        ("reaction_added", "u1", "p1", "2026-03-18T10:00Z"), ("reaction_added", "u2", "p1", "2026-03-17T10:00Z"), ("comment_added", "u1", "p1", "2026-03-17T10:00Z"),
    )
    row = metrics.totals(df, "post_id").iloc[0]
    assert (row["reactions"], row["comments"], row["engagements"]) == (3, 1, 4)
    assert pd.isna(row["engagement_rate"])  # too few views to mean anything


def test_rate_appears_from_thirty_views():
    df = clean(*[("post_view", f"v:{i}", "p1", "2026-03-17T10:00Z") for i in range(30)], ("post_saved", "u1", "p1", "2026-03-17T10:00Z"))
    assert metrics.totals(df, "post_id").iloc[0]["engagement_rate"] == pytest.approx(0.0333)


def test_days_follow_the_configured_time_zone_and_visitors_are_not_active_users():
    df = clean(("post_view", "u1", "p1", "2026-03-16T23:30Z"), ("post_view", "v:x", "p1", "2026-03-16T23:30Z"), ("login", "u2", None, "2026-03-16T23:30Z"), tz="Africa/Tunis")
    day = metrics.daily(df).iloc[0]
    assert (day["day"], day["views"], day["dau"]) == ("2026-03-17", 2, 1)


def test_retention_by_week():
    members = pd.DataFrame({"actor": ["u1", "u2"], "verified_at": ["2026-03-03T10:00Z", "2026-03-04T10:00Z"]})
    df = clean(("post_view", "u1", "p1", "2026-03-03T11:00Z"), ("post_view", "u2", "p1", "2026-03-05T11:00Z"), ("post_view", "u1", "p1", "2026-03-17T11:00Z"))
    table = metrics.retention(df, members, "UTC", NOW)
    assert table["cohort_week"].unique().tolist() == ["2026-03-02"]
    assert table["share"].tolist() == [1.0, 0.0, 0.5]


def test_reconcile_reports_only_finished_days_that_differ():
    mine = pd.DataFrame({"day": ["2026-03-14", "2026-03-15", "2026-03-16", "2026-03-18"], "views": [1, 5, 6, 7], "reactions": 0, "comments": 0, "shares": 0, "saves": 0})
    stored = mine.assign(views=[9, 5, 4, 0])
    assert reconcile(mine, stored, "2026-03-18")["day"].tolist() == ["2026-03-16"]


def data(ev):
    posts = pd.DataFrame([("p1", "=Titre", "Texte", "fr", "c1", None, "published", 1, 0, pd.Timestamp("2026-03-17T09:00Z"))], columns=POST_COLUMNS)
    return {
        "events": ev, "posts": posts, "categories": pd.DataFrame([("c1", "Santé", "الصحة")], columns=["category_id", "name_fr", "name_ar"]),
        "members": pd.DataFrame(columns=["actor", "verified_at"]), "stored_daily": pd.DataFrame(columns=["day", *metrics.FIELDS]),
    }


def test_run_publishes_files_without_identities_and_keeps_them_when_a_later_run_fails(tmp_path):
    good = events(("post_view", "user-id-123", "p1", "2026-03-17T10:00Z"))
    assert run(data(good), tmp_path, now=NOW)["status"] == "ok"
    assert run(data(good), tmp_path, now=NOW)["kept"] == 1  # safe to repeat
    for file in (tmp_path / "latest").iterdir():
        assert b"user-id-123" not in file.read_bytes(), file.name
    assert pd.read_csv(tmp_path / "latest" / "categories.csv").iloc[0]["name_ar"] == "الصحة"
    with pytest.raises(QualityError):
        run(data(events(("nonsense", "u1", None, "2026-03-17T10:00Z"))), tmp_path, now=NOW)
    assert json.loads((tmp_path / "last_run.json").read_text())["status"] == "failed"
    assert pd.read_parquet(tmp_path / "latest" / "events.parquet").shape[0] == 1


def test_an_empty_platform_is_not_an_error(tmp_path):
    empty = data(events())
    empty["posts"] = empty["posts"].iloc[0:0]
    assert run(empty, tmp_path, now=NOW)["kept"] == 0

"""Validation and cleaning. Bad rows are set aside with a reason, never silently dropped or repaired."""

from __future__ import annotations

import pandas as pd

KNOWN_TYPES = {
    "post_view", "share_clicked", "category_opened", "campaign_opened", "reaction_added", "reaction_removed", "comment_added",
    "post_saved", "post_unsaved", "search_performed", "user_registered", "user_activated", "login",
}
NEED_POST = {"post_view", "share_clicked", "reaction_added", "reaction_removed", "comment_added", "post_saved", "post_unsaved"}


def clean_events(raw: pd.DataFrame, now: pd.Timestamp) -> tuple[pd.DataFrame, pd.DataFrame]:
    """Returns (clean, rejected). The first matching reason is recorded for each rejected row."""
    df = raw.copy()
    df["occurred_at"] = pd.to_datetime(df["occurred_at"], utc=True, errors="coerce")
    reasons = pd.Series(pd.NA, index=df.index, dtype="string")

    def reject(mask: pd.Series, reason: str) -> None:
        reasons[mask.fillna(False).astype(bool) & reasons.isna()] = reason

    reject(df["event_id"].isna() | df["type"].isna() | df["actor"].isna(), "missing_field")
    reject(df["occurred_at"].isna(), "bad_date")
    reject(~df["type"].isin(KNOWN_TYPES), "unknown_type")
    reject(df["occurred_at"] > now + pd.Timedelta(minutes=5), "future_date")
    reject(df["type"].isin(NEED_POST) & df["post_id"].isna(), "missing_post")
    reject(df["event_id"].duplicated(keep="first"), "duplicate_id")
    rejected = df[reasons.notna()].assign(reason=reasons[reasons.notna()])
    return df[reasons.isna()].sort_values("occurred_at", ignore_index=True), rejected.reset_index(drop=True)


def reconcile(ours: pd.DataFrame, stored: pd.DataFrame, today: str) -> pd.DataFrame:
    """Compares finished days with the figures shown in the dashboard. An empty result means both agree."""
    fields = ["views", "reactions", "comments", "shares", "saves"]
    # The oldest day may be partly removed by the 90-day retention; today is still changing.
    first = ours["day"].min() if len(ours) else None
    a, b = (d[(d["day"] < today) & (d["day"] > first)][["day", *fields]] if first else d.iloc[0:0][["day", *fields]] for d in (ours, stored))
    both = a.merge(b, on="day", how="outer", suffixes=("", "_dashboard")).fillna(0)
    differs = pd.concat([both[f] != both[f"{f}_dashboard"] for f in fields], axis=1).any(axis=1)
    return both[differs].reset_index(drop=True)

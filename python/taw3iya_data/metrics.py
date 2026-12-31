"""The same definitions as the dashboard (backend/src/modules/analytics/rollup.ts)."""

from __future__ import annotations

import pandas as pd

ENGAGEMENTS = {"reaction_added": "reactions", "comment_added": "comments", "share_clicked": "shares", "post_saved": "saves"}
ACTIVE = {"post_view", "search_performed", *ENGAGEMENTS}
FIELDS = ["views", *ENGAGEMENTS.values()]
MIN_VIEWS = 30


def add_day(events: pd.DataFrame, tz: str) -> pd.DataFrame:
    return events.assign(day=events["occurred_at"].dt.tz_convert(tz).dt.strftime("%Y-%m-%d"))


def _countable(events: pd.DataFrame) -> pd.DataFrame:
    """Views were de-duplicated when recorded. Other actions count once per person, post and day."""
    views = events[events["type"] == "post_view"].assign(metric="views")
    acts = events[events["type"].isin(ENGAGEMENTS)].drop_duplicates(["type", "actor", "post_id", "day"])
    return pd.concat([views, acts.assign(metric=acts["type"].map(ENGAGEMENTS))])


def totals(events: pd.DataFrame, by: str) -> pd.DataFrame:
    rows = _countable(events).dropna(subset=[by])
    out = rows.pivot_table(index=by, columns="metric", values="event_id", aggfunc="count", fill_value=0).reindex(columns=FIELDS, fill_value=0)
    out.columns.name = None
    out = out.astype("int64").reset_index()
    out["engagements"] = out[list(ENGAGEMENTS.values())].sum(axis=1)
    out["engagement_rate"] = (out["engagements"] / out["views"].where(out["views"] >= MIN_VIEWS)).astype("Float64").round(4)
    return out


def daily(events: pd.DataFrame) -> pd.DataFrame:
    active = events[events["type"].isin(ACTIVE) & events["signed_in"].astype(bool)].groupby("day")["actor"].nunique().rename("dau")
    return totals(events, "day").merge(active, on="day", how="outer").fillna({"dau": 0, **dict.fromkeys([*FIELDS, "engagements"], 0)}).astype({"dau": "int64", **dict.fromkeys([*FIELDS, "engagements"], "int64")})


def retention(events: pd.DataFrame, members: pd.DataFrame, tz: str, now: pd.Timestamp) -> pd.DataFrame:
    """One row per verification week and week number: members in the cohort, and how many were active."""
    columns = ["cohort_week", "week", "members", "active", "share"]

    def week_of(s: pd.Series) -> pd.Series:
        local = s.dt.tz_convert(tz).dt.tz_localize(None).dt.normalize()
        return local - pd.to_timedelta(local.dt.weekday, unit="D")

    if members.empty:
        return pd.DataFrame(columns=columns)
    people = members.assign(cohort_week=week_of(pd.to_datetime(members["verified_at"], utc=True)))[["actor", "cohort_week"]]
    this_week = week_of(pd.Series([now]))[0]
    acts = events[events["type"].isin(ACTIVE) & events["signed_in"].astype(bool)]
    acts = acts.assign(active_week=week_of(acts["occurred_at"]))[["actor", "active_week"]].drop_duplicates().merge(people, on="actor")
    rows = []
    for cohort, group in people.groupby("cohort_week"):
        for n in range((this_week - cohort).days // 7 + 1):
            active = int(((acts["cohort_week"] == cohort) & (acts["active_week"] == cohort + pd.Timedelta(weeks=n))).sum())
            rows.append((cohort.strftime("%Y-%m-%d"), n, len(group), active, round(active / len(group), 4)))
    return pd.DataFrame(rows, columns=columns)


def post_features(posts: pd.DataFrame, by_post: pd.DataFrame, tz: str) -> pd.DataFrame:
    """One row per published post, ready for exploration or future model training. Contains no prediction."""
    df = posts[posts["status"].isin(["published", "archived"])].copy()
    when = pd.to_datetime(df["published_at"], utc=True).dt.tz_convert(tz)
    df = df.assign(title_length=df["title"].str.len(), text_length=df["description"].str.len(), hour=when.dt.hour, weekday=when.dt.weekday)
    df = df.merge(by_post, on="post_id", how="left")
    return df.fillna(dict.fromkeys([*FIELDS, "engagements"], 0)).astype(dict.fromkeys([*FIELDS, "engagements"], "int64"))

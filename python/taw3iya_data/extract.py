"""Reads only the fields the pipeline needs. Never reads names, e-mails, passwords or comment text."""

from __future__ import annotations

import pandas as pd
from pymongo import MongoClient

EVENT_COLUMNS = ["event_id", "type", "actor", "signed_in", "post_id", "category_id", "campaign_id", "occurred_at"]
POST_COLUMNS = ["post_id", "title", "description", "lang", "category_id", "campaign_id", "status", "images", "sources", "published_at"]


def _id(value) -> str | None:
    return None if value is None else str(value)


def extract(uri: str) -> dict[str, pd.DataFrame]:
    with MongoClient(uri, tz_aware=True, serverSelectionTimeoutMS=15_000, appname="taw3iya-etl") as client:
        db = client.get_default_database()
        events = [
            (e["_id"], e.get("type"), e.get("actorKey"), e.get("isAuthenticated"), _id(e.get("postId")), _id(e.get("categoryId")), _id(e.get("campaignId")), e.get("occurredAt"))
            for e in db.analyticsevents.find({"type": {"$ne": "search_term"}}, {"meta": 0, "schemaVersion": 0})
        ]
        posts = [
            (str(p["_id"]), p.get("title"), p.get("description"), p.get("lang"), _id(p.get("categoryId")), _id(p.get("campaignId")), p.get("status"), len(p.get("images") or []), len(p.get("sources") or []), p.get("publishedAt"))
            for p in db.posts.find({"deletedAt": None}, {"title": 1, "description": 1, "lang": 1, "categoryId": 1, "campaignId": 1, "status": 1, "images.mediaId": 1, "sources.url": 1, "publishedAt": 1})
        ]
        categories = [(str(c["_id"]), c["name"].get("fr"), c["name"].get("ar")) for c in db.categories.find({}, {"name": 1})]
        members = [(str(u["_id"]), u["activatedAt"]) for u in db.users.find({"role": "user", "deletedAt": None, "activatedAt": {"$ne": None}}, {"activatedAt": 1})]
        stored = [
            {"day": m["day"], **{k: m["metrics"].get(k, 0) for k in ("views", "reactions", "comments", "shares", "saves")}}
            for m in db.dailymetrics.find({"scope": "platform"}, {"day": 1, "metrics": 1})
        ]
    return {
        "events": pd.DataFrame(events, columns=EVENT_COLUMNS),
        "posts": pd.DataFrame(posts, columns=POST_COLUMNS),
        "categories": pd.DataFrame(categories, columns=["category_id", "name_fr", "name_ar"]),
        "members": pd.DataFrame(members, columns=["actor", "verified_at"]),
        "stored_daily": pd.DataFrame(stored, columns=["day", "views", "reactions", "comments", "shares", "saves"]),
    }

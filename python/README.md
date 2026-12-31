# Data pipeline

Reads events from MongoDB, sets aside invalid ones with a reason, calculates the same metrics as the dashboard, compares the two, and writes files for Power BI, Excel or later model training.

```powershell
uv sync
uv run python -m taw3iya_data
uv run pytest
```

It needs [uv](https://docs.astral.sh/uv/) and reads `MONGODB_URI` and `ANALYTICS_TZ` from `../.env`. Give it a **read-only** database user in production: it never writes to the database.

| File in `data/latest` | Content |
|---|---|
| `daily` | Views, interactions and active people per day |
| `categories` | The same totals per category |
| `retention` | Share of each weekly group still active N weeks later |
| `post_features` | One row per published post, for exploration or future training |
| `events` (Parquet only) | Cleaned events; people are replaced by numbers |
| `rejected.csv` | Rows that failed validation, and why |

`data/last_run.json` records each run. If more than 5% of events are invalid, the run stops and the previous files stay in place.

There is no trained model here. The gates to reach before training one are in [DATA_ARCHITECTURE.md](../docs/DATA_ARCHITECTURE.md), section 4.

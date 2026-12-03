# External Kaggle Dataset Directory (Placeholder)

Place your downloaded Kaggle marketing campaign CSV file in this directory once selected:

```text
data/external/kaggle/<your-dataset-file>.csv
```

## Configuration

Set the following reserved environment variables in `.env` (or `api-gateway/.env` and `ml-engine/.env`):

- `KAGGLE_DATASET_URL` — URL of the chosen Kaggle dataset (leave blank until selected)
- `KAGGLE_DATASET_FILE` — CSV filename inside `data/external/kaggle/` (e.g. `marketing_campaigns.csv`)
- `DATA_SOURCE` — Source identifier (`kaggle_import` when importing external CSVs; default `historical_demo`)
- `DATASET_VERSION` — Import/version tag (e.g. `v1-kaggle-2026-12`)
- `MODEL_VERSION` — ML model version tag used to isolate Redis prediction cache keys

## Column Mapping

Because the Kaggle dataset has not been finalized yet, copy `mapping.example.json` to `mapping.json` (or pass `--mapping <path>`) to map your CSV column names to the platform's internal fields without changing application code.

> **Important:** Do not commit large raw CSV downloads if they exceed repository limits; `.gitignore` can exclude `data/external/kaggle/*.csv` while keeping this README and `mapping.example.json` tracked.

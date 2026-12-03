"""
ML Dataset Validation & Suitability Inspector (Read-Only Preparation Layer).

Inspects external CSV datasets (e.g., future Kaggle marketing datasets) against the
ML Engine's expected feature and target schema without modifying or retraining the
active production models until schema compatibility is explicitly approved.
"""

from __future__ import annotations

import argparse
import json
from pathlib import Path
from typing import Any, Dict, List, Optional

import pandas as pd

EXPECTED_FEATURES = [
    "platform",
    "budget",
    "status",
    "campaign_duration",
    "target_audience",
    "campaign_objective",
    "geography",
    "seasonality",
]

CORE_FEATURES = ["platform", "budget"]
OPTIONAL_FEATURES = [
    "status",
    "campaign_duration",
    "target_audience",
    "campaign_objective",
    "geography",
    "seasonality",
]

TARGET_CANDIDATES = {
    "roi": ["roi_percentage", "roi", "roas"],
    "clicks": ["clicks"],
    "conversions": ["conversions"],
}


def _resolve_mapped_column(df_cols: List[str], candidates: List[str], explicit_map: Dict[str, Any], key: str) -> Optional[str]:
    if key in explicit_map:
        mapped = explicit_map[key]
        if mapped and mapped in df_cols:
            return mapped
        return None
    lower_lookup = {c.lower(): c for c in df_cols}
    for cand in candidates:
        if cand in df_cols:
            return cand
        if cand.lower() in lower_lookup:
            return lower_lookup[cand.lower()]
    return None


def validate_ml_dataset(
    df: pd.DataFrame,
    column_mapping: Optional[Dict[str, str]] = None,
) -> Dict[str, Any]:
    """
    Produces a standalone validation and suitability report for ROI/clicks/conversions ML training.
    Does not fabricate missing values or retrain any active model.
    """
    mapping = column_mapping or {}
    cols = list(df.columns)
    total_rows = int(len(df))
    total_cols = int(len(cols))

    feature_aliases = {
        "platform": ["platform", "channel", "ad_platform"],
        "budget": ["budget", "allocated_budget", "campaign_budget"],
        "status": ["status", "campaign_status", "state"],
        "campaign_duration": ["campaign_duration", "duration_days", "duration"],
        "target_audience": ["target_audience", "audience", "segment"],
        "campaign_objective": ["campaign_objective", "objective", "goal"],
        "geography": ["geography", "region", "country"],
        "seasonality": ["seasonality", "quarter", "season"],
    }

    resolved_features: Dict[str, Optional[str]] = {}
    available_features: List[str] = []
    missing_features: List[str] = []

    for feat in EXPECTED_FEATURES:
        col_name = _resolve_mapped_column(cols, feature_aliases[feat], mapping, feat)
        resolved_features[feat] = col_name
        if col_name is not None:
            available_features.append(feat)
        else:
            missing_features.append(feat)

    # Check target variables and mathematical derivability
    target_variables: Dict[str, Any] = {}
    for target_key, aliases in TARGET_CANDIDATES.items():
        col_name = _resolve_mapped_column(cols, aliases, mapping, target_key)
        target_variables[target_key] = {
            "present": col_name is not None,
            "source_column": col_name,
            "derivable": False,
        }

    spend_col = _resolve_mapped_column(cols, ["spend", "cost", "ad_spend"], mapping, "spend")
    revenue_col = _resolve_mapped_column(cols, ["revenue", "conversion_value", "sales"], mapping, "revenue")
    derivable_fields: List[str] = []

    if not target_variables["roi"]["present"] and revenue_col and spend_col:
        target_variables["roi"]["derivable"] = True
        target_variables["roi"]["derivation_formula"] = f"{revenue_col} / {spend_col}"
        derivable_fields.append(f"roi (derivable from {revenue_col} / {spend_col})")

    if resolved_features["budget"] is None and spend_col is not None:
        derivable_fields.append(f"budget (optional candidate proxy: {spend_col}, requires explicit approval)")

    data_types = {str(col): str(dtype) for col, dtype in df.dtypes.items()}

    missing_value_percentages: Dict[str, float] = {}
    for col in cols:
        if total_rows == 0:
            missing_value_percentages[str(col)] = 0.0
        else:
            null_count = int(df[col].isna().sum())
            missing_value_percentages[str(col)] = round((null_count / total_rows) * 100.0, 2)

    duplicate_count = int(df.duplicated().sum()) if total_rows > 0 else 0
    duplicate_pct = round((duplicate_count / total_rows) * 100.0, 2) if total_rows > 0 else 0.0

    # Assess suitability for ROI prediction
    blocking_issues: List[str] = []
    if total_rows < 50:
        blocking_issues.append(f"Dataset size ({total_rows} rows) is too small for reliable out-of-sample ML generalization (recommended >= 200 rows).")

    for core in CORE_FEATURES:
        if resolved_features.get(core) is None:
            blocking_issues.append(f"Core feature '{core}' is missing.")

    roi_available = target_variables["roi"]["present"] or target_variables["roi"]["derivable"]
    if not roi_available:
        blocking_issues.append("Target variable 'roi' (or 'revenue' + 'spend' to derive ROI) is missing.")

    if blocking_issues:
        suitability_status = "not_suitable"
    elif missing_features:
        suitability_status = "partially_suitable"
    else:
        suitability_status = "suitable"

    return {
        "available_features": available_features,
        "missing_features": missing_features,
        "resolved_feature_mapping": resolved_features,
        "target_variables": target_variables,
        "derivable_fields": derivable_fields,
        "data_types": data_types,
        "dataset_size": {"rows": total_rows, "columns": total_cols},
        "missing_value_percentages": missing_value_percentages,
        "duplicate_records": {"count": duplicate_count, "percentage": duplicate_pct},
        "suitability_for_roi_prediction": {
            "status": suitability_status,
            "can_train_roi": len(blocking_issues) == 0,
            "can_train_clicks": bool(target_variables["clicks"]["present"] and resolved_features.get("platform") and resolved_features.get("budget") and total_rows >= 50),
            "can_train_conversions": bool(target_variables["conversions"]["present"] and resolved_features.get("platform") and resolved_features.get("budget") and total_rows >= 50),
            "blocking_issues": blocking_issues,
            "note": "Active ML models remain unchanged on synthetic baseline until schema compatibility is reviewed and approved.",
        },
    }


def validate_csv_file(csv_path: str | Path, mapping_path: Optional[str | Path] = None) -> Dict[str, Any]:
    path = Path(csv_path)
    if not path.exists():
        raise FileNotFoundError(f"CSV file not found: {path}")

    mapping: Dict[str, str] = {}
    if mapping_path:
        m_path = Path(mapping_path)
        if not m_path.exists():
            raise FileNotFoundError(f"Mapping file not found: {m_path}")
        raw_map = json.loads(m_path.read_text(encoding="utf-8"))
        mapping = {k: v for k, v in raw_map.get("columns", raw_map).items() if isinstance(v, str)}

    df = pd.read_csv(path)
    report = validate_ml_dataset(df, column_mapping=mapping)
    report["source_file"] = str(path.name)
    return report


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="Validate an external CSV dataset for ML ROI suitability.")
    parser.add_argument("--file", required=True, help="Path to CSV file")
    parser.add_argument("--mapping", required=False, help="Optional JSON column mapping path")
    args = parser.parse_args()
    result = validate_csv_file(args.file, args.mapping)
    print(json.dumps(result, indent=2))

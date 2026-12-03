import pandas as pd
from dataset_validator import validate_csv_file, validate_ml_dataset


def test_ml_dataset_validator_reports_partial_suitability_on_temp_csv(tmp_path):
    """Uses a temporary test-only CSV to verify schema suitability inspection."""
    rows = []
    for i in range(60):
        rows.append({
            "platform": "google" if i % 2 == 0 else "meta",
            "budget": 1000 + i * 50,
            "spend": 900 + i * 40,
            "revenue": 1600 + i * 70 if i != 5 else None,
            "clicks": 300 + i * 5,
        })
    # Add 1 duplicate row
    rows.append(rows[0].copy())

    temp_csv = tmp_path / "temp_ml_validation_only.csv"
    pd.DataFrame(rows).to_csv(temp_csv, index=False)

    report = validate_csv_file(temp_csv)

    assert report["dataset_size"] == {"rows": 61, "columns": 5}
    assert "platform" in report["available_features"]
    assert "budget" in report["available_features"]
    assert "seasonality" in report["missing_features"]
    assert report["target_variables"]["roi"]["present"] is False
    assert report["target_variables"]["roi"]["derivable"] is True
    assert report["target_variables"]["clicks"]["present"] is True
    assert report["target_variables"]["conversions"]["present"] is False
    assert report["duplicate_records"]["count"] == 1
    assert report["missing_value_percentages"]["revenue"] > 0
    assert report["suitability_for_roi_prediction"]["status"] == "partially_suitable"
    assert report["suitability_for_roi_prediction"]["can_train_roi"] is True


def test_ml_dataset_validator_flags_unsuitable_dataset():
    df = pd.DataFrame([
        {"platform": "google", "impressions": 1000},
        {"platform": "meta", "impressions": 2000},
    ])
    report = validate_ml_dataset(df)

    assert report["suitability_for_roi_prediction"]["status"] == "not_suitable"
    assert report["suitability_for_roi_prediction"]["can_train_roi"] is False
    assert len(report["suitability_for_roi_prediction"]["blocking_issues"]) >= 2

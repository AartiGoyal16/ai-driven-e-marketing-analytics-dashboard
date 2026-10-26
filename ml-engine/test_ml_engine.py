import pytest
from fastapi.testclient import TestClient
import numpy as np
import pandas as pd
from main import (
    app,
    generate_marketing_dataset,
    evaluate_predictions,
    ml_registry,
    CampaignFeatures
)

client = TestClient(app)

def test_dataset_generation():
    """Verify rich marketing dataset generation structure and non-null values."""
    df = generate_marketing_dataset(samples=100, seed=123)
    assert len(df) == 100
    expected_cols = [
        "platform", "budget", "status", "campaign_duration",
        "target_audience", "campaign_objective", "geography", "seasonality",
        "impressions", "clicks", "spend", "conversions", "ctr", "cpc", "roi_percentage"
    ]
    for col in expected_cols:
        assert col in df.columns
        assert not df[col].isnull().any()
    assert (df["budget"] > 0).all()
    assert (df["roi_percentage"] > 0).all()

def test_evaluation_metrics_calculation():
    """Verify calculation of MAE, MSE, RMSE, and R2 score."""
    y_true = np.array([1.5, 2.0, 1.2, 1.8])
    y_pred = np.array([1.4, 2.1, 1.3, 1.7])
    res = evaluate_predictions(y_true, y_pred)
    assert "mae" in res
    assert "mse" in res
    assert "rmse" in res
    assert "r2_score" in res
    assert res["mae"] == 0.1
    assert res["rmse"] == pytest.approx(0.1, abs=0.01)
    assert res["r2_score"] > 0.8

def test_model_registry_integrity():
    """Verify all 3 candidate models are benchmarked and registered."""
    assert "Random Forest" in ml_registry["comparison_results"]
    assert "Ridge Regression" in ml_registry["comparison_results"]
    assert "Gradient Boosting" in ml_registry["comparison_results"]
    assert ml_registry["best_model_name"] in ml_registry["comparison_results"]
    assert ml_registry["dataset_samples"] >= 2000

def test_root_endpoint():
    """Verify API root metadata endpoint."""
    response = client.get("/")
    assert response.status_code == 200
    data = response.json()
    assert "ML Engine Online" in data["status"]
    assert "best_model" in data

def test_model_metrics_endpoint():
    """Verify /metrics returns out-of-sample metrics for ROI, clicks, conversions."""
    response = client.get("/metrics")
    assert response.status_code == 200
    data = response.json()
    assert "metrics" in data
    assert "roi" in data["metrics"]
    assert "clicks" in data["metrics"]
    assert "conversions" in data["metrics"]
    assert data["metrics"]["roi"]["r2_score"] > 0.70

def test_model_comparison_endpoint():
    """Verify /model-comparison returns evaluation for all 3 models."""
    response = client.get("/model-comparison")
    assert response.status_code == 200
    data = response.json()
    assert len(data["models"]) == 3
    for model_name in ["Random Forest", "Ridge Regression", "Gradient Boosting"]:
        assert model_name in data["models"]
        assert "rmse" in data["models"][model_name]
        assert "r2_score" in data["models"][model_name]

def test_prediction_endpoint_success():
    """Verify /predict returns valid inferences with confidence intervals."""
    payload = {
        "platform": "Google",
        "budget": 5000.0,
        "status": "active",
        "campaign_duration": 30,
        "target_audience": "ecommerce_shoppers",
        "campaign_objective": "conversions"
    }
    response = client.post("/predict", json=payload)
    assert response.status_code == 200
    data = response.json()
    assert data["status"] == "success"
    assert data["predicted_roi"] > 0.5
    assert data["predictedClicks"] > 50
    assert data["predictedConversions"] > 5
    assert 0.70 <= data["confidenceScore"] <= 1.0
    assert "confidenceInterval" in data
    assert data["confidenceInterval"]["lower"] < data["confidenceInterval"]["upper"]

def test_prediction_validation_failure():
    """Verify /predict rejects non-positive budget."""
    payload = {
        "platform": "Google",
        "budget": -500.0
    }
    response = client.post("/predict", json=payload)
    assert response.status_code == 422

def test_what_if_simulation_endpoint():
    """Verify /what-if returns diminishing returns curves and optimal budget."""
    payload = {
        "platform": "Google",
        "status": "active",
        "base_budget": 5000.0
    }
    response = client.post("/what-if", json=payload)
    assert response.status_code == 200
    data = response.json()
    assert len(data["scenarios"]) == 9
    assert data["optimal_budget"] > 0
    assert data["optimal_roi"] > 0

def test_recommendation_endpoint():
    """Verify /recommend returns prescriptive budget and platform ranking."""
    payload = {
        "budget": 7500.0,
        "campaign_objective": "conversions",
        "target_audience": "general_consumers"
    }
    response = client.post("/recommend", json=payload)
    assert response.status_code == 200
    data = response.json()
    assert "recommended_platform" in data
    assert "recommended_budget_range" in data
    assert len(data["platform_rankings"]) >= 4

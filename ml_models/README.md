# ML Models Directory

Trained Scikit-learn models serialized via `joblib` (`.joblib` files) will be saved here during the ML forecasting stage.

## Planned Models (Stage 3)
1. **Baseline Model**: Rolling / moving average & day-of-week heuristic baseline.
2. **ML Demand Forecaster**: Scikit-learn regression/ensemble models (e.g., Ridge, Random Forest, Gradient Boosting) trained on the 60-record synthetic dataset with stock-out adjustment awareness.
3. **Uncertainty Estimator**: Prediction intervals (`confidence_lower_qty`, `confidence_upper_qty`, `uncertainty_std`) used to compute Safe Preparation Quantity.

> Note: `.joblib` artifacts are ignored in `.gitignore` to keep the repository clean, while this folder structure is preserved via `.gitkeep`.

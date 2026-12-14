from .auth import auth_bp
from .food import food_bp
from .forecast import forecast_bp
from .health import health_bp
from .operations import operations_bp
from .sales import sales_bp

__all__ = [
    "auth_bp",
    "food_bp",
    "forecast_bp",
    "health_bp",
    "operations_bp",
    "sales_bp",
]

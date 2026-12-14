from flask import Flask, jsonify
from flask_cors import CORS
from .config import Config
from .routes import auth_bp, food_bp, forecast_bp, health_bp, operations_bp, sales_bp


def create_app() -> Flask:
    """Create and configure the Flask application."""
    app = Flask(__name__)
    app.config.from_object(Config)

    CORS(
        app,
        resources={r"/api/*": {"origins": Config.CORS_ORIGINS}},
    )

    app.register_blueprint(health_bp)
    app.register_blueprint(auth_bp)
    app.register_blueprint(food_bp)
    app.register_blueprint(sales_bp)
    app.register_blueprint(forecast_bp)
    app.register_blueprint(operations_bp)

    @app.get("/")
    def index():
        return jsonify(
            {
                "service": Config.APP_NAME,
                "version": Config.APP_VERSION,
                "health_endpoint": "/api/health",
            }
        ), 200

    return app

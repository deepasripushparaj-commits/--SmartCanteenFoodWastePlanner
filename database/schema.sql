-- =============================================================================
-- Smart Canteen Food Waste Planner - Initial MySQL 8.0+ Schema
-- Database Engine: MySQL ONLY (InnoDB, utf8mb4)
-- Note: Do NOT insert fake real-world data. The 60-record MVP dataset is
--       explicitly synthetic example data and marked with is_synthetic = TRUE.
-- =============================================================================

CREATE DATABASE IF NOT EXISTS smart_canteen_db
  CHARACTER SET utf8mb4
  COLLATE utf8mb4_unicode_ci;

USE smart_canteen_db;

-- 1. Users (Canteen managers, staff, admins)
CREATE TABLE IF NOT EXISTS users (
  id INT AUTO_INCREMENT PRIMARY KEY,
  full_name VARCHAR(100) NOT NULL,
  email VARCHAR(150) NOT NULL UNIQUE,
  password_hash VARCHAR(255) NOT NULL,
  role ENUM('admin', 'manager', 'staff') NOT NULL DEFAULT 'manager',
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB;

-- 2. Food Items (Menu catalog with cost & selling price for waste/lost-sales simulation)
CREATE TABLE IF NOT EXISTS food_items (
  id INT AUTO_INCREMENT PRIMARY KEY,
  item_code VARCHAR(32) NOT NULL UNIQUE,
  name VARCHAR(120) NOT NULL,
  category VARCHAR(60) NOT NULL,
  unit VARCHAR(30) NOT NULL DEFAULT 'portions',
  prep_cost_per_unit DECIMAL(10, 2) NOT NULL,
  selling_price_per_unit DECIMAL(10, 2) NOT NULL,
  shelf_life_hours INT NOT NULL DEFAULT 6,
  is_perishable BOOLEAN NOT NULL DEFAULT TRUE,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB;

-- 3. Weather Records (Used by Weather-Based Demand Prediction)
CREATE TABLE IF NOT EXISTS weather_records (
  id INT AUTO_INCREMENT PRIMARY KEY,
  record_date DATE NOT NULL UNIQUE,
  condition_label VARCHAR(50) NOT NULL,
  temperature_c DECIMAL(5, 2) NULL,
  humidity_pct DECIMAL(5, 2) NULL,
  rainfall_mm DECIMAL(6, 2) NOT NULL DEFAULT 0.00,
  weather_severity ENUM('normal', 'moderate', 'severe') NOT NULL DEFAULT 'normal',
  is_synthetic BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB;

-- 4. College Events (Used by College Event Impact Analyzer)
CREATE TABLE IF NOT EXISTS college_events (
  id INT AUTO_INCREMENT PRIMARY KEY,
  event_date DATE NOT NULL,
  event_name VARCHAR(150) NOT NULL,
  event_type VARCHAR(60) NOT NULL,
  expected_attendance_delta_pct DECIMAL(6, 2) NOT NULL DEFAULT 0.00,
  impact_level ENUM('none', 'low', 'medium', 'high') NOT NULL DEFAULT 'medium',
  notes TEXT NULL,
  is_synthetic BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_college_events_date (event_date)
) ENGINE=InnoDB;

-- 5. Daily Sales & Inventory Reconciliation
--    Reconciliation invariant:
--    prepared_qty = sold_qty + leftover_qty + adjustment_qty (+ variance if discrepancy)
CREATE TABLE IF NOT EXISTS daily_sales (
  id INT AUTO_INCREMENT PRIMARY KEY,
  record_date DATE NOT NULL,
  food_item_id INT NOT NULL,
  meal_session ENUM('breakfast', 'lunch', 'snacks', 'dinner') NOT NULL DEFAULT 'lunch',
  prepared_qty INT NOT NULL,
  sold_qty INT NOT NULL,
  leftover_qty INT NOT NULL DEFAULT 0,
  adjustment_qty INT NOT NULL DEFAULT 0 COMMENT 'Documented adjustments (spoilage, staff meals, tasting)',
  adjustment_reason VARCHAR(255) NULL,
  reconciliation_status ENUM('matched', 'discrepancy', 'adjusted') NOT NULL DEFAULT 'matched',
  reconciliation_variance INT GENERATED ALWAYS AS (prepared_qty - (sold_qty + leftover_qty + adjustment_qty)) STORED,
  is_stock_out BOOLEAN NOT NULL DEFAULT FALSE COMMENT 'True when item sold out early; sold_qty < true demand',
  stock_out_time TIME NULL,
  day_of_week TINYINT NOT NULL COMMENT '0=Monday .. 6=Sunday',
  is_weekend BOOLEAN NOT NULL DEFAULT FALSE,
  is_synthetic BOOLEAN NOT NULL DEFAULT TRUE,
  notes VARCHAR(255) NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uq_daily_sales_date_item_session (record_date, food_item_id, meal_session),
  CONSTRAINT fk_daily_sales_food_item FOREIGN KEY (food_item_id) REFERENCES food_items(id) ON DELETE CASCADE
) ENGINE=InnoDB;

-- 6. Demand Predictions (Baseline vs ML, Uncertainty, Safe Prep Quantity, Cost Estimates)
CREATE TABLE IF NOT EXISTS demand_predictions (
  id INT AUTO_INCREMENT PRIMARY KEY,
  prediction_date DATE NOT NULL,
  food_item_id INT NOT NULL,
  meal_session ENUM('breakfast', 'lunch', 'snacks', 'dinner') NOT NULL DEFAULT 'lunch',
  model_name VARCHAR(80) NOT NULL,
  model_version VARCHAR(40) NOT NULL DEFAULT 'v1',
  baseline_predicted_qty DECIMAL(10, 2) NULL,
  predicted_demand_qty DECIMAL(10, 2) NOT NULL,
  uncertainty_std DECIMAL(10, 2) NOT NULL DEFAULT 0.00,
  confidence_lower_qty DECIMAL(10, 2) NOT NULL,
  confidence_upper_qty DECIMAL(10, 2) NOT NULL,
  safe_prep_qty INT NOT NULL,
  service_level_pct DECIMAL(5, 2) NOT NULL DEFAULT 90.00,
  estimated_waste_cost DECIMAL(10, 2) NOT NULL DEFAULT 0.00,
  estimated_lost_sales_cost DECIMAL(10, 2) NOT NULL DEFAULT 0.00,
  weather_record_id INT NULL,
  college_event_id INT NULL,
  is_synthetic_based BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_predictions_food_item FOREIGN KEY (food_item_id) REFERENCES food_items(id) ON DELETE CASCADE,
  CONSTRAINT fk_predictions_weather FOREIGN KEY (weather_record_id) REFERENCES weather_records(id) ON DELETE SET NULL,
  CONSTRAINT fk_predictions_event FOREIGN KEY (college_event_id) REFERENCES college_events(id) ON DELETE SET NULL,
  INDEX idx_predictions_date_item (prediction_date, food_item_id)
) ENGINE=InnoDB;

-- 7. Smart Stock Alerts
CREATE TABLE IF NOT EXISTS stock_alerts (
  id INT AUTO_INCREMENT PRIMARY KEY,
  alert_date DATE NOT NULL,
  food_item_id INT NOT NULL,
  alert_type ENUM('stock_out_risk', 'overproduction_risk', 'reconciliation_mismatch', 'weather_surge', 'event_surge') NOT NULL,
  severity ENUM('low', 'medium', 'high', 'critical') NOT NULL DEFAULT 'medium',
  message VARCHAR(500) NOT NULL,
  recommended_action VARCHAR(255) NULL,
  is_resolved BOOLEAN NOT NULL DEFAULT FALSE,
  resolved_by INT NULL,
  resolved_at TIMESTAMP NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_alerts_food_item FOREIGN KEY (food_item_id) REFERENCES food_items(id) ON DELETE CASCADE,
  CONSTRAINT fk_alerts_resolved_by FOREIGN KEY (resolved_by) REFERENCES users(id) ON DELETE SET NULL,
  INDEX idx_alerts_date_status (alert_date, is_resolved)
) ENGINE=InnoDB;

-- 8. Manager Decisions & Manual Overrides
CREATE TABLE IF NOT EXISTS manager_decisions (
  id INT AUTO_INCREMENT PRIMARY KEY,
  decision_date DATE NOT NULL,
  food_item_id INT NOT NULL,
  prediction_id INT NULL,
  manager_user_id INT NULL,
  ai_recommended_qty INT NOT NULL,
  final_approved_qty INT NOT NULL,
  is_overridden BOOLEAN NOT NULL DEFAULT FALSE,
  override_reason VARCHAR(255) NULL,
  selected_policy ENUM('conservative', 'balanced', 'aggressive', 'custom') NOT NULL DEFAULT 'balanced',
  simulated_waste_cost DECIMAL(10, 2) NULL,
  simulated_lost_sales_cost DECIMAL(10, 2) NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uq_decision_date_item (decision_date, food_item_id),
  CONSTRAINT fk_decisions_food_item FOREIGN KEY (food_item_id) REFERENCES food_items(id) ON DELETE CASCADE,
  CONSTRAINT fk_decisions_prediction FOREIGN KEY (prediction_id) REFERENCES demand_predictions(id) ON DELETE SET NULL,
  CONSTRAINT fk_decisions_manager FOREIGN KEY (manager_user_id) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB;

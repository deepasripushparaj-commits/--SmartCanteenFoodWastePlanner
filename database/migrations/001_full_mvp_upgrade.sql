-- =============================================================================
-- Safe Migration 001: Auth, Food Photos/Stock, Closure Days, Event Cancellation
-- Target: MySQL 8.0+ (smart_canteen_db)
-- NOTE: Preserves all existing tables and rows (no DROP, no TRUNCATE).
-- =============================================================================

USE smart_canteen_db;

-- 1. Normalize users.role to only ('manager', 'staff')
UPDATE users SET role = 'manager' WHERE role = 'admin';
ALTER TABLE users
  MODIFY COLUMN role ENUM('manager', 'staff') NOT NULL DEFAULT 'staff';

-- 2. Password reset tokens for secure password recovery
CREATE TABLE IF NOT EXISTS password_reset_tokens (
  id INT AUTO_INCREMENT PRIMARY KEY,
  user_id INT NOT NULL,
  token_hash VARCHAR(64) NOT NULL,
  status ENUM('pending', 'used', 'expired') NOT NULL DEFAULT 'pending',
  requested_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  expires_at TIMESTAMP NOT NULL,
  used_at TIMESTAMP NULL,
  CONSTRAINT fk_reset_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  INDEX idx_reset_user_status (user_id, status)
) ENGINE=InnoDB;

-- 3. Food items: available stock, reorder threshold, and individual image path
ALTER TABLE food_items
  ADD COLUMN available_qty INT NOT NULL DEFAULT 60 AFTER is_active,
  ADD COLUMN reorder_threshold INT NOT NULL DEFAULT 20 AFTER available_qty,
  ADD COLUMN image_url VARCHAR(500) NULL AFTER reorder_threshold;

-- 4. College events: support cancelling an event (PDF AT-02)
ALTER TABLE college_events
  ADD COLUMN is_cancelled BOOLEAN NOT NULL DEFAULT FALSE AFTER impact_level;

-- 5. Daily sales: support manual correction of unusual closure days (PDF NFR-03)
ALTER TABLE daily_sales
  ADD COLUMN is_closure_day BOOLEAN NOT NULL DEFAULT FALSE AFTER is_weekend,
  ADD COLUMN closure_reason VARCHAR(255) NULL AFTER is_closure_day;

-- 6. Stock alerts: include 'low_stock' for inventory threshold monitoring
ALTER TABLE stock_alerts
  MODIFY COLUMN alert_type ENUM(
    'low_stock',
    'stock_out_risk',
    'overproduction_risk',
    'reconciliation_mismatch',
    'weather_surge',
    'event_surge'
  ) NOT NULL;

-- =============================================================================
-- Safe Migration 002: Store Food Item Photograph Binary Data in MySQL
-- Target: MySQL 8.0+ / 9.x (works on both local smart_canteen_db & Railway DB)
-- NOTE: Non-destructive; preserves all existing food_items, image_url, and sales.
-- =============================================================================

ALTER TABLE food_items
  ADD COLUMN image_data LONGBLOB NULL AFTER image_url,
  ADD COLUMN image_mime VARCHAR(100) NULL AFTER image_data,
  ADD COLUMN image_updated_at TIMESTAMP NULL AFTER image_mime;

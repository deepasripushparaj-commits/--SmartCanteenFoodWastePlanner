
USE smart_canteen_db;

INSERT INTO weather_records
(record_date, condition_label, temperature_c, humidity_pct, rainfall_mm, weather_severity, is_synthetic)
VALUES
('2026-11-01', 'Sunny', 31.00, 55.00, 0.00, 'normal', TRUE),
('2026-11-02', 'Cloudy', 28.00, 70.00, 0.00, 'normal', TRUE),
('2026-11-03', 'Light Rain', 25.00, 85.00, 8.00, 'moderate', TRUE),
('2026-11-04', 'Heavy Rain', 23.00, 92.00, 35.00, 'severe', TRUE),
('2026-11-05', 'Sunny', 32.00, 50.00, 0.00, 'normal', TRUE);

INSERT INTO college_events
(event_date, event_name, event_type, expected_attendance_delta_pct, impact_level, notes, is_synthetic)
VALUES
('2026-11-01', 'Regular College Day', 'Academic', 0.00, 'none', 'Synthetic example record', TRUE),
('2026-11-02', 'Technical Workshop', 'Workshop', 15.00, 'low', 'Synthetic example record', TRUE),
('2026-11-03', 'Department Symposium', 'Symposium', 30.00, 'medium', 'Synthetic example record', TRUE),
('2026-11-04', 'Sports Day', 'Sports', 50.00, 'high', 'Synthetic example record', TRUE),
('2026-11-05', 'Regular College Day', 'Academic', 0.00, 'none', 'Synthetic example record', TRUE);

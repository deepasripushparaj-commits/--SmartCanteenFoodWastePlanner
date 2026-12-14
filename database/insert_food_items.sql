
USE smart_canteen_db;

INSERT INTO food_items
(item_code, name, category, unit, prep_cost_per_unit, selling_price_per_unit, shelf_life_hours, is_perishable)
VALUES
('FOOD001', 'Idli', 'Breakfast', 'portions', 8.00, 15.00, 6, TRUE),
('FOOD002', 'Dosa', 'Breakfast', 'portions', 12.00, 25.00, 4, TRUE),
('FOOD003', 'Pongal', 'Breakfast', 'portions', 15.00, 30.00, 4, TRUE),
('FOOD004', 'Veg Meals', 'Lunch', 'portions', 35.00, 60.00, 4, TRUE),
('FOOD005', 'Curd Rice', 'Lunch', 'portions', 20.00, 35.00, 4, TRUE),
('FOOD006', 'Lemon Rice', 'Lunch', 'portions', 18.00, 30.00, 4, TRUE),
('FOOD007', 'Samosa', 'Snacks', 'pieces', 8.00, 15.00, 8, TRUE),
('FOOD008', 'Veg Sandwich', 'Snacks', 'pieces', 20.00, 35.00, 4, TRUE),
('FOOD009', 'Tea', 'Beverages', 'cups', 5.00, 10.00, 2, TRUE),
('FOOD010', 'Coffee', 'Beverages', 'cups', 7.00, 12.00, 2, TRUE);

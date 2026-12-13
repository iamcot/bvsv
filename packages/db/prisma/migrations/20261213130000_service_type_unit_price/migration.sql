-- Đơn giá gợi ý (VNĐ/tháng/vị trí) của loại dịch vụ; để trống = chưa có giá chuẩn.
ALTER TABLE `service_types` ADD COLUMN `unit_price` DECIMAL(18, 0) NULL;

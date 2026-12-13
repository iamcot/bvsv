-- Tên ngắn của khách hàng (hiển thị gọn trong cây, danh sách).
ALTER TABLE `customers` ADD COLUMN `short_name` VARCHAR(100) NULL;

-- Điền sẵn từ tên có dạng "... - CHI NHÁNH X": lấy phần sau dấu " - " cuối cùng (chỉ khi còn trống, chạy lại an toàn).
UPDATE `customers`
SET `short_name` = TRIM(SUBSTRING_INDEX(`name`, ' - ', -1))
WHERE `short_name` IS NULL AND `name` LIKE '% - chi nhanh %'
  AND CHAR_LENGTH(TRIM(SUBSTRING_INDEX(`name`, ' - ', -1))) <= 100;

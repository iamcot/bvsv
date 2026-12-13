-- Sửa tên ngắn tự điền: lấy phần sau dấu " - " ĐẦU TIÊN (giữ "Chi Nhánh 1 - Thành Phố Hồ Chí Minh"),
-- thay vì chỉ phần sau dấu cuối. Chỉ đụng dòng còn đúng giá trị tự điền cũ, không ghi đè tên ngắn người dùng đã sửa.
UPDATE `customers`
SET `short_name` = TRIM(SUBSTRING(`name`, LOCATE(' - ', `name`) + 3))
WHERE `short_name` = TRIM(SUBSTRING_INDEX(`name`, ' - ', -1))
  AND `name` LIKE '% - chi nhanh %'
  AND CHAR_LENGTH(TRIM(SUBSTRING(`name`, LOCATE(' - ', `name`) + 3))) <= 100;

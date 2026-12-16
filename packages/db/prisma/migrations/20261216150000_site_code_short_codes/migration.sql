-- Mã mục tiêu mới: [mã ngắn đơn vị]-[mã ngắn nhóm khách 3 chữ cái]-[số chi nhánh khách 3 số]-[số thứ tự 5 số].
ALTER TABLE `org_units` ADD COLUMN `short_code` VARCHAR(8) NULL;
ALTER TABLE `customer_groups` ADD COLUMN `short_code` VARCHAR(3) NULL;
CREATE UNIQUE INDEX `org_units_short_code_key` ON `org_units`(`short_code`);
CREATE UNIQUE INDEX `customer_groups_short_code_key` ON `customer_groups`(`short_code`);

-- Đơn vị: chữ + số -> chữ + số 2 chữ số (CN8 -> CN08, CN19 -> CN19); mã khác giữ nguyên.
UPDATE `org_units` SET `short_code` = LEFT(IF(`code` REGEXP '^[A-Z]+[0-9]$', CONCAT(REGEXP_REPLACE(`code`, '[0-9]+$', ''), '0', REGEXP_REPLACE(`code`, '^[A-Z]+', '')), `code`), 8);

-- Nhóm khách hiện có.
UPDATE `customer_groups` SET `short_code` = 'VTB' WHERE `name` = 'VIETINBANK';
UPDATE `customer_groups` SET `short_code` = 'IVB' WHERE `name` = 'INDOVINA BANK';
UPDATE `customer_groups` SET `short_code` = 'VCB' WHERE `name` = 'VIETCOMBANK';

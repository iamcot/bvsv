-- Hồ sơ nhân sự theo file danh sách lao động: pháp nhân, mã NV, cán bộ phụ trách, BHXH, giấy tờ, người thân.
ALTER TABLE `employees`
  ADD COLUMN `company` VARCHAR(100) NULL,
  ADD COLUMN `staff_no` VARCHAR(32) NULL,
  ADD COLUMN `officer_id` CHAR(36) NULL,
  ADD COLUMN `social_insurance_no` VARCHAR(32) NULL,
  ADD COLUMN `social_insurance_from` CHAR(7) NULL,
  ADD COLUMN `insurance_note` VARCHAR(500) NULL,
  ADD COLUMN `dossier` JSON NULL;

CREATE INDEX `employees_officer_id_idx` ON `employees`(`officer_id`);

ALTER TABLE `employees`
  ADD CONSTRAINT `employees_officer_id_fkey` FOREIGN KEY (`officer_id`) REFERENCES `employees`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE `persons`
  ADD COLUMN `previous_address_enc` TEXT NULL,
  ADD COLUMN `relative_phone` VARCHAR(100) NULL;

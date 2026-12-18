-- Hồ sơ khách hàng dạng động: loại trường (admin định nghĩa) + giá trị theo khách, mỗi giá trị kiểu ngày có thể bật nhắc lịch.
CREATE TABLE `customer_field_types` (
    `id` CHAR(36) NOT NULL,
    `code` VARCHAR(32) NOT NULL,
    `label` VARCHAR(100) NOT NULL,
    `data_type` VARCHAR(16) NOT NULL,
    `remindable` BOOLEAN NOT NULL DEFAULT false,
    `default_repeat` ENUM('none', 'yearly') NOT NULL DEFAULT 'none',
    `default_lead_days` INTEGER NOT NULL DEFAULT 0,
    `default_lead_hours` INTEGER NOT NULL DEFAULT 0,
    `show_age` BOOLEAN NOT NULL DEFAULT false,
    `sort_order` INTEGER NOT NULL DEFAULT 0,
    `is_active` BOOLEAN NOT NULL DEFAULT true,

    UNIQUE INDEX `customer_field_types_code_key`(`code`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci;

CREATE TABLE `customer_field_values` (
    `id` CHAR(36) NOT NULL,
    `customer_id` CHAR(36) NOT NULL,
    `type_id` CHAR(36) NOT NULL,
    `label` VARCHAR(191) NULL,
    `value` VARCHAR(1000) NOT NULL,
    `remind` BOOLEAN NOT NULL DEFAULT false,
    `remind_repeat` ENUM('none', 'yearly') NOT NULL DEFAULT 'none',
    `remind_lead_days` INTEGER NOT NULL DEFAULT 0,
    `remind_lead_hours` INTEGER NOT NULL DEFAULT 0,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_by` CHAR(36) NULL,

    INDEX `customer_field_values_customer_id_idx`(`customer_id`),
    INDEX `customer_field_values_type_id_idx`(`type_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci;

ALTER TABLE `customer_field_values` ADD CONSTRAINT `customer_field_values_customer_id_fkey` FOREIGN KEY (`customer_id`) REFERENCES `customers`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE `customer_field_values` ADD CONSTRAINT `customer_field_values_type_id_fkey` FOREIGN KEY (`type_id`) REFERENCES `customer_field_types`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE `reminders` ADD COLUMN `source_id` CHAR(36) NULL;
CREATE INDEX `reminders_source_id_idx` ON `reminders`(`source_id`);

-- Loại trường dựng sẵn (admin thêm/sửa/ẩn được).
INSERT INTO `customer_field_types` (`id`, `code`, `label`, `data_type`, `remindable`, `default_repeat`, `default_lead_days`, `default_lead_hours`, `show_age`, `sort_order`) VALUES
  (UUID(), 'birthday', 'Sinh nhật', 'date', true, 'yearly', 1, 0, true, 10),
  (UUID(), 'founding_date', 'Ngày thành lập công ty', 'date', true, 'yearly', 3, 0, true, 20),
  (UUID(), 'partnership_date', 'Ngày kỷ niệm hợp tác', 'date', true, 'yearly', 7, 0, true, 30),
  (UUID(), 'contact_person', 'Người liên hệ / đầu mối', 'text', false, 'none', 0, 0, false, 40),
  (UUID(), 'position', 'Chức vụ', 'text', false, 'none', 0, 0, false, 50),
  (UUID(), 'direct_phone', 'SĐT trực tiếp', 'phone', false, 'none', 0, 0, false, 60),
  (UUID(), 'zalo', 'Zalo', 'phone', false, 'none', 0, 0, false, 70),
  (UUID(), 'email', 'Email', 'email', false, 'none', 0, 0, false, 80),
  (UUID(), 'website', 'Website', 'url', false, 'none', 0, 0, false, 90),
  (UUID(), 'next_visit', 'Hẹn gặp / chăm sóc', 'date', true, 'none', 1, 0, false, 100),
  (UUID(), 'preference', 'Sở thích, lưu ý khi tiếp xúc', 'longtext', false, 'none', 0, 0, false, 110),
  (UUID(), 'note', 'Ghi chú', 'longtext', false, 'none', 0, 0, false, 120);

-- Chuyển hồ sơ cũ (ngày sinh + ghi chú) sang giá trị động.
INSERT INTO `customer_field_values` (`id`, `customer_id`, `type_id`, `label`, `value`, `remind`, `remind_repeat`, `remind_lead_days`, `remind_lead_hours`, `updated_by`)
SELECT UUID(), p.`customer_id`, t.`id`, p.`birthday_of`,
       IF(p.`birth_year` IS NULL, CONCAT(LPAD(p.`birth_month`, 2, '0'), '-', LPAD(p.`birth_day`, 2, '0')),
          CONCAT(p.`birth_year`, '-', LPAD(p.`birth_month`, 2, '0'), '-', LPAD(p.`birth_day`, 2, '0'))),
       r.`id` IS NOT NULL, IF(r.`id` IS NOT NULL, 'yearly', 'none'), COALESCE(r.`lead_days`, 1), COALESCE(r.`lead_hours`, 0), p.`updated_by`
FROM `customer_profiles` p
JOIN `customer_field_types` t ON t.`code` = 'birthday'
LEFT JOIN `reminders` r ON r.`subject_type` = 'customer' AND r.`subject_id` = p.`customer_id` AND r.`kind` = 'birthday'
WHERE p.`birth_day` IS NOT NULL AND p.`birth_month` IS NOT NULL;

INSERT INTO `customer_field_values` (`id`, `customer_id`, `type_id`, `value`, `updated_by`)
SELECT UUID(), p.`customer_id`, t.`id`, p.`note`, p.`updated_by`
FROM `customer_profiles` p
JOIN `customer_field_types` t ON t.`code` = 'note'
WHERE p.`note` IS NOT NULL AND p.`note` <> '';

UPDATE `reminders` r
JOIN `customer_field_values` v ON v.`customer_id` = r.`subject_id` AND v.`remind` = true
JOIN `customer_field_types` t ON t.`id` = v.`type_id` AND t.`code` = 'birthday'
SET r.`kind` = 'field', r.`source_id` = v.`id`, r.`title` = 'Sinh nhật'
WHERE r.`kind` = 'birthday' AND r.`subject_type` = 'customer';

DELETE FROM `reminders` WHERE `kind` = 'birthday';

ALTER TABLE `customer_profiles` DROP FOREIGN KEY `customer_profiles_customer_id_fkey`;
DROP TABLE `customer_profiles`;

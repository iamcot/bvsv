-- Tiêu chuẩn khách hàng với nhân sự theo mục tiêu (D2) và kết quả kiểm tra trên lệnh điều động.
CREATE TABLE `site_standards` (
    `site_id` CHAR(36) NOT NULL,
    `min_age` SMALLINT NULL,
    `max_age` SMALLINT NULL,
    `min_height_cm` SMALLINT NULL,
    `min_experience_months` SMALLINT NULL,
    `required_cert_type_ids` JSON NOT NULL,
    `note` VARCHAR(500) NULL,
    `enforcement` ENUM('block', 'warn') NOT NULL DEFAULT 'warn',
    `updated_by` CHAR(36) NULL,
    `updated_at` DATETIME(3) NOT NULL,

    PRIMARY KEY (`site_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci;

ALTER TABLE `site_standards` ADD CONSTRAINT `site_standards_site_id_fkey` FOREIGN KEY (`site_id`) REFERENCES `sites`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE `dispatches` ADD COLUMN `standard_unmet` JSON NULL, ADD COLUMN `exception_reason` VARCHAR(255) NULL, ADD COLUMN `exception_by` CHAR(36) NULL;

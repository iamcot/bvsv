-- CreateTable
CREATE TABLE `certificate_types` (
    `id` CHAR(36) NOT NULL,
    `code` VARCHAR(32) NOT NULL,
    `name` VARCHAR(150) NOT NULL,
    `category` ENUM('security', 'fire', 'first_aid', 'other') NOT NULL DEFAULT 'other',
    `validity_months` INTEGER NULL,
    `is_active` BOOLEAN NOT NULL DEFAULT true,

    UNIQUE INDEX `certificate_types_code_key`(`code`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci;

-- CreateTable
CREATE TABLE `employee_certificates` (
    `id` CHAR(36) NOT NULL,
    `employee_id` CHAR(36) NOT NULL,
    `type_id` CHAR(36) NOT NULL,
    `number` VARCHAR(64) NULL,
    `issued_on` DATE NULL,
    `expires_on` DATE NULL,
    `issuer` VARCHAR(150) NULL,
    `note` VARCHAR(500) NULL,
    `course_id` CHAR(36) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    INDEX `employee_certificates_employee_id_idx`(`employee_id`),
    INDEX `employee_certificates_type_id_expires_on_idx`(`type_id`, `expires_on`),
    INDEX `employee_certificates_expires_on_idx`(`expires_on`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci;

-- CreateTable
CREATE TABLE `certificate_expiry_notices` (
    `id` CHAR(36) NOT NULL,
    `certificate_id` CHAR(36) NOT NULL,
    `expires_on` DATE NOT NULL,
    `milestone` INTEGER NOT NULL,
    `sent_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `certificate_expiry_notices_certificate_id_expires_on_milesto_key`(`certificate_id`, `expires_on`, `milestone`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci;

-- CreateTable
CREATE TABLE `training_courses` (
    `id` CHAR(36) NOT NULL,
    `title` VARCHAR(200) NOT NULL,
    `type_id` CHAR(36) NULL,
    `org_unit_id` CHAR(36) NULL,
    `starts_on` DATE NOT NULL,
    `ends_on` DATE NULL,
    `location` VARCHAR(200) NULL,
    `trainer` VARCHAR(150) NULL,
    `status` ENUM('planned', 'done', 'cancelled') NOT NULL DEFAULT 'planned',
    `note` VARCHAR(500) NULL,
    `created_by` CHAR(36) NOT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `training_courses_starts_on_idx`(`starts_on`),
    INDEX `training_courses_status_idx`(`status`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci;

-- CreateTable
CREATE TABLE `training_attendees` (
    `id` CHAR(36) NOT NULL,
    `course_id` CHAR(36) NOT NULL,
    `employee_id` CHAR(36) NOT NULL,
    `result` ENUM('registered', 'passed', 'failed', 'absent') NOT NULL DEFAULT 'registered',
    `score` DECIMAL(5, 2) NULL,
    `certificate_id` CHAR(36) NULL,
    `note` VARCHAR(300) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `training_attendees_employee_id_idx`(`employee_id`),
    UNIQUE INDEX `training_attendees_course_id_employee_id_key`(`course_id`, `employee_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci;

-- AddForeignKey
ALTER TABLE `employee_certificates` ADD CONSTRAINT `employee_certificates_employee_id_fkey` FOREIGN KEY (`employee_id`) REFERENCES `employees`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `employee_certificates` ADD CONSTRAINT `employee_certificates_type_id_fkey` FOREIGN KEY (`type_id`) REFERENCES `certificate_types`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `employee_certificates` ADD CONSTRAINT `employee_certificates_course_id_fkey` FOREIGN KEY (`course_id`) REFERENCES `training_courses`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `certificate_expiry_notices` ADD CONSTRAINT `certificate_expiry_notices_certificate_id_fkey` FOREIGN KEY (`certificate_id`) REFERENCES `employee_certificates`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `training_courses` ADD CONSTRAINT `training_courses_type_id_fkey` FOREIGN KEY (`type_id`) REFERENCES `certificate_types`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `training_courses` ADD CONSTRAINT `training_courses_org_unit_id_fkey` FOREIGN KEY (`org_unit_id`) REFERENCES `org_units`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `training_attendees` ADD CONSTRAINT `training_attendees_course_id_fkey` FOREIGN KEY (`course_id`) REFERENCES `training_courses`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `training_attendees` ADD CONSTRAINT `training_attendees_employee_id_fkey` FOREIGN KEY (`employee_id`) REFERENCES `employees`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `training_attendees` ADD CONSTRAINT `training_attendees_certificate_id_fkey` FOREIGN KEY (`certificate_id`) REFERENCES `employee_certificates`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;


-- Seed certificate types
INSERT INTO `certificate_types` (`id`, `code`, `name`, `category`, `validity_months`) VALUES
  (UUID(), 'ccnv', 'Chứng chỉ nghiệp vụ bảo vệ', 'security', NULL),
  (UUID(), 'pccc', 'Chứng chỉ PCCC', 'fire', 36),
  (UUID(), 'cnch', 'Huấn luyện cứu nạn cứu hộ (CNCH)', 'fire', 24),
  (UUID(), 'first_aid', 'Sơ cấp cứu', 'first_aid', 24),
  (UUID(), 'ccht', 'CCHT', 'other', NULL),
  (UUID(), 'cert', 'Chứng chỉ khác', 'other', NULL);

-- Move the free-text certificates imported from Excel into rows (no dates known: kept in `note`)
INSERT INTO `employee_certificates` (`id`, `employee_id`, `type_id`, `note`, `created_at`, `updated_at`)
SELECT UUID(), e.`id`, t.`id`, LEFT(JSON_UNQUOTE(JSON_EXTRACT(e.`certificates`, CONCAT('$.', t.`code`))), 500), NOW(3), NOW(3)
FROM `employees` e
JOIN `certificate_types` t ON t.`code` IN ('ccnv', 'pccc', 'ccht', 'cert')
WHERE e.`certificates` IS NOT NULL
  AND JSON_EXTRACT(e.`certificates`, CONCAT('$.', t.`code`)) IS NOT NULL;

-- AlterTable
ALTER TABLE `employees` DROP COLUMN `certificates`;

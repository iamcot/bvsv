-- Nhân sự mở rộng (D1): dự phòng/tiếp nhận, thể chất, hợp đồng lao động.
ALTER TABLE `employees` MODIFY `status` ENUM('active', 'suspended', 'resigned', 'abandoned', 'standby', 'pending', 'rejected') NOT NULL DEFAULT 'active';
ALTER TABLE `employees` ADD COLUMN `onboarding_note` VARCHAR(500) NULL;
ALTER TABLE `persons` ADD COLUMN `height_cm` SMALLINT NULL, ADD COLUMN `weight_kg` DECIMAL(5, 1) NULL, ADD COLUMN `health_note_enc` TEXT NULL, ADD COLUMN `health_checked_at` DATE NULL;

CREATE TABLE `labor_contracts` (
    `id` CHAR(36) NOT NULL,
    `employee_id` CHAR(36) NOT NULL,
    `contract_no` VARCHAR(50) NOT NULL,
    `type` ENUM('probation', 'fixed_term', 'indefinite', 'seasonal') NOT NULL,
    `start_date` DATE NOT NULL,
    `end_date` DATE NULL,
    `salary_note` VARCHAR(255) NULL,
    `status` ENUM('active', 'expired', 'terminated') NOT NULL DEFAULT 'active',
    `file_key` VARCHAR(255) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    INDEX `labor_contracts_employee_id_idx`(`employee_id`),
    INDEX `labor_contracts_status_end_date_idx`(`status`, `end_date`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci;

CREATE TABLE `labor_contract_expiry_notices` (
    `id` CHAR(36) NOT NULL,
    `labor_contract_id` CHAR(36) NOT NULL,
    `expires_on` DATE NOT NULL,
    `milestone` INTEGER NOT NULL,
    `sent_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `labor_contract_expiry_notices_labor_contract_id_expires_on_m_key`(`labor_contract_id`, `expires_on`, `milestone`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci;

ALTER TABLE `labor_contracts` ADD CONSTRAINT `labor_contracts_employee_id_fkey` FOREIGN KEY (`employee_id`) REFERENCES `employees`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE `labor_contract_expiry_notices` ADD CONSTRAINT `labor_contract_expiry_notices_labor_contract_id_fkey` FOREIGN KEY (`labor_contract_id`) REFERENCES `labor_contracts`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

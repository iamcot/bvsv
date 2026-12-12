-- CreateTable
CREATE TABLE `pay_units` (
    `id` CHAR(36) NOT NULL,
    `code` VARCHAR(32) NOT NULL,
    `name` VARCHAR(150) NOT NULL,
    `sort_order` INTEGER NOT NULL DEFAULT 0,
    `is_active` BOOLEAN NOT NULL DEFAULT true,
    `note` VARCHAR(300) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `pay_units_code_key`(`code`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci;

-- CreateTable
CREATE TABLE `pay_channels` (
    `id` CHAR(36) NOT NULL,
    `code` VARCHAR(32) NOT NULL,
    `name` VARCHAR(150) NOT NULL,
    `transfer_fee` DECIMAL(18, 0) NOT NULL DEFAULT 0,
    `sort_order` INTEGER NOT NULL DEFAULT 0,
    `is_active` BOOLEAN NOT NULL DEFAULT true,
    `note` VARCHAR(300) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `pay_channels_code_key`(`code`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci;

-- CreateTable
CREATE TABLE `employee_pay_profiles` (
    `id` CHAR(36) NOT NULL,
    `employee_id` CHAR(36) NOT NULL,
    `bank_name` VARCHAR(100) NULL,
    `bank_branch` VARCHAR(150) NULL,
    `account_enc` VARCHAR(255) NULL,
    `account_last4` VARCHAR(4) NULL,
    `insured_wage` DECIMAL(18, 0) NULL,
    `pay_unit_id` CHAR(36) NULL,
    `pay_channel_id` CHAR(36) NULL,
    `updated_by` CHAR(36) NULL,
    `updated_at` DATETIME(3) NOT NULL,

    UNIQUE INDEX `employee_pay_profiles_employee_id_key`(`employee_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci;

-- AlterTable
ALTER TABLE `payroll_lines`
    ADD COLUMN `deduction_items` JSON NULL,
    ADD COLUMN `extra_pay` DECIMAL(18, 0) NOT NULL DEFAULT 0,
    ADD COLUMN `pay_amount` DECIMAL(18, 0) NOT NULL DEFAULT 0,
    ADD COLUMN `pay_unit_id` CHAR(36) NULL,
    ADD COLUMN `pay_channel_id` CHAR(36) NULL;

-- CreateIndex
CREATE INDEX `payroll_lines_pay_unit_id_idx` ON `payroll_lines`(`pay_unit_id`);

-- AddForeignKey
ALTER TABLE `employee_pay_profiles` ADD CONSTRAINT `employee_pay_profiles_employee_id_fkey` FOREIGN KEY (`employee_id`) REFERENCES `employees`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE `employee_pay_profiles` ADD CONSTRAINT `employee_pay_profiles_pay_unit_id_fkey` FOREIGN KEY (`pay_unit_id`) REFERENCES `pay_units`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE `employee_pay_profiles` ADD CONSTRAINT `employee_pay_profiles_pay_channel_id_fkey` FOREIGN KEY (`pay_channel_id`) REFERENCES `pay_channels`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE `payroll_lines` ADD CONSTRAINT `payroll_lines_pay_unit_id_fkey` FOREIGN KEY (`pay_unit_id`) REFERENCES `pay_units`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE `payroll_lines` ADD CONSTRAINT `payroll_lines_pay_channel_id_fkey` FOREIGN KEY (`pay_channel_id`) REFERENCES `pay_channels`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

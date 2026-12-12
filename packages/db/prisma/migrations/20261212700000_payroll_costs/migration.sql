-- CreateTable
CREATE TABLE `wage_rates` (
    `id` CHAR(36) NOT NULL,
    `code` VARCHAR(32) NOT NULL,
    `name` VARCHAR(150) NOT NULL,
    `basis` ENUM('monthly', 'hourly') NOT NULL DEFAULT 'monthly',
    `amount` DECIMAL(18, 0) NOT NULL,
    `standard_hours` DECIMAL(6, 2) NOT NULL DEFAULT 208,
    `night_percent` DECIMAL(5, 2) NOT NULL DEFAULT 30,
    `overtime_percent` DECIMAL(5, 2) NOT NULL DEFAULT 150,
    `is_active` BOOLEAN NOT NULL DEFAULT true,
    `note` VARCHAR(300) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    UNIQUE INDEX `wage_rates_code_key`(`code`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci;

-- CreateTable
CREATE TABLE `employee_wages` (
    `id` CHAR(36) NOT NULL,
    `employee_id` CHAR(36) NOT NULL,
    `wage_rate_id` CHAR(36) NOT NULL,
    `amount_override` DECIMAL(18, 0) NULL,
    `insured` BOOLEAN NOT NULL DEFAULT true,
    `from_date` DATE NOT NULL,
    `to_date` DATE NULL,
    `note` VARCHAR(300) NULL,
    `created_by` CHAR(36) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `employee_wages_employee_id_from_date_idx`(`employee_id`, `from_date`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci;

-- CreateTable
CREATE TABLE `employee_allowances` (
    `id` CHAR(36) NOT NULL,
    `employee_id` CHAR(36) NOT NULL,
    `name` VARCHAR(100) NOT NULL,
    `amount` DECIMAL(18, 0) NOT NULL,
    `from_date` DATE NOT NULL,
    `to_date` DATE NULL,
    `note` VARCHAR(300) NULL,
    `created_by` CHAR(36) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `employee_allowances_employee_id_from_date_idx`(`employee_id`, `from_date`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci;

-- CreateTable
CREATE TABLE `payroll_runs` (
    `id` CHAR(36) NOT NULL,
    `org_unit_id` CHAR(36) NOT NULL,
    `month` CHAR(7) NOT NULL,
    `status` ENUM('draft', 'approved') NOT NULL DEFAULT 'draft',
    `unlocked_days` INTEGER NOT NULL DEFAULT 0,
    `computed_at` DATETIME(3) NOT NULL,
    `approved_by` CHAR(36) NULL,
    `approved_at` DATETIME(3) NULL,
    `created_by` CHAR(36) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `payroll_runs_month_status_idx`(`month`, `status`),
    UNIQUE INDEX `payroll_runs_org_unit_id_month_key`(`org_unit_id`, `month`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci;

-- CreateTable
CREATE TABLE `payroll_lines` (
    `id` CHAR(36) NOT NULL,
    `run_id` CHAR(36) NOT NULL,
    `employee_id` CHAR(36) NOT NULL,
    `wage_rate_id` CHAR(36) NULL,
    `basis` ENUM('monthly', 'hourly') NOT NULL DEFAULT 'monthly',
    `rate_amount` DECIMAL(18, 0) NOT NULL DEFAULT 0,
    `worked_minutes` INTEGER NOT NULL DEFAULT 0,
    `night_minutes` INTEGER NOT NULL DEFAULT 0,
    `holiday_extra_hours` DECIMAL(8, 2) NOT NULL DEFAULT 0,
    `work_days` INTEGER NOT NULL DEFAULT 0,
    `base_pay` DECIMAL(18, 0) NOT NULL DEFAULT 0,
    `overtime_pay` DECIMAL(18, 0) NOT NULL DEFAULT 0,
    `night_pay` DECIMAL(18, 0) NOT NULL DEFAULT 0,
    `holiday_pay` DECIMAL(18, 0) NOT NULL DEFAULT 0,
    `allowance` DECIMAL(18, 0) NOT NULL DEFAULT 0,
    `gross` DECIMAL(18, 0) NOT NULL DEFAULT 0,
    `employee_insurance` DECIMAL(18, 0) NOT NULL DEFAULT 0,
    `employer_insurance` DECIMAL(18, 0) NOT NULL DEFAULT 0,
    `deduction` DECIMAL(18, 0) NOT NULL DEFAULT 0,
    `deduction_note` VARCHAR(300) NULL,
    `net` DECIMAL(18, 0) NOT NULL DEFAULT 0,
    `allocation` JSON NOT NULL,
    `warnings` JSON NULL,

    INDEX `payroll_lines_employee_id_idx`(`employee_id`),
    UNIQUE INDEX `payroll_lines_run_id_employee_id_key`(`run_id`, `employee_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci;

-- CreateTable
CREATE TABLE `site_costs` (
    `id` CHAR(36) NOT NULL,
    `site_id` CHAR(36) NOT NULL,
    `month` CHAR(7) NOT NULL,
    `category` ENUM('equipment', 'management', 'other') NOT NULL,
    `amount` DECIMAL(18, 0) NOT NULL,
    `note` VARCHAR(300) NULL,
    `created_by` CHAR(36) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `site_costs_site_id_month_idx`(`site_id`, `month`),
    INDEX `site_costs_month_idx`(`month`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci;

-- CreateTable
CREATE TABLE `office_costs` (
    `id` CHAR(36) NOT NULL,
    `org_unit_id` CHAR(36) NOT NULL,
    `month` CHAR(7) NOT NULL,
    `amount` DECIMAL(18, 0) NOT NULL,
    `note` VARCHAR(300) NULL,
    `updated_by` CHAR(36) NULL,
    `updated_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `office_costs_org_unit_id_month_key`(`org_unit_id`, `month`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci;

-- AddForeignKey
ALTER TABLE `employee_wages` ADD CONSTRAINT `employee_wages_employee_id_fkey` FOREIGN KEY (`employee_id`) REFERENCES `employees`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `employee_wages` ADD CONSTRAINT `employee_wages_wage_rate_id_fkey` FOREIGN KEY (`wage_rate_id`) REFERENCES `wage_rates`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `employee_allowances` ADD CONSTRAINT `employee_allowances_employee_id_fkey` FOREIGN KEY (`employee_id`) REFERENCES `employees`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `payroll_runs` ADD CONSTRAINT `payroll_runs_org_unit_id_fkey` FOREIGN KEY (`org_unit_id`) REFERENCES `org_units`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `payroll_lines` ADD CONSTRAINT `payroll_lines_run_id_fkey` FOREIGN KEY (`run_id`) REFERENCES `payroll_runs`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `payroll_lines` ADD CONSTRAINT `payroll_lines_employee_id_fkey` FOREIGN KEY (`employee_id`) REFERENCES `employees`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `site_costs` ADD CONSTRAINT `site_costs_site_id_fkey` FOREIGN KEY (`site_id`) REFERENCES `sites`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `office_costs` ADD CONSTRAINT `office_costs_org_unit_id_fkey` FOREIGN KEY (`org_unit_id`) REFERENCES `org_units`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;


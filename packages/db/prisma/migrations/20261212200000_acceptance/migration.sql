-- CreateTable
CREATE TABLE `acceptance_reports` (
    `id` CHAR(36) NOT NULL,
    `contract_id` CHAR(36) NOT NULL,
    `site_id` CHAR(36) NOT NULL,
    `month` CHAR(7) NOT NULL,
    `status` ENUM('draft', 'approved', 'confirmed', 'sent') NOT NULL DEFAULT 'draft',
    `required_hours` DECIMAL(12, 2) NOT NULL,
    `actual_hours` DECIMAL(12, 2) NOT NULL,
    `amount` DECIMAL(18, 0) NOT NULL,
    `vat_percent` DECIMAL(5, 2) NOT NULL,
    `vat_amount` DECIMAL(18, 0) NOT NULL,
    `total` DECIMAL(18, 0) NOT NULL,
    `detail` JSON NOT NULL,
    `unlocked_days` INTEGER NOT NULL DEFAULT 0,
    `note` VARCHAR(500) NULL,
    `computed_at` DATETIME(3) NOT NULL,
    `approved_by` CHAR(36) NULL,
    `approved_at` DATETIME(3) NULL,
    `confirmed_by` CHAR(36) NULL,
    `confirmed_at` DATETIME(3) NULL,
    `proof_key` VARCHAR(255) NULL,
    `proof_name` VARCHAR(191) NULL,
    `sent_by` CHAR(36) NULL,
    `sent_at` DATETIME(3) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `acceptance_reports_month_status_idx`(`month`, `status`),
    UNIQUE INDEX `acceptance_reports_contract_id_site_id_month_key`(`contract_id`, `site_id`, `month`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci;

-- AddForeignKey
ALTER TABLE `acceptance_reports` ADD CONSTRAINT `acceptance_reports_contract_id_fkey` FOREIGN KEY (`contract_id`) REFERENCES `contracts`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `acceptance_reports` ADD CONSTRAINT `acceptance_reports_site_id_fkey` FOREIGN KEY (`site_id`) REFERENCES `sites`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;


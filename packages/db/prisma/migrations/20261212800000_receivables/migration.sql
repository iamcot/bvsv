-- CreateTable
CREATE TABLE `receivables` (
    `id` CHAR(36) NOT NULL,
    `contract_id` CHAR(36) NOT NULL,
    `amendment_id` CHAR(36) NULL,
    `month` CHAR(7) NOT NULL,
    `period_from` DATE NOT NULL,
    `period_to` DATE NOT NULL,
    `amount` DECIMAL(18, 0) NOT NULL,
    `note` VARCHAR(300) NULL,
    `legacy_id` INTEGER NULL,
    `created_by` CHAR(36) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `receivables_legacy_id_key`(`legacy_id`),
    INDEX `receivables_contract_id_month_idx`(`contract_id`, `month`),
    INDEX `receivables_month_idx`(`month`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci;

-- CreateTable
CREATE TABLE `receipts` (
    `id` CHAR(36) NOT NULL,
    `receivable_id` CHAR(36) NOT NULL,
    `amount` DECIMAL(18, 0) NOT NULL,
    `received_on` DATE NOT NULL,
    `voucher_no` VARCHAR(64) NULL,
    `note` VARCHAR(300) NULL,
    `created_by` CHAR(36) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `receipts_receivable_id_idx`(`receivable_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci;

-- AddForeignKey
ALTER TABLE `receivables` ADD CONSTRAINT `receivables_contract_id_fkey` FOREIGN KEY (`contract_id`) REFERENCES `contracts`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `receivables` ADD CONSTRAINT `receivables_amendment_id_fkey` FOREIGN KEY (`amendment_id`) REFERENCES `contract_amendments`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `receipts` ADD CONSTRAINT `receipts_receivable_id_fkey` FOREIGN KEY (`receivable_id`) REFERENCES `receivables`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

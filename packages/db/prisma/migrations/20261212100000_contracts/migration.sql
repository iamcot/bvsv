-- AlterTable
ALTER TABLE `sites` ADD COLUMN `customer_branch_id` CHAR(36) NULL;

-- AlterTable
ALTER TABLE `post_requirements` ADD COLUMN `contract_line_id` CHAR(36) NULL;

-- CreateTable
CREATE TABLE `customer_branches` (
    `id` CHAR(36) NOT NULL,
    `customer_id` CHAR(36) NOT NULL,
    `code` VARCHAR(32) NOT NULL,
    `name` VARCHAR(191) NOT NULL,
    `kind` ENUM('head_office', 'branch') NOT NULL DEFAULT 'branch',
    `address` VARCHAR(255) NULL,
    `contact` JSON NULL,
    `is_active` BOOLEAN NOT NULL DEFAULT true,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    UNIQUE INDEX `customer_branches_customer_id_code_key`(`customer_id`, `code`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci;

-- CreateTable
CREATE TABLE `service_types` (
    `id` CHAR(36) NOT NULL,
    `code` VARCHAR(32) NOT NULL,
    `name` VARCHAR(100) NOT NULL,
    `hours_per_day` INTEGER NOT NULL,
    `schedule` ENUM('all_days', 'workdays') NOT NULL DEFAULT 'all_days',
    `is_active` BOOLEAN NOT NULL DEFAULT true,

    UNIQUE INDEX `service_types_code_key`(`code`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci;

-- CreateTable
CREATE TABLE `contracts` (
    `id` CHAR(36) NOT NULL,
    `number` VARCHAR(64) NOT NULL,
    `customer_id` CHAR(36) NOT NULL,
    `customer_branch_id` CHAR(36) NULL,
    `org_unit_id` CHAR(36) NOT NULL,
    `owner_user_id` CHAR(36) NULL,
    `status` ENUM('draft', 'active', 'expired', 'terminated', 'cancelled') NOT NULL DEFAULT 'draft',
    `signed_on` DATE NULL,
    `start_date` DATE NOT NULL,
    `end_date` DATE NOT NULL,
    `vat_percent` DECIMAL(5, 2) NOT NULL DEFAULT 8,
    `client_contact` JSON NULL,
    `note` VARCHAR(1000) NULL,
    `created_by` CHAR(36) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    UNIQUE INDEX `contracts_number_key`(`number`),
    INDEX `contracts_customer_id_idx`(`customer_id`),
    INDEX `contracts_org_unit_id_status_idx`(`org_unit_id`, `status`),
    INDEX `contracts_end_date_idx`(`end_date`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci;

-- CreateTable
CREATE TABLE `contract_amendments` (
    `id` CHAR(36) NOT NULL,
    `contract_id` CHAR(36) NOT NULL,
    `number` VARCHAR(64) NOT NULL,
    `kind` ENUM('extend', 'change_quantity', 'change_price', 'add_site', 'remove_site') NOT NULL,
    `effective_from` DATE NOT NULL,
    `signed_on` DATE NULL,
    `new_end_date` DATE NULL,
    `note` VARCHAR(1000) NULL,
    `created_by` CHAR(36) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `contract_amendments_contract_id_number_key`(`contract_id`, `number`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci;

-- CreateTable
CREATE TABLE `contract_lines` (
    `id` CHAR(36) NOT NULL,
    `contract_id` CHAR(36) NOT NULL,
    `amendment_id` CHAR(36) NULL,
    `site_id` CHAR(36) NOT NULL,
    `post_id` CHAR(36) NULL,
    `position_name` VARCHAR(100) NOT NULL,
    `service_type_id` CHAR(36) NOT NULL,
    `shift_template_id` CHAR(36) NULL,
    `quantity` INTEGER NOT NULL,
    `unit_price` DECIMAL(18, 0) NOT NULL,
    `from_date` DATE NOT NULL,
    `to_date` DATE NULL,
    `closed_from` DATE NULL,
    `closed_by_amendment_id` CHAR(36) NULL,
    `note` VARCHAR(255) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `contract_lines_contract_id_from_date_idx`(`contract_id`, `from_date`),
    INDEX `contract_lines_site_id_idx`(`site_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci;

-- CreateTable
CREATE TABLE `contract_expiry_notices` (
    `id` CHAR(36) NOT NULL,
    `contract_id` CHAR(36) NOT NULL,
    `end_date` DATE NOT NULL,
    `milestone` INTEGER NOT NULL,
    `sent_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `contract_expiry_notices_contract_id_end_date_milestone_key`(`contract_id`, `end_date`, `milestone`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci;

-- CreateIndex
CREATE INDEX `sites_customer_branch_id_idx` ON `sites`(`customer_branch_id`);

-- CreateIndex
CREATE INDEX `post_requirements_contract_line_id_idx` ON `post_requirements`(`contract_line_id`);

-- AddForeignKey
ALTER TABLE `sites` ADD CONSTRAINT `sites_customer_branch_id_fkey` FOREIGN KEY (`customer_branch_id`) REFERENCES `customer_branches`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `post_requirements` ADD CONSTRAINT `post_requirements_contract_line_id_fkey` FOREIGN KEY (`contract_line_id`) REFERENCES `contract_lines`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `customer_branches` ADD CONSTRAINT `customer_branches_customer_id_fkey` FOREIGN KEY (`customer_id`) REFERENCES `customers`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `contracts` ADD CONSTRAINT `contracts_customer_id_fkey` FOREIGN KEY (`customer_id`) REFERENCES `customers`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `contracts` ADD CONSTRAINT `contracts_customer_branch_id_fkey` FOREIGN KEY (`customer_branch_id`) REFERENCES `customer_branches`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `contracts` ADD CONSTRAINT `contracts_org_unit_id_fkey` FOREIGN KEY (`org_unit_id`) REFERENCES `org_units`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `contracts` ADD CONSTRAINT `contracts_owner_user_id_fkey` FOREIGN KEY (`owner_user_id`) REFERENCES `users`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `contract_amendments` ADD CONSTRAINT `contract_amendments_contract_id_fkey` FOREIGN KEY (`contract_id`) REFERENCES `contracts`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `contract_lines` ADD CONSTRAINT `contract_lines_contract_id_fkey` FOREIGN KEY (`contract_id`) REFERENCES `contracts`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `contract_lines` ADD CONSTRAINT `contract_lines_amendment_id_fkey` FOREIGN KEY (`amendment_id`) REFERENCES `contract_amendments`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `contract_lines` ADD CONSTRAINT `contract_lines_closed_by_amendment_id_fkey` FOREIGN KEY (`closed_by_amendment_id`) REFERENCES `contract_amendments`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `contract_lines` ADD CONSTRAINT `contract_lines_site_id_fkey` FOREIGN KEY (`site_id`) REFERENCES `sites`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `contract_lines` ADD CONSTRAINT `contract_lines_service_type_id_fkey` FOREIGN KEY (`service_type_id`) REFERENCES `service_types`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `contract_expiry_notices` ADD CONSTRAINT `contract_expiry_notices_contract_id_fkey` FOREIGN KEY (`contract_id`) REFERENCES `contracts`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;


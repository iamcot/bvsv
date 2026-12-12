-- CreateTable
CREATE TABLE `site_inspections` (
    `id` CHAR(36) NOT NULL,
    `site_id` CHAR(36) NOT NULL,
    `inspect_date` DATE NOT NULL,
    `kind` ENUM('scheduled', 'surprise') NOT NULL DEFAULT 'surprise',
    `inspector_user_id` CHAR(36) NOT NULL,
    `score` DECIMAL(5, 2) NOT NULL,
    `note` VARCHAR(1000) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `site_inspections_site_id_inspect_date_idx`(`site_id`, `inspect_date`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci;

-- CreateTable
CREATE TABLE `site_inspection_items` (
    `id` CHAR(36) NOT NULL,
    `inspection_id` CHAR(36) NOT NULL,
    `criterion_key` VARCHAR(40) NOT NULL,
    `weight` INTEGER NOT NULL,
    `passed` BOOLEAN NULL,
    `note` VARCHAR(500) NULL,
    `photo_key` VARCHAR(255) NULL,

    INDEX `site_inspection_items_inspection_id_idx`(`inspection_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci;

-- CreateTable
CREATE TABLE `inspection_violations` (
    `id` CHAR(36) NOT NULL,
    `inspection_id` CHAR(36) NOT NULL,
    `site_id` CHAR(36) NOT NULL,
    `description` VARCHAR(1000) NOT NULL,
    `severity` ENUM('minor', 'major', 'critical') NOT NULL DEFAULT 'minor',
    `photo_key` VARCHAR(255) NULL,
    `due_date` DATE NULL,
    `status` ENUM('open', 'fixed', 'verified') NOT NULL DEFAULT 'open',
    `fix_note` VARCHAR(1000) NULL,
    `fixed_by` CHAR(36) NULL,
    `fixed_at` DATETIME(3) NULL,
    `verified_by` CHAR(36) NULL,
    `verified_at` DATETIME(3) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `inspection_violations_site_id_status_idx`(`site_id`, `status`),
    INDEX `inspection_violations_status_due_date_idx`(`status`, `due_date`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci;

-- AddForeignKey
ALTER TABLE `site_inspections` ADD CONSTRAINT `site_inspections_site_id_fkey` FOREIGN KEY (`site_id`) REFERENCES `sites`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `site_inspection_items` ADD CONSTRAINT `site_inspection_items_inspection_id_fkey` FOREIGN KEY (`inspection_id`) REFERENCES `site_inspections`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `inspection_violations` ADD CONSTRAINT `inspection_violations_inspection_id_fkey` FOREIGN KEY (`inspection_id`) REFERENCES `site_inspections`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

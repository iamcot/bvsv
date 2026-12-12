-- CreateTable
CREATE TABLE `shift_handovers` (
    `id` CHAR(36) NOT NULL,
    `site_id` CHAR(36) NOT NULL,
    `post_id` CHAR(36) NULL,
    `work_date` DATE NOT NULL,
    `from_shift_template_id` CHAR(36) NOT NULL,
    `to_shift_template_id` CHAR(36) NOT NULL,
    `headcount_out` INTEGER NOT NULL,
    `headcount_in` INTEGER NOT NULL,
    `equipment_note` VARCHAR(1000) NULL,
    `incident_note` VARCHAR(1000) NULL,
    `summary` VARCHAR(1000) NULL,
    `status` ENUM('draft', 'confirmed') NOT NULL DEFAULT 'draft',
    `created_by` CHAR(36) NOT NULL,
    `confirmed_by` CHAR(36) NULL,
    `confirmed_at` DATETIME(3) NULL,
    `reminded_at` DATETIME(3) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `shift_handovers_site_id_work_date_idx`(`site_id`, `work_date`),
    INDEX `shift_handovers_status_created_at_idx`(`status`, `created_at`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci;

-- AddForeignKey
ALTER TABLE `shift_handovers` ADD CONSTRAINT `shift_handovers_site_id_fkey` FOREIGN KEY (`site_id`) REFERENCES `sites`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `shift_handovers` ADD CONSTRAINT `shift_handovers_post_id_fkey` FOREIGN KEY (`post_id`) REFERENCES `posts`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `shift_handovers` ADD CONSTRAINT `shift_handovers_from_shift_template_id_fkey` FOREIGN KEY (`from_shift_template_id`) REFERENCES `shift_templates`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `shift_handovers` ADD CONSTRAINT `shift_handovers_to_shift_template_id_fkey` FOREIGN KEY (`to_shift_template_id`) REFERENCES `shift_templates`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- Yêu cầu thay ca (D11): theo dõi ca vắng người tới khi người thay chấm vào.
CREATE TABLE `shift_replacements` (
    `id` CHAR(36) NOT NULL,
    `roster_entry_id` CHAR(36) NOT NULL,
    `site_id` CHAR(36) NOT NULL,
    `work_date` DATE NOT NULL,
    `shift_template_id` CHAR(36) NOT NULL,
    `absent_employee_id` CHAR(36) NOT NULL,
    `reason` VARCHAR(16) NOT NULL,
    `source` ENUM('leave_request', 'no_show', 'manual') NOT NULL DEFAULT 'manual',
    `status` ENUM('open', 'proposed', 'confirmed', 'covered', 'unfilled', 'cancelled') NOT NULL DEFAULT 'open',
    `replacement_employee_id` CHAR(36) NULL,
    `dispatch_id` CHAR(36) NULL,
    `deadline_at` DATETIME(3) NOT NULL,
    `note` VARCHAR(255) NULL,
    `created_by` CHAR(36) NULL,
    `confirmed_by` CHAR(36) NULL,
    `covered_at` DATETIME(3) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `shift_replacements_roster_entry_id_key`(`roster_entry_id`),
    INDEX `shift_replacements_status_deadline_at_idx`(`status`, `deadline_at`),
    INDEX `shift_replacements_site_id_work_date_idx`(`site_id`, `work_date`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci;

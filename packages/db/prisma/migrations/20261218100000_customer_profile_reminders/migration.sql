-- Hồ sơ khách hàng (ngày sinh người đại diện) và nhắc việc chung.
CREATE TABLE `customer_profiles` (
    `customer_id` CHAR(36) NOT NULL,
    `birthday_of` VARCHAR(191) NULL,
    `birth_day` TINYINT NULL,
    `birth_month` TINYINT NULL,
    `birth_year` SMALLINT NULL,
    `note` VARCHAR(1000) NULL,
    `updated_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_by` CHAR(36) NULL,

    PRIMARY KEY (`customer_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci;

CREATE TABLE `reminders` (
    `id` CHAR(36) NOT NULL,
    `subject_type` VARCHAR(24) NULL,
    `subject_id` CHAR(36) NULL,
    `kind` VARCHAR(24) NOT NULL DEFAULT 'custom',
    `title` VARCHAR(191) NOT NULL,
    `note` VARCHAR(500) NULL,
    `event_date` DATE NOT NULL,
    `event_time` VARCHAR(5) NOT NULL DEFAULT '08:00',
    `repeat` ENUM('none', 'yearly') NOT NULL DEFAULT 'none',
    `lead_days` INTEGER NOT NULL DEFAULT 0,
    `lead_hours` INTEGER NOT NULL DEFAULT 0,
    `notify_defaults` BOOLEAN NOT NULL DEFAULT true,
    `recipient_ids` JSON NOT NULL,
    `is_active` BOOLEAN NOT NULL DEFAULT true,
    `created_by` CHAR(36) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `reminders_subject_type_subject_id_idx`(`subject_type`, `subject_id`),
    INDEX `reminders_is_active_idx`(`is_active`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci;

CREATE TABLE `reminder_runs` (
    `id` CHAR(36) NOT NULL,
    `reminder_id` CHAR(36) NOT NULL,
    `occurrence` DATE NOT NULL,
    `sent_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `recipients` INTEGER NOT NULL DEFAULT 0,

    UNIQUE INDEX `reminder_runs_reminder_id_occurrence_key`(`reminder_id`, `occurrence`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci;

ALTER TABLE `customer_profiles` ADD CONSTRAINT `customer_profiles_customer_id_fkey` FOREIGN KEY (`customer_id`) REFERENCES `customers`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE `reminder_runs` ADD CONSTRAINT `reminder_runs_reminder_id_fkey` FOREIGN KEY (`reminder_id`) REFERENCES `reminders`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

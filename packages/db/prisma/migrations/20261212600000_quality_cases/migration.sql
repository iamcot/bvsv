CREATE TABLE `customer_complaints` (
    `id` CHAR(36) NOT NULL,
    `site_id` CHAR(36) NOT NULL,
    `received_on` DATE NOT NULL,
    `reporter` VARCHAR(100) NULL,
    `content` VARCHAR(2000) NOT NULL,
    `severity` ENUM('minor', 'major', 'critical') NOT NULL DEFAULT 'minor',
    `status` ENUM('open', 'handling', 'closed') NOT NULL DEFAULT 'open',
    `handling_note` VARCHAR(1000) NULL,
    `resolution` VARCHAR(1000) NULL,
    `created_by` CHAR(36) NOT NULL,
    `closed_by` CHAR(36) NULL,
    `closed_at` DATETIME(3) NULL,
    `reminded_at` DATETIME(3) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `customer_complaints_site_id_received_on_idx`(`site_id`, `received_on`),
    INDEX `customer_complaints_status_created_at_idx`(`status`, `created_at`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci;

-- CreateTable
CREATE TABLE `security_incidents` (
    `id` CHAR(36) NOT NULL,
    `site_id` CHAR(36) NOT NULL,
    `occurred_at` DATETIME(3) NOT NULL,
    `category` ENUM('theft', 'fire', 'intrusion', 'fight', 'accident', 'property_damage', 'other') NOT NULL,
    `severity` ENUM('minor', 'major', 'critical') NOT NULL DEFAULT 'minor',
    `description` VARCHAR(2000) NOT NULL,
    `action` VARCHAR(1000) NULL,
    `status` ENUM('open', 'handling', 'closed') NOT NULL DEFAULT 'open',
    `resolution` VARCHAR(1000) NULL,
    `created_by` CHAR(36) NOT NULL,
    `closed_by` CHAR(36) NULL,
    `closed_at` DATETIME(3) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `security_incidents_site_id_occurred_at_idx`(`site_id`, `occurred_at`),
    INDEX `security_incidents_status_occurred_at_idx`(`status`, `occurred_at`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci;

-- CreateTable
CREATE TABLE `commendations` (
    `id` CHAR(36) NOT NULL,
    `site_id` CHAR(36) NOT NULL,
    `employee_id` CHAR(36) NULL,
    `awarded_on` DATE NOT NULL,
    `title` VARCHAR(200) NOT NULL,
    `reason` VARCHAR(1000) NULL,
    `amount` BIGINT NULL,
    `created_by` CHAR(36) NOT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `commendations_site_id_awarded_on_idx`(`site_id`, `awarded_on`),
    INDEX `commendations_employee_id_idx`(`employee_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci;

-- AddForeignKey
ALTER TABLE `customer_complaints` ADD CONSTRAINT `customer_complaints_site_id_fkey` FOREIGN KEY (`site_id`) REFERENCES `sites`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `security_incidents` ADD CONSTRAINT `security_incidents_site_id_fkey` FOREIGN KEY (`site_id`) REFERENCES `sites`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `commendations` ADD CONSTRAINT `commendations_site_id_fkey` FOREIGN KEY (`site_id`) REFERENCES `sites`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `commendations` ADD CONSTRAINT `commendations_employee_id_fkey` FOREIGN KEY (`employee_id`) REFERENCES `employees`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;


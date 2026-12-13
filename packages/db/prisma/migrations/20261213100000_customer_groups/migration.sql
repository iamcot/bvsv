-- Nhóm khách hàng: cấp trên cùng của cây Nhóm > Khách hàng > Chi nhánh > Mục tiêu.
CREATE TABLE `customer_groups` (
    `id` CHAR(36) NOT NULL,
    `name` VARCHAR(191) NOT NULL,
    `sort` INTEGER NOT NULL DEFAULT 0,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `customer_groups_name_key`(`name`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci;

ALTER TABLE `customers` ADD COLUMN `group_id` CHAR(36) NULL;
CREATE INDEX `customers_group_id_idx` ON `customers`(`group_id`);
ALTER TABLE `customers` ADD CONSTRAINT `customers_group_id_fkey` FOREIGN KEY (`group_id`) REFERENCES `customer_groups`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

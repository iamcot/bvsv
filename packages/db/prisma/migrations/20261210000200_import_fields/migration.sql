-- AlterTable
ALTER TABLE `employees` ADD COLUMN `certificates` JSON NULL;

-- AlterTable
ALTER TABLE `persons` ADD COLUMN `cccd_issued_at` DATE NULL,
    ADD COLUMN `cccd_issued_place` VARCHAR(255) NULL;

-- AlterTable
ALTER TABLE `sites` ADD COLUMN `group_name` VARCHAR(191) NULL,
    ADD COLUMN `planned_guards` INTEGER NULL,
    ADD COLUMN `planned_posts` INTEGER NULL;


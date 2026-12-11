-- AlterTable
ALTER TABLE `persons` ADD COLUMN `education` VARCHAR(50) NULL;

-- AlterTable
ALTER TABLE `dispatches` ADD COLUMN `replaces_employee_id` CHAR(36) NULL;

-- AddForeignKey
ALTER TABLE `dispatches` ADD CONSTRAINT `dispatches_replaces_employee_id_fkey` FOREIGN KEY (`replaces_employee_id`) REFERENCES `employees`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

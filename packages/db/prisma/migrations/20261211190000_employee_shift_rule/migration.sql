-- AlterTable: ca theo hợp đồng/ưu tiên của nhân viên, dùng khi tự xếp ca theo định biên
ALTER TABLE `employees`
    ADD COLUMN `shift_rule` ENUM('any', 'prefer', 'only') NOT NULL DEFAULT 'any',
    ADD COLUMN `preferred_shift_id` CHAR(36) NULL;

-- AddForeignKey
ALTER TABLE `employees` ADD CONSTRAINT `employees_preferred_shift_id_fkey` FOREIGN KEY (`preferred_shift_id`) REFERENCES `shift_templates`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

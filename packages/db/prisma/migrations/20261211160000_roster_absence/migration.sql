-- AlterTable: báo nghỉ / đổi ca trên trang trực ca
ALTER TABLE `roster_entries`
    ADD COLUMN `absence` ENUM('leave', 'absent', 'swapped') NULL,
    ADD COLUMN `absence_note` VARCHAR(255) NULL,
    ADD COLUMN `absence_by` CHAR(36) NULL,
    ADD COLUMN `absence_at` DATETIME(3) NULL;

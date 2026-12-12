-- AlterTable
ALTER TABLE `shift_templates` ADD COLUMN `kind` ENUM('h24', 'day12', 'night12', 'shift8', 'office', 'reinforce', 'escort', 'special') NOT NULL DEFAULT 'special';

-- Backfill đoán theo giờ: ca 24h; ca 12h ngày/đêm; ca 8h. Còn lại giữ `special`.
UPDATE `shift_templates` SET `kind` = 'h24' WHERE `paid_hours` >= 23;
UPDATE `shift_templates` SET `kind` = 'day12' WHERE `kind` = 'special' AND `crosses_midnight` = false AND `paid_hours` BETWEEN 11 AND 13;
UPDATE `shift_templates` SET `kind` = 'night12' WHERE `kind` = 'special' AND `crosses_midnight` = true AND `paid_hours` BETWEEN 11 AND 13;
UPDATE `shift_templates` SET `kind` = 'shift8' WHERE `kind` = 'special' AND `paid_hours` BETWEEN 7 AND 9;

-- Khối nhân sự (bảo vệ / hành chính văn phòng).
ALTER TABLE `employees` ADD COLUMN `division` ENUM('guard', 'office') NOT NULL DEFAULT 'guard' AFTER `kind`;

-- Gán ban đầu theo chức danh: cán bộ nghiệp vụ và phó phòng là khối văn phòng.
UPDATE `employees` SET `division` = 'office' WHERE `title` IN ('Cán bộ nghiệp vụ', 'P.Phòng nghiệp vụ');

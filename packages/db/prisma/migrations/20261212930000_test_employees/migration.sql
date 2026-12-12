-- Nhân viên thử: dữ liệu của người này (chấm công, ca, đơn, điều động, cảnh báo) xóa được một nút, loại khỏi bảng lương.
ALTER TABLE `employees` ADD COLUMN `is_test` BOOLEAN NOT NULL DEFAULT false;

-- Trigger chống xóa lượt chấm công: nới cho mục tiêu thử HOẶC nhân viên thử; còn lại vẫn bị chặn.
DROP TRIGGER IF EXISTS `attendance_events_no_delete`;
CREATE TRIGGER `attendance_events_no_delete` BEFORE DELETE ON `attendance_events`
FOR EACH ROW
IF (SELECT COUNT(*) FROM `sites` WHERE `id` = OLD.`site_id` AND `is_test` = 1) = 0
   AND (SELECT COUNT(*) FROM `employees` WHERE `id` = OLD.`employee_id` AND `is_test` = 1) = 0 THEN
  SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'attendance_events is append-only';
END IF;

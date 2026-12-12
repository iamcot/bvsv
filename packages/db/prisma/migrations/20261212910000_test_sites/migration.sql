-- Mục tiêu thử: mọi dữ liệu phát sinh tại mục tiêu này là dữ liệu thử, loại khỏi báo cáo và xóa được bằng một nút.
ALTER TABLE `sites` ADD COLUMN `is_test` BOOLEAN NOT NULL DEFAULT false;

-- Trigger chống xóa lượt chấm công: chỉ nới cho mục tiêu thử, mọi mục tiêu thật vẫn bị chặn.
DROP TRIGGER IF EXISTS `attendance_events_no_delete`;
CREATE TRIGGER `attendance_events_no_delete` BEFORE DELETE ON `attendance_events`
FOR EACH ROW
IF (SELECT COUNT(*) FROM `sites` WHERE `id` = OLD.`site_id` AND `is_test` = 1) = 0 THEN
  SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'attendance_events is append-only';
END IF;

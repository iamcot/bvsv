-- Lượt chấm là sự kiện bất biến: chặn UPDATE/DELETE ngay ở DB, kể cả khi code ứng dụng có lỗi.
-- Hủy một lượt = thêm sự kiện `void`; sửa công = sự kiện `adjust_*` từ đơn giải trình đã duyệt.
CREATE TRIGGER `attendance_events_no_update` BEFORE UPDATE ON `attendance_events`
FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'attendance_events is append-only';

CREATE TRIGGER `attendance_events_no_delete` BEFORE DELETE ON `attendance_events`
FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'attendance_events is append-only';

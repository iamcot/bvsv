-- Tài khoản đã xóa: giữ dòng để nhật ký và lịch sử chấm công còn tên người thao tác.
ALTER TABLE `users` MODIFY `status` ENUM('active', 'locked', 'deleted') NOT NULL DEFAULT 'active';

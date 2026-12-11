-- AlterTable: đơn xin nghỉ phép / đổi ca dùng chung luồng duyệt với đơn giải trình
ALTER TABLE `correction_requests`
    MODIFY `type` ENUM('forgot_in', 'forgot_out', 'wrong_person', 'dispatch', 'other', 'leave', 'swap') NOT NULL,
    ADD COLUMN `to_date` DATE NULL,
    ADD COLUMN `outcome` JSON NULL;

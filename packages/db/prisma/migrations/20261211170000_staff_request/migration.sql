-- AlterTable: chỉ huy mục tiêu xin người bù (cảnh báo do người dùng tạo)
ALTER TABLE `alerts`
    MODIFY `kind` ENUM('post_gap', 'missing_checkout', 'double_checkin', 'out_of_geofence', 'officer_manual_heavy', 'abandon_suspect', 'staff_request') NOT NULL,
    ADD COLUMN `note` VARCHAR(500) NULL,
    ADD COLUMN `created_by` CHAR(36) NULL;

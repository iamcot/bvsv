-- Cảnh báo chấm mặt không khớp + bảng duyệt lượt chấm mặt đã gắn cờ.
ALTER TABLE `alerts` MODIFY `kind` ENUM('post_gap','missing_checkout','double_checkin','out_of_geofence','officer_manual_heavy','abandon_suspect','staff_request','face_mismatch','face_uncertain') NOT NULL;

CREATE TABLE `face_reviews` (
  `id` CHAR(36) NOT NULL,
  `event_id` CHAR(36) NOT NULL,
  `decision` ENUM('approved','rejected') NOT NULL,
  `reviewer_user_id` CHAR(36) NOT NULL,
  `note` VARCHAR(500) NULL,
  `decided_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  UNIQUE INDEX `face_reviews_event_id_key`(`event_id`),
  PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci;

-- Chấm công cán bộ, nhân viên: nơi làm việc theo đơn vị, lượt tự chấm, ảnh khuôn mặt chờ duyệt.
CREATE TABLE `staff_workplaces` (
  `org_unit_id` CHAR(36) NOT NULL,
  `address` VARCHAR(255) NOT NULL DEFAULT '',
  `lat` DECIMAL(9, 6) NOT NULL,
  `lng` DECIMAL(9, 6) NOT NULL,
  `start_time` CHAR(5) NULL,
  `end_time` CHAR(5) NULL,
  `radius_m` INTEGER NULL,
  `updated_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (`org_unit_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci;

CREATE TABLE `staff_punches` (
  `id` CHAR(36) NOT NULL,
  `employee_id` CHAR(36) NOT NULL,
  `actor_user_id` CHAR(36) NOT NULL,
  `kind` ENUM('in', 'out', 'adjust_in', 'adjust_out', 'void') NOT NULL,
  `method` VARCHAR(8) NOT NULL,
  `server_at` DATETIME(3) NOT NULL,
  `work_date` DATE NOT NULL,
  `lat` DECIMAL(9, 6) NULL,
  `lng` DECIMAL(9, 6) NULL,
  `gps_accuracy_m` DOUBLE NULL,
  `distance_m` INTEGER NULL,
  `radius_m` INTEGER NULL,
  `photo_key` VARCHAR(255) NULL,
  `face_score` DOUBLE NULL,
  `flags` JSON NULL,
  `idempotency_key` VARCHAR(64) NOT NULL,
  UNIQUE INDEX `staff_punches_idempotency_key_key`(`idempotency_key`),
  INDEX `staff_punches_employee_id_work_date_idx`(`employee_id`, `work_date`),
  INDEX `staff_punches_work_date_idx`(`work_date`),
  PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci;

CREATE TABLE `staff_face_requests` (
  `id` CHAR(36) NOT NULL,
  `employee_id` CHAR(36) NOT NULL,
  `photo_key` VARCHAR(255) NOT NULL,
  `embedding_enc` TEXT NOT NULL,
  `model_version` VARCHAR(32) NOT NULL,
  `quality` DOUBLE NULL,
  `status` VARCHAR(12) NOT NULL DEFAULT 'pending',
  `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  `decided_at` DATETIME(3) NULL,
  `decided_by` CHAR(36) NULL,
  INDEX `staff_face_requests_status_created_at_idx`(`status`, `created_at`),
  INDEX `staff_face_requests_employee_id_idx`(`employee_id`),
  PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci;

ALTER TABLE `staff_workplaces`
  ADD CONSTRAINT `staff_workplaces_org_unit_id_fkey` FOREIGN KEY (`org_unit_id`) REFERENCES `org_units`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE `staff_punches`
  ADD CONSTRAINT `staff_punches_employee_id_fkey` FOREIGN KEY (`employee_id`) REFERENCES `employees`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE `staff_face_requests`
  ADD CONSTRAINT `staff_face_requests_employee_id_fkey` FOREIGN KEY (`employee_id`) REFERENCES `employees`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

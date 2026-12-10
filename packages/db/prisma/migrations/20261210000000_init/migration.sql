-- CreateTable
CREATE TABLE `org_units` (
    `id` CHAR(36) NOT NULL,
    `parent_id` CHAR(36) NULL,
    `kind` ENUM('company', 'region', 'branch') NOT NULL,
    `code` VARCHAR(32) NOT NULL,
    `name` VARCHAR(191) NOT NULL,
    `is_active` BOOLEAN NOT NULL DEFAULT true,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    UNIQUE INDEX `org_units_code_key`(`code`),
    INDEX `org_units_parent_id_idx`(`parent_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci;

-- CreateTable
CREATE TABLE `users` (
    `id` CHAR(36) NOT NULL,
    `employee_id` CHAR(36) NULL,
    `username` VARCHAR(64) NOT NULL,
    `full_name` VARCHAR(191) NOT NULL,
    `phone` VARCHAR(20) NULL,
    `password_hash` VARCHAR(255) NOT NULL,
    `status` ENUM('active', 'locked') NOT NULL DEFAULT 'active',
    `failed_logins` INTEGER NOT NULL DEFAULT 0,
    `last_login_at` DATETIME(3) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    UNIQUE INDEX `users_employee_id_key`(`employee_id`),
    UNIQUE INDEX `users_username_key`(`username`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci;

-- CreateTable
CREATE TABLE `sessions` (
    `id` CHAR(64) NOT NULL,
    `user_id` CHAR(36) NOT NULL,
    `device_id` CHAR(36) NULL,
    `expires_at` DATETIME(3) NOT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `sessions_user_id_idx`(`user_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci;

-- CreateTable
CREATE TABLE `roles` (
    `id` CHAR(36) NOT NULL,
    `code` VARCHAR(32) NOT NULL,
    `name` VARCHAR(100) NOT NULL,
    `permissions` JSON NOT NULL,

    UNIQUE INDEX `roles_code_key`(`code`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci;

-- CreateTable
CREATE TABLE `user_roles` (
    `user_id` CHAR(36) NOT NULL,
    `role_id` CHAR(36) NOT NULL,
    `org_unit_id` CHAR(36) NOT NULL,

    PRIMARY KEY (`user_id`, `role_id`, `org_unit_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci;

-- CreateTable
CREATE TABLE `user_sites` (
    `id` CHAR(36) NOT NULL,
    `user_id` CHAR(36) NOT NULL,
    `site_id` CHAR(36) NOT NULL,
    `from_date` DATE NOT NULL,
    `to_date` DATE NULL,

    INDEX `user_sites_user_id_from_date_idx`(`user_id`, `from_date`),
    INDEX `user_sites_site_id_idx`(`site_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci;

-- CreateTable
CREATE TABLE `delegations` (
    `id` CHAR(36) NOT NULL,
    `from_user_id` CHAR(36) NOT NULL,
    `to_user_id` CHAR(36) NOT NULL,
    `from_at` DATETIME(3) NOT NULL,
    `to_at` DATETIME(3) NOT NULL,
    `reason` VARCHAR(255) NULL,
    `approved_by` CHAR(36) NULL,

    INDEX `delegations_to_user_id_from_at_idx`(`to_user_id`, `from_at`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci;

-- CreateTable
CREATE TABLE `devices` (
    `id` CHAR(36) NOT NULL,
    `user_id` CHAR(36) NOT NULL,
    `platform` VARCHAR(16) NOT NULL,
    `model` VARCHAR(100) NULL,
    `push_token` VARCHAR(255) NULL,
    `status` ENUM('pending', 'approved', 'revoked') NOT NULL DEFAULT 'pending',
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `devices_user_id_idx`(`user_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci;

-- CreateTable
CREATE TABLE `persons` (
    `id` CHAR(36) NOT NULL,
    `cccd_enc` VARCHAR(255) NOT NULL,
    `cccd_hash` CHAR(64) NOT NULL,
    `cccd_last4` CHAR(4) NOT NULL,
    `full_name` VARCHAR(191) NOT NULL,
    `dob` DATE NULL,
    `gender` VARCHAR(10) NULL,
    `hometown` VARCHAR(255) NULL,
    `permanent_address_enc` TEXT NULL,
    `phone` VARCHAR(20) NULL,
    `photo_key` VARCHAR(255) NULL,
    `cccd_front_key` VARCHAR(255) NULL,
    `cccd_back_key` VARCHAR(255) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    UNIQUE INDEX `persons_cccd_hash_key`(`cccd_hash`),
    INDEX `persons_full_name_idx`(`full_name`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci;

-- CreateTable
CREATE TABLE `employees` (
    `id` CHAR(36) NOT NULL,
    `person_id` CHAR(36) NOT NULL,
    `code` VARCHAR(32) NOT NULL,
    `org_unit_id` CHAR(36) NOT NULL,
    `title` VARCHAR(100) NULL,
    `kind` ENUM('official', 'probation', 'seasonal') NOT NULL DEFAULT 'official',
    `status` ENUM('active', 'suspended', 'resigned', 'abandoned') NOT NULL DEFAULT 'active',
    `qr_token` VARCHAR(64) NOT NULL,
    `face_status` ENUM('none', 'enrolled', 'disabled') NOT NULL DEFAULT 'none',
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    UNIQUE INDEX `employees_code_key`(`code`),
    UNIQUE INDEX `employees_qr_token_key`(`qr_token`),
    INDEX `employees_person_id_idx`(`person_id`),
    INDEX `employees_org_unit_id_status_idx`(`org_unit_id`, `status`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci;

-- CreateTable
CREATE TABLE `employment_periods` (
    `id` CHAR(36) NOT NULL,
    `employee_id` CHAR(36) NOT NULL,
    `start_date` DATE NOT NULL,
    `end_date` DATE NULL,
    `end_reason` ENUM('resigned', 'abandoned', 'terminated', 'contract_end') NULL,
    `note` VARCHAR(255) NULL,

    INDEX `employment_periods_employee_id_start_date_idx`(`employee_id`, `start_date`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci;

-- CreateTable
CREATE TABLE `assignments` (
    `id` CHAR(36) NOT NULL,
    `employee_id` CHAR(36) NOT NULL,
    `site_id` CHAR(36) NOT NULL,
    `post_id` CHAR(36) NULL,
    `from_date` DATE NOT NULL,
    `to_date` DATE NULL,

    INDEX `assignments_employee_id_from_date_idx`(`employee_id`, `from_date`),
    INDEX `assignments_site_id_idx`(`site_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci;

-- CreateTable
CREATE TABLE `face_templates` (
    `id` CHAR(36) NOT NULL,
    `employee_id` CHAR(36) NOT NULL,
    `embedding_enc` TEXT NOT NULL,
    `model_version` VARCHAR(32) NOT NULL,
    `quality` DOUBLE NULL,
    `ref_photo_key` VARCHAR(255) NULL,
    `consent_doc_key` VARCHAR(255) NULL,
    `enrolled_by` CHAR(36) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `disabled_at` DATETIME(3) NULL,

    INDEX `face_templates_employee_id_idx`(`employee_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci;

-- CreateTable
CREATE TABLE `customers` (
    `id` CHAR(36) NOT NULL,
    `code` VARCHAR(32) NOT NULL,
    `name` VARCHAR(191) NOT NULL,
    `contact` JSON NULL,

    UNIQUE INDEX `customers_code_key`(`code`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci;

-- CreateTable
CREATE TABLE `sites` (
    `id` CHAR(36) NOT NULL,
    `customer_id` CHAR(36) NOT NULL,
    `org_unit_id` CHAR(36) NOT NULL,
    `code` VARCHAR(32) NOT NULL,
    `name` VARCHAR(191) NOT NULL,
    `address` VARCHAR(255) NULL,
    `lat` DECIMAL(9, 6) NULL,
    `lng` DECIMAL(9, 6) NULL,
    `radius_m` INTEGER NOT NULL DEFAULT 150,
    `is_single_guard` BOOLEAN NOT NULL DEFAULT false,
    `is_active` BOOLEAN NOT NULL DEFAULT true,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    UNIQUE INDEX `sites_code_key`(`code`),
    INDEX `sites_org_unit_id_is_active_idx`(`org_unit_id`, `is_active`),
    INDEX `sites_customer_id_idx`(`customer_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci;

-- CreateTable
CREATE TABLE `posts` (
    `id` CHAR(36) NOT NULL,
    `site_id` CHAR(36) NOT NULL,
    `name` VARCHAR(100) NOT NULL,
    `sort` INTEGER NOT NULL DEFAULT 0,

    INDEX `posts_site_id_idx`(`site_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci;

-- CreateTable
CREATE TABLE `shift_templates` (
    `id` CHAR(36) NOT NULL,
    `code` VARCHAR(32) NOT NULL,
    `name` VARCHAR(100) NOT NULL,
    `start_time` CHAR(5) NOT NULL,
    `end_time` CHAR(5) NOT NULL,
    `crosses_midnight` BOOLEAN NOT NULL DEFAULT false,
    `paid_hours` DECIMAL(5, 2) NOT NULL,
    `work_units` DECIMAL(5, 2) NOT NULL,
    `checkin_from` CHAR(5) NOT NULL,
    `checkin_to` CHAR(5) NOT NULL,
    `checkout_from` CHAR(5) NOT NULL,
    `checkout_to` CHAR(5) NOT NULL,
    `lock_after_min` INTEGER NOT NULL DEFAULT 120,
    `is_active` BOOLEAN NOT NULL DEFAULT true,

    UNIQUE INDEX `shift_templates_code_key`(`code`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci;

-- CreateTable
CREATE TABLE `post_requirements` (
    `id` CHAR(36) NOT NULL,
    `post_id` CHAR(36) NOT NULL,
    `shift_template_id` CHAR(36) NOT NULL,
    `weekdays` JSON NOT NULL,
    `headcount` INTEGER NOT NULL,
    `from_date` DATE NOT NULL,
    `to_date` DATE NULL,

    INDEX `post_requirements_post_id_from_date_idx`(`post_id`, `from_date`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci;

-- CreateTable
CREATE TABLE `holidays` (
    `date` DATE NOT NULL,
    `name` VARCHAR(100) NOT NULL,
    `multiplier` DECIMAL(4, 2) NOT NULL DEFAULT 3,

    PRIMARY KEY (`date`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci;

-- CreateTable
CREATE TABLE `roster_entries` (
    `id` CHAR(36) NOT NULL,
    `work_date` DATE NOT NULL,
    `site_id` CHAR(36) NOT NULL,
    `post_id` CHAR(36) NULL,
    `shift_template_id` CHAR(36) NOT NULL,
    `employee_id` CHAR(36) NOT NULL,
    `source` ENUM('plan', 'dispatch', 'swap') NOT NULL DEFAULT 'plan',
    `status` ENUM('planned', 'cancelled') NOT NULL DEFAULT 'planned',

    INDEX `roster_entries_site_id_work_date_idx`(`site_id`, `work_date`),
    UNIQUE INDEX `roster_entries_employee_id_work_date_shift_template_id_key`(`employee_id`, `work_date`, `shift_template_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci;

-- CreateTable
CREATE TABLE `dispatches` (
    `id` CHAR(36) NOT NULL,
    `employee_id` CHAR(36) NOT NULL,
    `from_site_id` CHAR(36) NULL,
    `to_site_id` CHAR(36) NOT NULL,
    `from_at` DATETIME(3) NOT NULL,
    `to_at` DATETIME(3) NOT NULL,
    `reason` VARCHAR(255) NULL,
    `status` ENUM('draft', 'active', 'cancelled') NOT NULL DEFAULT 'draft',
    `requested_by` CHAR(36) NOT NULL,
    `confirmed_by` CHAR(36) NULL,
    `roster_entry_id` CHAR(36) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `dispatches_roster_entry_id_key`(`roster_entry_id`),
    INDEX `dispatches_employee_id_from_at_idx`(`employee_id`, `from_at`),
    INDEX `dispatches_to_site_id_from_at_idx`(`to_site_id`, `from_at`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci;

-- CreateTable
CREATE TABLE `attendance_events` (
    `id` CHAR(36) NOT NULL,
    `employee_id` CHAR(36) NOT NULL,
    `site_id` CHAR(36) NOT NULL,
    `post_id` CHAR(36) NULL,
    `roster_entry_id` CHAR(36) NULL,
    `kind` ENUM('in', 'out', 'adjust_in', 'adjust_out', 'void') NOT NULL,
    `method` ENUM('face', 'qr', 'manual', 'remote', 'adjust') NOT NULL,
    `server_at` DATETIME(3) NOT NULL,
    `device_at` DATETIME(3) NULL,
    `device_monotonic_ms` BIGINT NULL,
    `offline` BOOLEAN NOT NULL DEFAULT false,
    `actor_user_id` CHAR(36) NOT NULL,
    `device_id` CHAR(36) NULL,
    `lat` DECIMAL(9, 6) NULL,
    `lng` DECIMAL(9, 6) NULL,
    `gps_accuracy_m` DOUBLE NULL,
    `mock_location` BOOLEAN NOT NULL DEFAULT false,
    `photo_key` VARCHAR(255) NULL,
    `face_score` DOUBLE NULL,
    `liveness_score` DOUBLE NULL,
    `note` VARCHAR(500) NULL,
    `request_id` CHAR(36) NULL,
    `voids_event_id` CHAR(36) NULL,
    `flags` JSON NULL,
    `idempotency_key` VARCHAR(64) NOT NULL,

    UNIQUE INDEX `attendance_events_idempotency_key_key`(`idempotency_key`),
    INDEX `attendance_events_employee_id_server_at_idx`(`employee_id`, `server_at`),
    INDEX `attendance_events_site_id_server_at_idx`(`site_id`, `server_at`),
    INDEX `attendance_events_request_id_idx`(`request_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci;

-- CreateTable
CREATE TABLE `attendance_days` (
    `id` CHAR(36) NOT NULL,
    `employee_id` CHAR(36) NOT NULL,
    `work_date` DATE NOT NULL,
    `roster_entry_id` CHAR(36) NULL,
    `site_id` CHAR(36) NOT NULL,
    `shift_template_id` CHAR(36) NOT NULL,
    `in_at` DATETIME(3) NULL,
    `out_at` DATETIME(3) NULL,
    `worked_minutes` INTEGER NOT NULL DEFAULT 0,
    `night_minutes` INTEGER NOT NULL DEFAULT 0,
    `late_minutes` INTEGER NOT NULL DEFAULT 0,
    `early_minutes` INTEGER NOT NULL DEFAULT 0,
    `work_units` DECIMAL(5, 2) NOT NULL DEFAULT 0,
    `status` ENUM('ok', 'late', 'missing_in', 'missing_out', 'absent', 'leave', 'holiday') NOT NULL,
    `flags` JSON NULL,
    `locked_at` DATETIME(3) NULL,
    `period_id` CHAR(36) NULL,
    `computed_at` DATETIME(3) NOT NULL,

    INDEX `attendance_days_work_date_site_id_idx`(`work_date`, `site_id`),
    INDEX `attendance_days_period_id_idx`(`period_id`),
    UNIQUE INDEX `attendance_days_employee_id_work_date_shift_template_id_key`(`employee_id`, `work_date`, `shift_template_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci;

-- CreateTable
CREATE TABLE `lock_rules` (
    `id` CHAR(36) NOT NULL,
    `org_unit_id` CHAR(36) NULL,
    `site_id` CHAR(36) NULL,
    `rule` JSON NOT NULL,

    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci;

-- CreateTable
CREATE TABLE `correction_requests` (
    `id` CHAR(36) NOT NULL,
    `code` VARCHAR(20) NOT NULL,
    `employee_id` CHAR(36) NOT NULL,
    `work_date` DATE NOT NULL,
    `roster_entry_id` CHAR(36) NULL,
    `type` ENUM('forgot_in', 'forgot_out', 'wrong_person', 'dispatch', 'other') NOT NULL,
    `proposed` JSON NOT NULL,
    `reason` VARCHAR(1000) NOT NULL,
    `attachments` JSON NULL,
    `status` ENUM('draft', 'pending', 'approved', 'rejected', 'cancelled') NOT NULL DEFAULT 'draft',
    `current_step` INTEGER NOT NULL DEFAULT 0,
    `flow_id` CHAR(36) NULL,
    `created_by` CHAR(36) NOT NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updated_at` DATETIME(3) NOT NULL,

    UNIQUE INDEX `correction_requests_code_key`(`code`),
    INDEX `correction_requests_employee_id_work_date_idx`(`employee_id`, `work_date`),
    INDEX `correction_requests_status_current_step_idx`(`status`, `current_step`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci;

-- CreateTable
CREATE TABLE `approval_flows` (
    `id` CHAR(36) NOT NULL,
    `name` VARCHAR(100) NOT NULL,
    `conditions` JSON NOT NULL,
    `steps` JSON NOT NULL,

    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci;

-- CreateTable
CREATE TABLE `approval_actions` (
    `id` CHAR(36) NOT NULL,
    `request_id` CHAR(36) NOT NULL,
    `step` INTEGER NOT NULL,
    `actor_user_id` CHAR(36) NOT NULL,
    `action` ENUM('approve', 'reject', 'comment') NOT NULL,
    `note` VARCHAR(500) NULL,
    `at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `approval_actions_request_id_idx`(`request_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci;

-- CreateTable
CREATE TABLE `timesheet_periods` (
    `id` CHAR(36) NOT NULL,
    `org_unit_id` CHAR(36) NOT NULL,
    `from_date` DATE NOT NULL,
    `to_date` DATE NOT NULL,
    `status` ENUM('open', 'draft_closed', 'closed') NOT NULL DEFAULT 'open',
    `draft_closed_at` DATETIME(3) NULL,
    `closed_at` DATETIME(3) NULL,
    `closed_by` CHAR(36) NULL,

    UNIQUE INDEX `timesheet_periods_org_unit_id_from_date_key`(`org_unit_id`, `from_date`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci;

-- CreateTable
CREATE TABLE `alerts` (
    `id` CHAR(36) NOT NULL,
    `kind` ENUM('post_gap', 'missing_checkout', 'double_checkin', 'out_of_geofence', 'officer_manual_heavy', 'abandon_suspect') NOT NULL,
    `site_id` CHAR(36) NULL,
    `post_id` CHAR(36) NULL,
    `employee_id` CHAR(36) NULL,
    `work_date` DATE NOT NULL,
    `shift_template_id` CHAR(36) NULL,
    `expected` INTEGER NULL,
    `actual` INTEGER NULL,
    `level` INTEGER NOT NULL DEFAULT 1,
    `status` ENUM('open', 'acknowledged', 'resolved', 'dismissed') NOT NULL DEFAULT 'open',
    `opened_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `ack_by` CHAR(36) NULL,
    `ack_at` DATETIME(3) NULL,
    `resolved_by` CHAR(36) NULL,
    `resolved_at` DATETIME(3) NULL,
    `resolution` JSON NULL,
    `gap_minutes` INTEGER NOT NULL DEFAULT 0,

    INDEX `alerts_status_opened_at_idx`(`status`, `opened_at`),
    UNIQUE INDEX `alerts_kind_site_id_post_id_shift_template_id_work_date_key`(`kind`, `site_id`, `post_id`, `shift_template_id`, `work_date`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci;

-- CreateTable
CREATE TABLE `notifications` (
    `id` CHAR(36) NOT NULL,
    `user_id` CHAR(36) NOT NULL,
    `channel` ENUM('push', 'zalo', 'sms', 'in_app') NOT NULL,
    `payload` JSON NOT NULL,
    `sent_at` DATETIME(3) NULL,
    `delivered_at` DATETIME(3) NULL,
    `read_at` DATETIME(3) NULL,
    `error` VARCHAR(255) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `notifications_user_id_created_at_idx`(`user_id`, `created_at`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci;

-- CreateTable
CREATE TABLE `audit_logs` (
    `id` BIGINT NOT NULL AUTO_INCREMENT,
    `at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `actor_user_id` CHAR(36) NULL,
    `action` VARCHAR(64) NOT NULL,
    `entity` VARCHAR(64) NOT NULL,
    `entity_id` VARCHAR(64) NOT NULL,
    `before` JSON NULL,
    `after` JSON NULL,
    `ip` VARCHAR(64) NULL,
    `device_id` CHAR(36) NULL,
    `prev_hash` CHAR(64) NOT NULL,
    `hash` CHAR(64) NOT NULL,

    INDEX `audit_logs_entity_entity_id_idx`(`entity`, `entity_id`),
    INDEX `audit_logs_actor_user_id_at_idx`(`actor_user_id`, `at`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci;

-- CreateTable
CREATE TABLE `access_logs` (
    `id` BIGINT NOT NULL AUTO_INCREMENT,
    `at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `user_id` CHAR(36) NOT NULL,
    `entity` VARCHAR(64) NOT NULL,
    `entity_id` VARCHAR(64) NOT NULL,
    `field` VARCHAR(64) NOT NULL,

    INDEX `access_logs_entity_entity_id_idx`(`entity`, `entity_id`),
    INDEX `access_logs_user_id_at_idx`(`user_id`, `at`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci;

-- AddForeignKey
ALTER TABLE `org_units` ADD CONSTRAINT `org_units_parent_id_fkey` FOREIGN KEY (`parent_id`) REFERENCES `org_units`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `users` ADD CONSTRAINT `users_employee_id_fkey` FOREIGN KEY (`employee_id`) REFERENCES `employees`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `sessions` ADD CONSTRAINT `sessions_user_id_fkey` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `user_roles` ADD CONSTRAINT `user_roles_user_id_fkey` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `user_roles` ADD CONSTRAINT `user_roles_role_id_fkey` FOREIGN KEY (`role_id`) REFERENCES `roles`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `user_roles` ADD CONSTRAINT `user_roles_org_unit_id_fkey` FOREIGN KEY (`org_unit_id`) REFERENCES `org_units`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `user_sites` ADD CONSTRAINT `user_sites_user_id_fkey` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `user_sites` ADD CONSTRAINT `user_sites_site_id_fkey` FOREIGN KEY (`site_id`) REFERENCES `sites`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `delegations` ADD CONSTRAINT `delegations_from_user_id_fkey` FOREIGN KEY (`from_user_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `delegations` ADD CONSTRAINT `delegations_to_user_id_fkey` FOREIGN KEY (`to_user_id`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `devices` ADD CONSTRAINT `devices_user_id_fkey` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `employees` ADD CONSTRAINT `employees_person_id_fkey` FOREIGN KEY (`person_id`) REFERENCES `persons`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `employees` ADD CONSTRAINT `employees_org_unit_id_fkey` FOREIGN KEY (`org_unit_id`) REFERENCES `org_units`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `employment_periods` ADD CONSTRAINT `employment_periods_employee_id_fkey` FOREIGN KEY (`employee_id`) REFERENCES `employees`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `assignments` ADD CONSTRAINT `assignments_employee_id_fkey` FOREIGN KEY (`employee_id`) REFERENCES `employees`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `assignments` ADD CONSTRAINT `assignments_site_id_fkey` FOREIGN KEY (`site_id`) REFERENCES `sites`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `face_templates` ADD CONSTRAINT `face_templates_employee_id_fkey` FOREIGN KEY (`employee_id`) REFERENCES `employees`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `sites` ADD CONSTRAINT `sites_customer_id_fkey` FOREIGN KEY (`customer_id`) REFERENCES `customers`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `sites` ADD CONSTRAINT `sites_org_unit_id_fkey` FOREIGN KEY (`org_unit_id`) REFERENCES `org_units`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `posts` ADD CONSTRAINT `posts_site_id_fkey` FOREIGN KEY (`site_id`) REFERENCES `sites`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `post_requirements` ADD CONSTRAINT `post_requirements_post_id_fkey` FOREIGN KEY (`post_id`) REFERENCES `posts`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `post_requirements` ADD CONSTRAINT `post_requirements_shift_template_id_fkey` FOREIGN KEY (`shift_template_id`) REFERENCES `shift_templates`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `roster_entries` ADD CONSTRAINT `roster_entries_site_id_fkey` FOREIGN KEY (`site_id`) REFERENCES `sites`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `roster_entries` ADD CONSTRAINT `roster_entries_post_id_fkey` FOREIGN KEY (`post_id`) REFERENCES `posts`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `roster_entries` ADD CONSTRAINT `roster_entries_shift_template_id_fkey` FOREIGN KEY (`shift_template_id`) REFERENCES `shift_templates`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `roster_entries` ADD CONSTRAINT `roster_entries_employee_id_fkey` FOREIGN KEY (`employee_id`) REFERENCES `employees`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `dispatches` ADD CONSTRAINT `dispatches_employee_id_fkey` FOREIGN KEY (`employee_id`) REFERENCES `employees`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `dispatches` ADD CONSTRAINT `dispatches_from_site_id_fkey` FOREIGN KEY (`from_site_id`) REFERENCES `sites`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `dispatches` ADD CONSTRAINT `dispatches_to_site_id_fkey` FOREIGN KEY (`to_site_id`) REFERENCES `sites`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `dispatches` ADD CONSTRAINT `dispatches_roster_entry_id_fkey` FOREIGN KEY (`roster_entry_id`) REFERENCES `roster_entries`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `attendance_events` ADD CONSTRAINT `attendance_events_employee_id_fkey` FOREIGN KEY (`employee_id`) REFERENCES `employees`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `attendance_events` ADD CONSTRAINT `attendance_events_site_id_fkey` FOREIGN KEY (`site_id`) REFERENCES `sites`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `attendance_events` ADD CONSTRAINT `attendance_events_post_id_fkey` FOREIGN KEY (`post_id`) REFERENCES `posts`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `attendance_events` ADD CONSTRAINT `attendance_events_roster_entry_id_fkey` FOREIGN KEY (`roster_entry_id`) REFERENCES `roster_entries`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `attendance_events` ADD CONSTRAINT `attendance_events_device_id_fkey` FOREIGN KEY (`device_id`) REFERENCES `devices`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `attendance_events` ADD CONSTRAINT `attendance_events_request_id_fkey` FOREIGN KEY (`request_id`) REFERENCES `correction_requests`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `attendance_days` ADD CONSTRAINT `attendance_days_employee_id_fkey` FOREIGN KEY (`employee_id`) REFERENCES `employees`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `attendance_days` ADD CONSTRAINT `attendance_days_site_id_fkey` FOREIGN KEY (`site_id`) REFERENCES `sites`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `attendance_days` ADD CONSTRAINT `attendance_days_shift_template_id_fkey` FOREIGN KEY (`shift_template_id`) REFERENCES `shift_templates`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `attendance_days` ADD CONSTRAINT `attendance_days_roster_entry_id_fkey` FOREIGN KEY (`roster_entry_id`) REFERENCES `roster_entries`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `attendance_days` ADD CONSTRAINT `attendance_days_period_id_fkey` FOREIGN KEY (`period_id`) REFERENCES `timesheet_periods`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `lock_rules` ADD CONSTRAINT `lock_rules_site_id_fkey` FOREIGN KEY (`site_id`) REFERENCES `sites`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `correction_requests` ADD CONSTRAINT `correction_requests_employee_id_fkey` FOREIGN KEY (`employee_id`) REFERENCES `employees`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `correction_requests` ADD CONSTRAINT `correction_requests_flow_id_fkey` FOREIGN KEY (`flow_id`) REFERENCES `approval_flows`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `approval_actions` ADD CONSTRAINT `approval_actions_request_id_fkey` FOREIGN KEY (`request_id`) REFERENCES `correction_requests`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `alerts` ADD CONSTRAINT `alerts_site_id_fkey` FOREIGN KEY (`site_id`) REFERENCES `sites`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `alerts` ADD CONSTRAINT `alerts_post_id_fkey` FOREIGN KEY (`post_id`) REFERENCES `posts`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `alerts` ADD CONSTRAINT `alerts_employee_id_fkey` FOREIGN KEY (`employee_id`) REFERENCES `employees`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `notifications` ADD CONSTRAINT `notifications_user_id_fkey` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `audit_logs` ADD CONSTRAINT `audit_logs_actor_user_id_fkey` FOREIGN KEY (`actor_user_id`) REFERENCES `users`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;


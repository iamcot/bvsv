-- Khóa sổ dữ liệu: lịch sử đặt mốc và yêu cầu mở khóa. Mốc hiện tại nằm ở settings.book_lock.
CREATE TABLE `book_lock_history` (
    `id` CHAR(36) NOT NULL,
    `action` ENUM('lock', 'lower', 'clear') NOT NULL,
    `previous_date` DATE NULL,
    `lock_date` DATE NULL,
    `note` VARCHAR(500) NULL,
    `actor_user_id` CHAR(36) NOT NULL,
    `at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `book_lock_history_at_idx`(`at`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci;

CREATE TABLE `book_unlock_requests` (
    `id` CHAR(36) NOT NULL,
    `code` VARCHAR(20) NOT NULL,
    `requester_id` CHAR(36) NOT NULL,
    `domains` JSON NOT NULL,
    `from_date` DATE NOT NULL,
    `to_date` DATE NOT NULL,
    `reason` VARCHAR(1000) NOT NULL,
    `hours` INTEGER NOT NULL,
    `status` ENUM('pending', 'approved', 'rejected', 'cancelled', 'revoked') NOT NULL DEFAULT 'pending',
    `decided_by` CHAR(36) NULL,
    `decided_at` DATETIME(3) NULL,
    `decision_note` VARCHAR(500) NULL,
    `expires_at` DATETIME(3) NULL,
    `created_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `book_unlock_requests_code_key`(`code`),
    INDEX `book_unlock_requests_status_created_at_idx`(`status`, `created_at`),
    INDEX `book_unlock_requests_requester_id_status_idx`(`requester_id`, `status`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci;

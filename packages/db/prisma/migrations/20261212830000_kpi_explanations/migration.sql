-- CreateTable
CREATE TABLE `kpi_explanations` (
    `id` CHAR(36) NOT NULL,
    `org_unit_id` CHAR(36) NOT NULL,
    `month` CHAR(7) NOT NULL,
    `text` VARCHAR(2000) NOT NULL,
    `updated_by` CHAR(36) NULL,
    `updated_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `kpi_explanations_org_unit_id_month_key`(`org_unit_id`, `month`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci;

-- AddForeignKey
ALTER TABLE `kpi_explanations` ADD CONSTRAINT `kpi_explanations_org_unit_id_fkey` FOREIGN KEY (`org_unit_id`) REFERENCES `org_units`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

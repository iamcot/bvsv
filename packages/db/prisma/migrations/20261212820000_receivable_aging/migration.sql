-- AlterTable
ALTER TABLE `receivables` ADD COLUMN `generated_month` CHAR(7) NULL;

-- CreateIndex
CREATE UNIQUE INDEX `receivables_contract_id_generated_month_key` ON `receivables`(`contract_id`, `generated_month`);

-- CreateTable
CREATE TABLE `receivable_notices` (
    `id` CHAR(36) NOT NULL,
    `receivable_id` CHAR(36) NOT NULL,
    `milestone` INTEGER NOT NULL,
    `sent_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `receivable_notices_receivable_id_milestone_key`(`receivable_id`, `milestone`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci;

-- AddForeignKey
ALTER TABLE `receivable_notices` ADD CONSTRAINT `receivable_notices_receivable_id_fkey` FOREIGN KEY (`receivable_id`) REFERENCES `receivables`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

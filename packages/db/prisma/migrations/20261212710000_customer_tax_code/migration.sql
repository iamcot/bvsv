-- AlterTable
ALTER TABLE `customers` ADD COLUMN `tax_code` VARCHAR(20) NULL;

-- CreateIndex
CREATE UNIQUE INDEX `customers_tax_code_key` ON `customers`(`tax_code`);

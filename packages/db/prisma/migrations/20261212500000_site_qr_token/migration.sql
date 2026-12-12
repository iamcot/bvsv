-- AlterTable: thêm cột, điền cho mục tiêu hiện có (băm ngẫu nhiên 64 ký tự hex), rồi đặt NOT NULL + duy nhất.
ALTER TABLE `sites` ADD COLUMN `qr_token` CHAR(64) NULL;
UPDATE `sites` SET `qr_token` = SHA2(CONCAT(UUID(), RAND(), `id`), 256) WHERE `qr_token` IS NULL;
ALTER TABLE `sites` MODIFY `qr_token` CHAR(64) NOT NULL;
CREATE UNIQUE INDEX `sites_qr_token_key` ON `sites`(`qr_token`);

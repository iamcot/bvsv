-- Số người tối thiểu có chứng chỉ PCCC/CNCH còn hạn tại mục tiêu (D10); 0 = không yêu cầu.
ALTER TABLE `sites` ADD COLUMN `min_safety_certified` SMALLINT NOT NULL DEFAULT 0;

-- Dòng hợp đồng tính đủ giờ khi nghiệm thu, không cần xếp ca.
ALTER TABLE `contract_lines` ADD COLUMN `full_by_contract` BOOLEAN NOT NULL DEFAULT false;

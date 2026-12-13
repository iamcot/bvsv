-- Nhóm dịch vụ của hợp đồng: mặc định bảo vệ cho mọi hợp đồng hiện có.
ALTER TABLE `contracts` ADD COLUMN `service_group` ENUM('security', 'cleaning', 'manpower') NOT NULL DEFAULT 'security' AFTER `owner_user_id`;

-- DV001..DV003 (bảo vệ / vệ sinh / nhân lực) là nhóm dịch vụ, không phải vị trí: bỏ khỏi danh mục vị trí nếu chưa dòng hợp đồng nào dùng.
DELETE FROM `service_types`
WHERE `code` IN ('DV001', 'DV002', 'DV003')
  AND NOT EXISTS (SELECT 1 FROM `contract_lines` cl WHERE cl.`service_type_id` = `service_types`.`id`);

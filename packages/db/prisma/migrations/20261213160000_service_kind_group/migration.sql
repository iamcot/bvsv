-- service_types gồm nhóm dịch vụ (group) và vị trí (position); hợp đồng trỏ tới nhóm dịch vụ.
ALTER TABLE `service_types` ADD COLUMN `kind` ENUM('group', 'position') NOT NULL DEFAULT 'position';

-- Khôi phục DV001..DV003 nếu migration trước đã xóa (chỉ xóa khi chưa dòng nào dùng), rồi đánh dấu là nhóm.
INSERT INTO `service_types` (`id`, `code`, `name`, `hours_per_day`, `schedule`, `is_active`)
SELECT UUID(), v.code, v.name, 8, 'all_days', 1
FROM (SELECT 'DV001' AS code, 'Cung cấp dịch vụ bảo vệ' AS name
      UNION ALL SELECT 'DV002', 'Cung cấp dịch vụ vệ sinh'
      UNION ALL SELECT 'DV003', 'Cung cấp nguồn nhân lực') v
WHERE NOT EXISTS (SELECT 1 FROM `service_types` s WHERE s.`code` = v.code);
UPDATE `service_types` SET `kind` = 'group' WHERE `code` IN ('DV001', 'DV002', 'DV003');

-- Mọi hợp đồng hiện có mặc định "Bảo vệ" (DV001).
ALTER TABLE `contracts` ADD COLUMN `service_group_id` CHAR(36) NULL AFTER `owner_user_id`;
UPDATE `contracts` SET `service_group_id` = (SELECT `id` FROM `service_types` WHERE `code` = 'DV001' LIMIT 1);
ALTER TABLE `contracts` ADD CONSTRAINT `contracts_service_group_id_fkey` FOREIGN KEY (`service_group_id`) REFERENCES `service_types`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE `contracts` DROP COLUMN `service_group`;

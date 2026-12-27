-- Sửa dữ liệu một lần: VT01 được đổi tên trước khi có tính năng tự đổi theo, nên dòng hợp đồng nháp
-- còn tên cũ. Chỉ đụng hợp đồng nháp và đúng tên cũ đó; từ nay đổi tên trong danh mục tự lan sang nháp.
UPDATE `contract_lines` l
JOIN `contracts` c ON c.`id` = l.`contract_id`
JOIN `service_types` s ON s.`id` = l.`service_type_id`
SET l.`position_name` = s.`name`
WHERE c.`status` = 'draft'
  AND s.`code` = 'VT01'
  AND l.`position_name` = '12/24/7 Tất cả các ngày trong tuần (TSCN)';

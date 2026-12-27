-- Cho phép (mặc định) hoặc chặn cán bộ tự chấm công khi ở ngoài cự ly, theo nơi làm việc của đơn vị.
ALTER TABLE `staff_workplaces` ADD COLUMN `allow_outside` BOOLEAN NOT NULL DEFAULT true;

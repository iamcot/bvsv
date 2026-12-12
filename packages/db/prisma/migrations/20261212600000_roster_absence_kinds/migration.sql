-- AlterTable
ALTER TABLE `roster_entries` MODIFY `absence` ENUM('leave', 'absent', 'swapped', 'sick', 'unpaid', 'training') NULL;

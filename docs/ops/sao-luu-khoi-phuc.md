# Sao lưu và khôi phục (D7, P0-11)

Chạy trên iMac demo và máy chủ thuê tại VN: MySQL cài native, **không Docker**. Script nằm ở `scripts/`.

## Sao lưu

- `scripts/backup.sh [--tag <tên>]`: `mysqldump --single-transaction` (không khóa bảng), nén gzip, thêm `.files.tar.gz` ảnh chấm công/hồ sơ khi `STORAGE_DRIVER=local`. Mỗi lượt ghi một `*.manifest.json` (ok/failed, kích thước, SHA-256). Lượt lỗi cũng có manifest để màn admin hiện cảnh báo.
- **Lịch đêm**: app pm2 `bvsv-backup` (`ecosystem.config.cjs`, cron `30 2 * * *` giờ máy). Chạy một lần khi đăng ký lần đầu.
- **Trước khi cập nhật**: `scripts/update.sh` chạy `backup.sh --tag pre-update` trước `db:deploy`; lỗi thì dừng. Bỏ qua có chủ ý: `SKIP_BACKUP=1 bash scripts/update.sh`.
- Biến `.env` (tùy chọn): `BACKUP_DIR` (mặc định `data/backups`), `BACKUP_KEEP_DAYS` (14; luôn giữ 3 bản mới nhất), `BACKUP_MIRROR_DIR` (chép thêm sang đĩa/NAS khác: **nên bật**, vì cùng đĩa với DB thì hỏng đĩa là mất cả hai).
- **Đẩy lên S3** (tùy chọn, sau khi sao lưu xong, lỗi không ảnh hưởng bản cục bộ): `BACKUP_S3_*`, xem [sao-luu-s3.md](sao-luu-s3.md).
- Ảnh ở S3 (`STORAGE_DRIVER=s3`): script chỉ lưu DB; bật versioning/replication ở nhà cung cấp.
- Dữ liệu sinh trắc học nằm trong bản sao lưu: giữ trên máy chủ tại VN, đặt quyền thư mục `data/backups` chỉ cho user chạy pm2, không đẩy ra dịch vụ ngoài VN (S3 sao lưu phải đặt tại VN, nên bật mã hóa phía client).

## Xem trên web

Quản trị hệ thống → **Sao lưu dữ liệu** (quyền `backup.manage`, chỉ admin): tình trạng (cảnh báo khi quá 30 giờ chưa có bản thành công), lịch sử, nút **Sao lưu ngay**, nút **Kiểm tra** (so SHA-256 và đọc hết file nén). Khôi phục không làm trên web, vì ghi đè dữ liệu cần người có quyền trên máy chủ.

## Khôi phục

1. **Khôi phục thử** (an toàn, định kỳ nên làm, vd. hằng tháng):
   `bash scripts/restore.sh bvsv-20261212-023000-scheduled --test --drop`
   Nạp vào DB phụ `<db>_restore_test`, in số dòng các bảng chính so với DB đang chạy, rồi xóa DB phụ. Cần user MySQL có quyền trên DB đó: `GRANT ALL ON \`bvsv\_restore\_test\`.* TO 'bvsv'@'localhost';`
2. **Khôi phục thật** (ghi đè DB đang chạy):
   `bash scripts/restore.sh <tên> --live [--files]` rồi gõ `KHOI PHUC`.
   Script kiểm SHA-256, sao lưu DB hiện tại (tag `pre-restore`), dừng `bvsv-api`/`bvsv-worker`, nạp dump, bật lại. `--files` giải nén ảnh. Bản sao lưu cũ hơn code thì chạy `bash scripts/update.sh` để áp migration còn thiếu. Phiên đăng nhập và cache phạm vi (Redis) tự hết hạn trong 5 phút.
3. Máy mới: cài MySQL 8.4, tạo DB và user, điền `.env`, chép file `.sql.gz` vào `BACKUP_DIR`, chạy lệnh trên.

Đã kiểm trên MariaDB: backup, `--test`, `--live --files`, lượt lỗi (sai mật khẩu → manifest `failed`, không để lại khóa). Chưa chạy trên MySQL 8.4 thật của iMac: lần đầu nên chạy `--test` ngay sau khi cập nhật.

## Phạm vi dữ liệu và xuất Excel (D7)

- `/quan-tri/pham-vi` (quyền `users.read`): từng tài khoản thấy bao nhiêu đơn vị/mục tiêu/nhân sự, nguồn quyền (vai trò, mục tiêu giao riêng, ủy quyền), và chiều ngược lại "ai thấy mục tiêu/đơn vị này". Tính bằng chính `resolveScope` mà API dùng, nên khớp thực tế.
- `/quan-tri/nhap-excel`: thêm phần **xuất** nhân sự, mục tiêu, khách hàng, cây tổ chức, hợp đồng, tài khoản. Mỗi danh mục cần quyền đọc tương ứng, dữ liệu lọc theo phạm vi, CCCD chỉ 4 số cuối, không xuất mật khẩu/ảnh/địa chỉ thường trú; ô bắt đầu bằng `= + - @` được rào để không thành công thức; ghi nhật ký `data.export`. Nhập Excel vẫn là nhân viên, khách hàng, hợp đồng như trước.

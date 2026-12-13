# Đẩy sao lưu lên S3

Sau mỗi lượt `scripts/backup.sh` (đêm 02:30, thủ công, trước cập nhật), nếu bật, bản sao lưu được đẩy lên một bucket S3-compatible. Bản cục bộ luôn có trước; **lỗi S3 không làm hỏng bản cục bộ**: lượt vẫn `ok`, manifest ghi `s3.status = failed` kèm lý do, log in ra stderr (`pm2 logs bvsv-backup`), và màn **Quản trị > Sao lưu dữ liệu** chuyển sang "Lượt gần nhất lỗi" (cảnh báo vàng) cho đến khi một lượt đẩy thành công.

## Cấu hình (mặc định: không cần làm gì thêm)

Khi `STORAGE_DRIVER=s3`, sao lưu **tự đẩy lên cùng bucket và khóa `S3_*` của kho ảnh**, vào thư mục `<S3_PREFIX>backup/` (mặc định `bvsv/backup/`). Không cần khai báo gì khác; chỉ cần khóa có quyền ghi/xóa trong thư mục đó. Nếu ảnh đang ở đĩa (`local`) mà vẫn muốn đẩy sao lưu: điền `S3_*` rồi đặt `BACKUP_S3_ENABLED=1`.

Biến tùy chọn: `BACKUP_S3_ENABLED=0` (tắt), `BACKUP_S3_KEEP_DAYS` (mặc định 30; luôn giữ 3 bản mới nhất), `BACKUP_S3_PREFIX` (đổi thư mục), `BACKUP_S3_BUCKET/ENDPOINT/REGION/ACCESS_KEY_ID/SECRET_ACCESS_KEY` (bucket riêng), `BACKUP_S3_PATH_STYLE` (mặc định `1`), `BACKUP_S3_ENCRYPT_PASSPHRASE` (mã hóa phía client AES-256-GCM, file thêm `.enc`), `BACKUP_S3_SSE=AES256`.

Bucket nên đặt tại Việt Nam vì bản sao lưu chứa dữ liệu sinh trắc học và CCCD. Sau khi sửa `.env`: `pm2 reload ecosystem.config.cjs --update-env`. Chạy thử: `bash scripts/backup.sh --tag manual`, xem dòng `ĐẨY S3 OK` và cột S3 ở màn Sao lưu dữ liệu.

## Mã hóa phía client

Khuyến nghị bật cho dữ liệu thật. **Mất mật khẩu = mất bản trên S3**, hãy cất mật khẩu ở nơi khác máy chủ. Khôi phục từ S3: tải file `.enc` về, giải mã rồi dùng `restore.sh` như thường (chép file giải mã vào `BACKUP_DIR` với đúng tên gốc, không có `.enc`, kèm `.manifest.json`):

```
BACKUP_S3_ENCRYPT_PASSPHRASE='...' node scripts/backup-upload.mjs --decrypt bvsv-X.sql.gz.enc bvsv-X.sql.gz
```

Manifest cũng được đẩy lên (mã hóa nếu bật) và là file cuối cùng: có manifest trên S3 nghĩa là bản đó đã đẩy đủ.

## Ghi chú vận hành

- Mỗi file gửi một lần bằng `PutObject` (giới hạn 5 GB/file; đủ cho quy mô hiện tại).
- Dữ liệu chưa mã hóa phía client vẫn nằm ở bucket ngoài máy chủ: chỉ dùng nhà cung cấp trong nước và giới hạn quyền truy cập bucket.
- Kiểm tra định kỳ (hằng tháng) bằng cách tải một bản về và chạy `restore.sh --test`.

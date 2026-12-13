# Đẩy sao lưu lên S3

Sau mỗi lượt `scripts/backup.sh` (đêm 02:30, thủ công, trước cập nhật), nếu bật, bản sao lưu được đẩy lên một bucket S3-compatible. Bản cục bộ luôn có trước; **lỗi S3 không làm hỏng bản cục bộ**: lượt vẫn `ok`, manifest ghi `s3.status = failed` kèm lý do, log in ra stderr (`pm2 logs bvsv-backup`), và màn **Quản trị > Sao lưu dữ liệu** chuyển sang "Lượt gần nhất lỗi" (cảnh báo vàng) cho đến khi một lượt đẩy thành công.

## Chọn nhà cung cấp

Bản sao lưu chứa dữ liệu sinh trắc học và CCCD, nên **bucket phải đặt tại Việt Nam** (Viettel IDC S3, VNG Cloud vStorage, FPT Cloud, CMC... hoặc MinIO tự dựng ở VN). Không dùng AWS S3 ngoài VN cho dữ liệu thật. AWS chỉ dùng cho demo dữ liệu giả. Nên tạo bucket + khóa **riêng cho sao lưu**, khóa chỉ cần quyền `PutObject`, `ListBucket`, `DeleteObject` trên prefix sao lưu, và không dùng chung với bucket ảnh.

## Cấu hình `.env`

| Biến                                                         | Ý nghĩa                                                                                 |
| ------------------------------------------------------------ | --------------------------------------------------------------------------------------- |
| `BACKUP_S3_ENABLED`                                          | `1` để bật (mặc định tắt)                                                               |
| `BACKUP_S3_BUCKET`, `BACKUP_S3_ENDPOINT`, `BACKUP_S3_REGION` | bucket; endpoint tùy chỉnh (để trống nếu AWS); region                                   |
| `BACKUP_S3_ACCESS_KEY_ID`, `BACKUP_S3_SECRET_ACCESS_KEY`     | khóa. Để trống thì lấy `S3_*` của kho ảnh (không khuyến nghị)                           |
| `BACKUP_S3_PREFIX`                                           | thư mục trong bucket, mặc định `bvsv-backup/`                                           |
| `BACKUP_S3_KEEP_DAYS`                                        | xóa bản trên S3 cũ hơn N ngày (mặc định 30; luôn giữ 3 bản mới nhất)                    |
| `BACKUP_S3_PATH_STYLE`                                       | `1` (mặc định) cho đa số S3 tự dựng/VN; `0` nếu nhà cung cấp đòi virtual-host           |
| `BACKUP_S3_ENCRYPT_PASSPHRASE`                               | có giá trị thì **mã hóa phía client** AES-256-GCM trước khi gửi (file thêm đuôi `.enc`) |
| `BACKUP_S3_SSE`                                              | `AES256` để thêm mã hóa phía server nếu nhà cung cấp hỗ trợ                             |

Có thể dùng thêm lifecycle rule của nhà cung cấp; script đã tự dọn nên không bắt buộc.

Bật xong chạy thử: `bash scripts/backup.sh --tag manual` (hoặc nút **Sao lưu ngay**), xem dòng `ĐẨY S3 OK` và cột S3 trong màn Sao lưu dữ liệu. Sau khi sửa `.env`: `pm2 reload ecosystem.config.cjs --update-env`.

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

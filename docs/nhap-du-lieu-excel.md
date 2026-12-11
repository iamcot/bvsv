# Nhập dữ liệu từ Excel (P1-13)

Nhập danh sách nhân viên và danh sách khách hàng từ hai file Excel của Sao Vàng. File thật chứa dữ liệu cá nhân: **không commit**, để ngoài git (thư mục `private-data/` đã ignore) và nhập trên máy chạy hệ thống.

## File nhân viên (sheet `DSNV`)

Đọc theo tên cột (không phân biệt dấu/hoa thường, cột đổi chỗ vẫn đọc được): CÔNG TY, CÁN BỘ NGHIỆP VỤ ("Tên - CNx"), CHI NHÁNH (chi nhánh của khách), PHÒNG GIAO DỊCH, CCCD, Ngày cấp, Nơi cấp, HỌ VÀ TÊN, GIỚI TÍNH, NĂM SINH (ngày đầy đủ), SỐ ĐT, ĐỊA CHỈ, NGÀY VÀO, CCNV/PCCC/CCHT, CHỨC VỤ.

- Mã nhân viên theo CCCD: người được nhận diện bằng HMAC của CCCD (`cccd_hash`); CCCD lưu mã hóa AES-256-GCM, chỉ giữ 4 số cuối để hiển thị. Khóa `APP_ENCRYPTION_KEY` trong `.env`.
- Mỗi cặp (CHI NHÁNH, PHÒNG GIAO DỊCH) thành một mục tiêu; nhân viên được điều vào mục tiêu từ NGÀY VÀO.
- Sheet `Tổng hợp` (nếu có: Hệ thống – CBNV – Chi nhánh) gán mục tiêu cho khách hàng (hệ thống, vd. ngân hàng). Không có thì dùng khách `CHUA-PHAN-LOAI`.
- Cán bộ nghiệp vụ: tạo `User` ở trạng thái **khóa**, mật khẩu ngẫu nhiên không ai biết, vai trò `field_officer` ở chi nhánh `CNx` và gắn các mục tiêu phụ trách. Quản trị viên mở khóa và đặt mật khẩu sau.
- Dòng lỗi (thiếu/sai CCCD, CMND 9 số, trùng CCCD) bị bỏ và báo theo số dòng. Lỗi nhẹ (SĐT, ngày) chỉ cảnh báo và bỏ trường đó.

## File khách hàng (báo cáo số lượng bảo vệ)

Bảng STT – Khách hàng – S/L vị trí – S/L bảo vệ – Cán bộ nghiệp vụ – Ghi chú. Dừng ở dòng "Tổng cộng". Số âm bị bỏ kèm cảnh báo. Ghi `planned_posts`/`planned_guards` của mục tiêu mang tên khách.

## Chạy

```bash
pnpm --filter @bvsv/importer build
cd packages/importer
node --env-file=../../.env dist/cli.js employees ../../private-data/nhan-vien.xlsx            # chỉ kiểm tra
node --env-file=../../.env dist/cli.js employees ../../private-data/nhan-vien.xlsx --commit   # ghi DB
node --env-file=../../.env dist/cli.js customers ../../private-data/khach-hang.xlsx --commit
```

Tuỳ chọn: `--region MN` (miền chứa chi nhánh, mặc định MN), `--mapping mapping.json`:

```json
{
  "branches": { "cn9": { "name": "Chi nhánh 9", "regionCode": "MN" } },
  "customerBranches": { "Vietinbank": ["Tiền Giang", "Bến Tre"] }
}
```

`customerBranches`: khách hàng là đối tượng riêng (không thuộc cây tổ chức Sao Vàng). Tạo khách trước, rồi gán các chi nhánh của khách vào; ưu tiên hơn sheet `Tổng hợp`.

Chạy lại nhiều lần an toàn (người theo hash CCCD; mục tiêu, khách, chi nhánh theo mã). Log chỉ in số dòng và loại lỗi, không in dữ liệu cá nhân. Dữ liệu mẫu giả: `pnpm --filter @bvsv/importer fixtures` (ra `packages/importer/fixtures/*.fake.xlsx`).

## Ghi chú

`CNx` lấy từ hậu tố tên cán bộ; mặc định tạo "Chi nhánh CNx" dưới miền `MN` (cả CN8 và CN9 đều ở miền Nam). Đổi tên/miền qua `--mapping`.

## Màn hình web

`/quan-tri/nhap-excel` (mục Hệ thống → Nhập Excel): chọn loại file → **Kiểm tra** (bảng lỗi/cảnh báo theo dòng, không hiện dữ liệu cá nhân) → **Xác nhận ghi**. Route `POST /nhap-excel/upload` chỉ hoạt động khi `IMPORT_ENABLED=1` cho tới khi có đăng nhập thật (P1-01); sau đó đổi sang kiểm quyền `people.write`. Xác nhận ghi gửi lại file và chạy lại toàn bộ kiểm tra phía máy chủ.

Trang Nhân sự và Khách hàng đọc từ DB qua API (`GET /api/people`, `/api/people/units`, `/api/customers`, đều lọc theo phạm vi quyền).

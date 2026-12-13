# Nhập dữ liệu từ Excel (P1-13)

Nhập danh sách nhân viên và danh sách khách hàng từ hai file Excel của Sao Vàng. File thật chứa dữ liệu cá nhân: **không commit**, để ngoài git (thư mục `private-data/` đã ignore) và nhập trên máy chạy hệ thống.

## File nhân viên (sheet `DSNV`)

Đọc theo tên cột (không phân biệt dấu/hoa thường, cột đổi chỗ vẫn đọc được): CÔNG TY, CÁN BỘ NGHIỆP VỤ ("Tên - CNx"), CHI NHÁNH (chi nhánh của khách), PHÒNG GIAO DỊCH, CCCD, Ngày cấp, Nơi cấp, HỌ VÀ TÊN, GIỚI TÍNH, NĂM SINH (ngày đầy đủ), SỐ ĐT, ĐỊA CHỈ, NGÀY VÀO, CCNV/PCCC/CCHT, CHỨC VỤ.

- Mã nhân viên theo CCCD: người được nhận diện bằng HMAC của CCCD (`cccd_hash`); CCCD lưu mã hóa AES-256-GCM, chỉ giữ 4 số cuối để hiển thị. Khóa `APP_ENCRYPTION_KEY` trong `.env`.
- Mỗi cặp (CHI NHÁNH, PHÒNG GIAO DỊCH) thành một mục tiêu; nhân viên được điều vào mục tiêu từ NGÀY VÀO.
- Sheet `Tổng hợp` (nếu có: Hệ thống – CBNV – Chi nhánh) gán mục tiêu cho khách hàng (hệ thống, vd. ngân hàng). Không có thì dùng khách `CHUA-PHAN-LOAI`.
- Cán bộ nghiệp vụ: tạo `User` ở trạng thái **khóa**, mật khẩu ngẫu nhiên không ai biết, vai trò `field_officer` ở chi nhánh `CNx` và gắn các mục tiêu phụ trách. Quản trị viên mở khóa và đặt mật khẩu sau.
- Dòng lỗi (thiếu/sai CCCD, CMND 9 số, trùng CCCD) bị bỏ và báo theo số dòng. Lỗi nhẹ (SĐT, ngày) chỉ cảnh báo và bỏ trường đó.

## File nhân viên bảo vệ (sheet `NVBV`, mẫu nvbv)

Danh sách do cán bộ nghiệp vụ lập (dòng 1 là tiêu đề file, dòng 2 là tiêu đề cột). Cột đọc theo tên, không cần đúng thứ tự: **Khu vực** → chi nhánh của khách; **Mục tiêu** → phòng giao dịch (cặp Khu vực + Mục tiêu thành một mục tiêu); **CBNV** → cán bộ nghiệp vụ (tài khoản khóa như mẫu DSNV; file không có hậu tố "- CNx" nên thuộc miền `--region`); **Họ và tên**, **Ngày sinh**, **CMND/CCCD** (mã nhân viên theo CCCD), **Cấp ngày**, **Nơi cấp**, **ĐỊA CHỈ MỚI** (trống thì lấy **Nơi thường trú cũ**), **Số điện thoại**, **Chức vụ**, **CCHT/CCNV/PCCC** (chứng chỉ ghi chữ), **Bằng cấp/ Trình độ** (→ trình độ văn hóa), **Ngày vào làm**.

Không nhập (chưa có chỗ lưu hoặc không cần): Số Tk, Bank, Tham gia BHXH, Mã số nhân viên (mã riêng của file), Độ tuổi (công thức), QLCC, SYLL, XNHK/LLTP, GKSK, CCCD/CMND (cột đánh dấu có bản scan), Ghi chú, HS có/bổ sung.

Xử lý giá trị lẫn: CCCD 11 số (Excel mất số 0 đầu) thêm 0 và cảnh báo; CMND 9 số, thiếu CCCD hoặc sai độ dài là lỗi (bỏ dòng); CCCD trùng trong file thì chỉ nhập dòng đầu và cảnh báo (người ở nhiều mục tiêu chỉ gắn mục tiêu của dòng đầu); ngày "mm/yyyy", "mm'yyyy" lấy ngày 1; ngày/SĐT hỏng chỉ cảnh báo và bỏ trường đó. Sheet khác (Sheet3, CBNV) bị bỏ qua. Trang web có nút **Tải file mẫu** (dữ liệu giả).

## File khách hàng (báo cáo số lượng bảo vệ)

Đã ẩn khỏi trang Nhập dữ liệu Excel (13/12/2026, chủ dự án không cần nữa); CLI `customers` vẫn chạy được, dữ liệu cũ giữ nguyên.

Bảng STT – Khách hàng – S/L vị trí – S/L bảo vệ – Cán bộ nghiệp vụ – Ghi chú. Dừng ở dòng "Tổng cộng". Số âm bị bỏ kèm cảnh báo. Ghi `planned_posts`/`planned_guards` của mục tiêu mang tên khách.

## Chạy

```bash
pnpm --filter @bvsv/importer build
cd packages/importer
node --env-file=../../.env dist/cli.js employees ../../private-data/nhan-vien.xlsx            # chỉ kiểm tra
node --env-file=../../.env dist/cli.js employees ../../private-data/nhan-vien.xlsx --commit   # ghi DB
node --env-file=../../.env dist/cli.js nvbv ../../private-data/nvbv.xlsx --commit                 # mẫu nvbv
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

`/quan-tri/nhap-excel` (mục Hệ thống → Nhập Excel): chọn loại file → **Kiểm tra** (bảng lỗi/cảnh báo theo dòng, không hiện dữ liệu cá nhân) → **Xác nhận ghi**. Route `POST /nhap-excel/upload` kiểm quyền `people.write` (admin có mọi quyền) bằng access token của người gọi. Xác nhận ghi gửi lại file và chạy lại toàn bộ kiểm tra phía máy chủ.

Trang Nhân sự và Khách hàng đọc từ DB qua API (`GET /api/people`, `/api/people/units`, `/api/customers`, đều lọc theo phạm vi quyền).

## Chuyển hợp đồng từ app cũ (script SQL Server)

Khách chuyển dữ liệu hợp đồng từ app ASP.NET cũ (12/12/2026 nhận được bản script có dữ liệu). Lệnh đọc trực tiếp file `.sql` (UTF-16 của SSMS), không chạy SQL, không cần SQL Server:

```bash
pnpm --filter @bvsv/importer build
cd packages/importer
node --env-file=../../.env dist/cli.js legacy-contracts ../../private-data/script_hddv_saovang_old.sql            # chỉ lập kế hoạch + đối chiếu
node --env-file=../../.env dist/cli.js legacy-contracts ../../private-data/script_hddv_saovang_old.sql --commit   # ghi DB
```

Tùy chọn: `--unit CN8` (đơn vị Sao Vàng phụ trách, mặc định `CN8`, tạo dưới miền `--region MN` nếu chưa có), `--unit-name`. **File script để ngoài git** (`private-data/`, repo công khai).

| Bảng cũ                     | Bảng mới                                 | Ghi chú                                                                                                                                                                                                                      |
| --------------------------- | ---------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `list_HangHoa`              | `service_types`                          | Mã = `MaHangHoa`; số giờ/ngày đọc từ tên ("12/24" → 12, "36/48" → 36, không đọc được → 8); "T2-T6" → chỉ ngày làm việc                                                                                                       |
| `C_KhachHang`               | `customers` + `customer_branches`        | Gom theo ngân hàng (VietinBank, Indovina); mỗi dòng cũ là một chi nhánh khách. Mã khách `he-thong-…` trùng với nhập Excel nhân viên                                                                                          |
| `C_KhachHangMucTieu`        | `sites`                                  | Mã `MT<id cũ>`, thuộc chi nhánh khách và đơn vị `--unit`. Dòng hợp đồng cũ không chọn mục tiêu: dùng mục tiêu duy nhất của chi nhánh, nếu nhiều thì mục tiêu `MT-KH<id>-CHUAGAN` ("Chưa gán mục tiêu") để người dùng sửa sau |
| `C_HopDong` (bỏ `IsDelete`) | `contracts`                              | Bắt đầu = ngày ký; hết hạn = lớn nhất của hợp đồng gốc và các phụ lục; còn hạn → `active`, quá hạn → `expired`. Hoa hồng/tiền khách gửi vào ghi chú                                                                          |
| `C_ChiTietHopDong`          | `contract_lines`                         | Số lượng = số vị trí (`SoLuong`), giá = `DonGia`; hiệu lực đến hết hạn gốc                                                                                                                                                   |
| `C_PhuLuc`                  | `contract_amendments` + `contract_lines` | Mỗi kỳ hiệu lực một phụ lục (số phụ lục cũ, trống thì `PL-yyyy-mm`); kỳ kéo dài hơn hạn hiện có là `extend`. Số lượng âm (giảm quân số) giữ nguyên là dòng âm                                                                |

Không chuyển: nhân sự (đã nhập bằng Excel), thanh toán và khoản chi (chờ C5), tài khoản, tệp đính kèm, lịch sử đăng nhập. Đối chiếu: lệnh so giá trị tháng của từng hợp đồng với lịch thanh toán cũ và in các hợp đồng lệch (dữ liệu cũ nhập hai nơi nên có hợp đồng không khớp; chạy thử trên bản 12/2026: 121/138 hợp đồng khớp từng tháng). Chạy lại an toàn: hợp đồng đã có số thì giữ nguyên.

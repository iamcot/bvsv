# 5. Đặc tả chức năng

Ký hiệu nền tảng: 📱 app mobile (chỉ huy/cán bộ, quản lý theo dõi) · 🖥 web (desktop là chính, responsive cho điện thoại). Mã `F-xx` dùng để tham chiếu từ [09](09-ke-hoach-trien-khai.md).

## M1. Tài khoản, phân quyền, thiết bị

| Mã   | Chức năng                                                                                                    | Nền tảng | Ghi chú / quy tắc                  |
| ---- | ------------------------------------------------------------------------------------------------------------ | -------- | ---------------------------------- |
| F-01 | Đăng nhập bằng SĐT/tên đăng nhập + mật khẩu; quên mật khẩu qua Hành chính đặt lại                            | 📱🖥      | Khóa tạm sau 5 lần sai             |
| F-02 | Vai trò: Lãnh đạo, Trưởng khối/phòng HC, HC chi nhánh, Cán bộ nghiệp vụ, Chỉ huy mục tiêu, Kế toán, Quản trị | 🖥        | Quyền theo module + phạm vi đơn vị. Quản trị xóa được tài khoản (ẩn, giữ lịch sử) |
| F-03 | Giao mục tiêu cho cán bộ/chỉ huy, ủy quyền chấm thay có thời hạn                                             | 🖥        |                                    |
| F-04 | Quản lý thiết bị: tài khoản gắn tối đa 2 thiết bị, thiết bị mới chờ duyệt, thu hồi từ xa                     | 🖥📱      |                                    |
| F-05 | ~~Trạm chấm công đặt cố định tại chốt~~                                                                      | –        | Khách không dùng (10/12/2026)      |

## M2. Cơ cấu tổ chức, khách hàng, mục tiêu

| Mã   | Chức năng                                                                                                                                      | Nền tảng | Ghi chú                         |
| ---- | ---------------------------------------------------------------------------------------------------------------------------------------------- | -------- | ------------------------------- |
| F-10 | Cây đơn vị: Công ty → Văn phòng đại diện miền Bắc/Trung/Nam → Chi nhánh; cán bộ gắn vào chi nhánh                                              | 🖥        |                                 |
| F-11 | Khách hàng, mục tiêu (địa chỉ, tọa độ, bán kính geofence, chọn trên bản đồ), cờ "chốt lẻ"                                                      | 🖥        |                                 |
| F-12 | Vị trí/chốt trong mục tiêu + định biên theo ca, theo thứ trong tuần                                                                            | 🖥        | Cơ sở cho cảnh báo thủng vị trí |
| F-13 | Mẫu ca: giờ vào/ra, qua đêm, số công quy đổi, **khung giờ chấm cài đặt được theo ca** (vd. sáng check-in 6h–8h, chiều 17h–22h), thời điểm khóa | 🖥        | Khung chấm khác khung khóa      |
| F-14 | Lịch ngày lễ                                                                                                                                   | 🖥        |                                 |
| F-15 | Import Excel đơn vị, khách hàng, mục tiêu, vị trí                                                                                              | 🖥        | Có xem trước, báo lỗi từng dòng |

## M3. Hồ sơ nhân sự

| Mã   | Chức năng                                                                                                   | Nền tảng | Ghi chú                        |
| ---- | ----------------------------------------------------------------------------------------------------------- | -------- | ------------------------------ |
| F-20 | Hồ sơ nhân viên định danh theo CCCD, kiểm tra trùng                                                         | 🖥📱      | Che số CCCD theo quyền         |
| F-21 | Đọc CCCD: quét QR trên CCCD gắn chip để điền tự động; dự phòng chụp ảnh 2 mặt + AI đọc                      | 📱🖥      |                                |
| F-22 | Trạng thái: thử việc / chính thức / thời vụ / tạm nghỉ / đã nghỉ / nghỉ ngang; khóa chấm công ngay khi nghỉ | 🖥        |                                |
| F-23 | Tuyển lại (re-hire): nhận diện CCCD cũ, mở giai đoạn làm việc mới, nối thâm niên                            | 🖥        |                                |
| F-24 | Thẻ QR nhân viên: sinh, in hàng loạt (khổ thẻ PVC/nhãn áo), thu hồi/in lại                                  | 🖥        | QR chứa token, không chứa CCCD |
| F-25 | Đăng ký khuôn mặt (3–5 ảnh, kiểm tra chất lượng), lưu văn bản đồng ý                                        | 📱       |                                |
| F-26 | Biên chế cố định tại mục tiêu                                                                               | 🖥        |                                |
| F-27 | Import Excel danh sách nhân viên hiện có                                                                    | 🖥        |                                |

## M4. Phân ca & điều động

| Mã   | Chức năng                                                                                                                                 | Nền tảng | Ghi chú                  |
| ---- | ----------------------------------------------------------------------------------------------------------------------------------------- | -------- | ------------------------ |
| F-30 | Lịch phân ca dạng lưới (nhân viên × ngày) theo mục tiêu; kéo thả, sao chép tuần, mẫu lặp                                                  | 🖥        |                          |
| F-31 | Kiểm tra lịch: thiếu định biên, nhân viên trùng ca, quá giờ làm                                                                           | 🖥        |                          |
| F-32 | Import/export Excel lịch phân ca                                                                                                          | 🖥        |                          |
| F-33 | Lệnh điều động: chọn nhân viên, mục tiêu đến, thời gian → tự mở quyền chấm cho bên nhận                                                   | 🖥📱      |                          |
| F-34 | Điều động đột xuất từ app: chấm người ngoài danh sách của mình, kể cả người đang thuộc mục tiêu/cán bộ khác → sinh lệnh nháp chờ xác nhận | 📱       |                          |
| F-35 | Đổi ca giữa 2 nhân viên                                                                                                                   | 🖥📱      |                          |
| F-36 | Tìm nhân sự theo cấp chỉ huy và khu vực                                                                                                   | 🖥📱      | Khách bổ sung 10/12/2026 |

## M5. Chấm công (app chỉ huy)

| Mã   | Chức năng                                                                                  | Nền tảng | Ghi chú                    |
| ---- | ------------------------------------------------------------------------------------------ | -------- | -------------------------- |
| F-40 | Màn hình ca hiện tại: mục tiêu → vị trí → danh sách bảo vệ có lịch, trạng thái đã/chưa vào | 📱       | Màn hình chính của chỉ huy |
| F-41 | Chấm bằng khuôn mặt (liên tục, nhiều người nối tiếp)                                       | 📱       | < 2 giây/người             |
| F-42 | Chấm bằng QR thẻ, bắt buộc chụp kèm ảnh                                                    | 📱       |                            |
| F-43 | Chọn tay + nhập lý do (giới hạn số lần, gắn cờ)                                            | 📱       | Theo quyền                 |
| F-44 | Chấm hộ từ xa cho chốt lẻ: ghi chú cuộc gọi, đính ảnh nhận ca                              | 📱       | Chỉ mục tiêu "chốt lẻ"     |
| F-45 | Check-out, giao ca (ca 24h: người cũ ra, người mới vào)                                    | 📱       |                            |
| F-46 | Kiểm tra tự động: cửa sổ ca, geofence, chồng ca, trạng thái NV                             | API      | Từ chối ở server           |
| F-47 | Chấm khi mất mạng: lưu hàng đợi, tự đồng bộ, hiển thị số lượt chờ gửi                      | 📱       |                            |
| F-48 | Lịch sử chấm trong ngày của cán bộ                                                         | 📱       |                            |

## M6. Khóa công & đơn giải trình

| Mã   | Chức năng                                                                               | Nền tảng | Ghi chú                       |
| ---- | --------------------------------------------------------------------------------------- | -------- | ----------------------------- |
| F-50 | Khóa tự động theo ca (sau giờ ra + N phút)                                              | API      | Cấu hình theo mẫu ca/mục tiêu |
| F-51 | Đơn giải trình: quên vào/ra, chấm nhầm người, điều động đột xuất, khác; đính kèm ảnh    | 📱🖥      | Hạn lập đơn N ngày            |
| F-52 | Luồng duyệt nhiều cấp cấu hình được; duyệt/từ chối trên app và web, thông báo người lập | 📱🖥      |                               |
| F-53 | Duyệt xong sinh điều chỉnh, tính lại công, ghi audit                                    | API      |                               |
| F-54 | Kỳ công: chốt nháp → rà soát → chốt chính thức; điều chỉnh sau chốt sang kỳ sau         | 🖥        |                               |
| F-55 | Nhật ký vết: xem toàn bộ lịch sử của 1 ngày công (ai chấm, lúc nào, ai duyệt sửa)       | 🖥        |                               |

## M7. Cảnh báo & giám sát trực ca

| Mã   | Chức năng                                                                                                                                         | Nền tảng | Ghi chú                          |
| ---- | ------------------------------------------------------------------------------------------------------------------------------------------------- | -------- | -------------------------------- |
| F-60 | Cảnh báo thủng vị trí theo định biên × ca, leo thang nhiều cấp                                                                                    | 📱🖥      | Push + trong app                 |
| F-61 | Xử lý cảnh báo: nhận, điều người thay (tạo lệnh điều động), đóng kèm lý do                                                                        | 📱🖥      |                                  |
| F-62 | Bảng trực ca realtime: bản đồ/lưới mục tiêu, màu theo tình trạng đủ/thiếu/chưa vào ca                                                             | 🖥📱      | Quản lý theo dõi trên điện thoại |
| F-63 | Cảnh báo phụ: thiếu check-out, check-in 2 nơi, ngoài geofence, cán bộ chấm hộ là chính (tỉ lệ chấm tay/từ xa cao thay vì FaceID), nghi nghỉ ngang | 📱🖥      |                                  |
| F-64 | Kênh dự phòng Zalo ZNS / SMS cho nhân viên hành chính và lãnh đạo quản lý                                                                         | API      | Tùy chọn                         |

## M8. Bảng công & báo cáo

| Mã   | Chức năng                                                                                                                      | Nền tảng | Ghi chú               |
| ---- | ------------------------------------------------------------------------------------------------------------------------------ | -------- | --------------------- |
| F-70 | Bảng công theo nhân viên, chọn kỳ xem (tháng, ngày, từ ngày đến ngày): gộp mọi mục tiêu, công, giờ, giờ đêm, lễ, đi muộn, vắng | 🖥        |                       |
| F-71 | Chi tiết công 1 nhân viên: theo ngày, theo mục tiêu, phương thức chấm                                                          | 🖥📱      |                       |
| F-72 | Báo cáo mục tiêu: giờ phục vụ thực tế vs định biên, phút thủng vị trí (đối soát khách)                                         | 🖥        |                       |
| F-73 | Báo cáo kiểm soát: tỉ lệ chấm FaceID/QR/tay/từ xa theo cán bộ, số đơn giải trình, lượt offline                                 | 🖥        |                       |
| F-74 | Xuất Excel bảng công theo mẫu phần mềm lương/kế toán của khách                                                                 | 🖥        | Mẫu do khách cung cấp |
| F-75 | Tổng quan lãnh đạo: số người đang trực, mục tiêu thiếu người, cảnh báo mở, xu hướng                                            | 🖥📱      |                       |

## M9. Quản trị hệ thống

| Mã   | Chức năng                                                                           | Nền tảng |
| ---- | ----------------------------------------------------------------------------------- | -------- |
| F-80 | Cấu hình quy tắc: cửa sổ chấm, khóa, ngưỡng FaceID, leo thang cảnh báo, hạn lập đơn | 🖥        |
| F-81 | Nhật ký hệ thống, nhật ký truy cập dữ liệu nhạy cảm                                 | 🖥        |
| F-82 | Sao lưu, giám sát sức khỏe hệ thống                                                 | –        |

## Yêu cầu phi chức năng

| Mã   | Yêu cầu                                                                      |
| ---- | ---------------------------------------------------------------------------- |
| N-01 | Chấm FaceID < 2 giây trên 4G với Android tầm trung (≥ 3 GB RAM, Android 10+) |
| N-02 | Cảnh báo thủng vị trí tới điện thoại trong ≤ 2 phút sau mốc                  |
| N-03 | Chịu tải 5.000 nhân viên, 500 mục tiêu, cao điểm giao ca 300 lượt chấm/phút  |
| N-04 | Sẵn sàng 99,5%; app chấm được khi mất mạng tới 24 giờ                        |
| N-05 | Dữ liệu lưu tại Việt Nam, mã hóa dữ liệu nhạy cảm, tuân thủ Luật BVDLCN      |
| N-06 | Giao diện tiếng Việt, chữ to, thao tác chấm ≤ 2 chạm                         |

## Phân hệ hợp đồng (C1, ADR 0002)

- **F-C1 Chi nhánh khách hàng:** thêm/sửa Hội sở chính, Chi nhánh của khách; gán mục tiêu vào chi nhánh khách; lọc báo cáo theo chi nhánh khách. Không ảnh hưởng phân quyền.
- **F-C2 Loại dịch vụ:** danh mục (tên, số giờ/ngày, lịch mọi ngày hay ngày làm việc), dùng cho dòng hợp đồng và tính giờ phải cung cấp.
- **F-C3 Hợp đồng:** số HĐ duy nhất, khách hàng (và chi nhánh khách), chi nhánh Sao Vàng phụ trách, VAT, ngày hiệu lực/hết hạn, trạng thái (nháp, hiệu lực, hết hạn, thanh lý, hủy; "sắp hết hạn" suy ra theo ngày). Quyền `contracts.read` / `contracts.write`, phạm vi theo chi nhánh phụ trách, ghi nhật ký.
- **F-C4 Phụ lục và dòng hợp đồng:** phụ lục (gia hạn, đổi số vị trí, đổi giá, thêm/bớt mục tiêu) tạo dòng mới có hiệu lực từ ngày; màn chi tiết cho xem **giá trị tháng tại một ngày bất kỳ** và lịch sử các dòng.
- **F-C5 Cảnh báo hết hạn:** thông báo cho người phụ trách ở mốc 90, 60, 30 ngày trước ngày hết hạn, mỗi mốc một lần.

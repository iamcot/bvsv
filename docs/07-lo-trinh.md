# 7. Lộ trình

Claude viết toàn bộ code. Thời lượng là ước lượng theo lịch, tính từ **14/12/2026**, đã trừ nghỉ Tết Nguyên đán (Mùng 1 Tết là 06/02/2027, nghỉ khoảng 01–14/02). Phụ thuộc nhiều vào các task 👤 của khách (dữ liệu, quy chế, máy chủ). Task chi tiết ở [09](09-ke-hoach-trien-khai.md), tiến độ ở [`PROGRESS.md`](../PROGRESS.md).

| GĐ  | Tên                               | Thời gian dự kiến                       | Kết quả chính                                                                                                                             |
| --- | --------------------------------- | --------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------- |
| P0  | Chuẩn bị & xác minh               | 14/12 – 27/12/2026 (2 tuần)             | Khách duyệt đặc tả + mockup, khung dự án, **PoC nhận diện khuôn mặt** trên điện thoại thật, dữ liệu mẫu từ khách                          |
| P1  | Nền tảng & danh mục               | 28/12/2026 – 24/01/2027 (4 tuần)        | Đăng nhập, phân quyền theo phạm vi, nhật ký; đơn vị, mục tiêu, vị trí, mẫu ca; hồ sơ nhân sự CCCD, thẻ QR, import Excel; khung app mobile |
| P2  | Chấm công lõi + khóa + giải trình | 25/01 – 14/03/2027 (5 tuần làm, có Tết) | Phân ca, chấm QR/chọn tay, offline, tính công, **khóa tự động**, **đơn giải trình** + duyệt, bảng công cơ bản                             |
| ★   | **Thí điểm sớm**                  | từ 15/03/2027                           | 1 chi nhánh, 5–10 mục tiêu, chấm QR + chọn tay, chạy song song Excel                                                                      |
| P3  | FaceID + điều động + chốt lẻ      | 15/03 – 11/04/2027 (4 tuần)             | Đăng ký/khớp khuôn mặt + liveness, lệnh điều động, chấm người ngoài danh sách, chấm hộ từ xa                                              |
| P4  | Cảnh báo & giám sát trực ca       | 12/04 – 02/05/2027 (3 tuần)             | Cảnh báo thủng vị trí + leo thang, bảng trực ca realtime, cảnh báo phụ, kỳ công                                                           |
| P5  | Báo cáo & xuất lương              | 03/05 – 16/05/2027 (2 tuần)             | Bảng công tháng, báo cáo mục tiêu, báo cáo kiểm soát, xuất Excel theo mẫu lương                                                           |
| P6  | Triển khai toàn công ty           | 17/05 – 30/06/2027 (6 tuần)             | Thí điểm đầy đủ 1 chi nhánh 1 kỳ công, đào tạo, đăng ký khuôn mặt hàng loạt, mở rộng hai miền, bỏ Excel                                   |
| P7  | Mở rộng                           | sau 06/2027                             | Trạm chấm công tại chốt, bảo vệ tự xem công, tuần tra NFC/QR điểm, API sang phần mềm lương, AI đọc hồ sơ                                  |

## 7.1 Mốc nghiệm thu

| Mốc | Ngày dự kiến | Tiêu chí                                                                                    |
| --- | ------------ | ------------------------------------------------------------------------------------------- |
| M0  | 27/12/2026   | Khách duyệt đặc tả chức năng + mockup; PoC FaceID đạt ngưỡng chính xác trên điện thoại thật |
| M1  | 24/01/2027   | Nhập được toàn bộ nhân sự, mục tiêu thật; cán bộ đăng nhập app thấy đúng phạm vi            |
| M2  | 14/03/2027   | Chấm công QR/chọn tay + khóa + đơn giải trình chạy đúng quy tắc trên dữ liệu thật           |
| M3  | 11/04/2027   | FaceID chấm < 2 giây, điều động không trùng/mất công                                        |
| M4  | 02/05/2027   | Cảnh báo thủng vị trí tới điện thoại ≤ 2 phút                                               |
| M5  | 16/05/2027   | Bảng công tháng thí điểm khớp số liệu đối chiếu thủ công                                    |
| M6  | 30/06/2027   | Toàn công ty chấm trên hệ thống, ngừng Excel                                                |

## 7.2 Rủi ro chính

| Rủi ro                                                       | Ảnh hưởng                  | Giảm thiểu                                                             |
| ------------------------------------------------------------ | -------------------------- | ---------------------------------------------------------------------- |
| FaceID kém chính xác (ánh sáng đêm, mũ, điện thoại rẻ)       | Chậm chấm, chấm nhầm       | PoC ở P0; luôn có QR dự phòng; ngưỡng vùng xám cho cán bộ xác nhận     |
| Cán bộ ngại công nghệ                                        | Không dùng, quay lại Excel | App tối giản, đào tạo theo chi nhánh, thí điểm sớm với cán bộ chủ chốt |
| Quy chế tính công chưa rõ                                    | Làm lại engine tính công   | Chốt câu hỏi Q3, Q8–Q14 trước P2                                       |
| Mạng yếu tại mục tiêu                                        | Cảnh báo giả, chấm trễ     | Offline-first, gắn cờ, cảnh báo "có thể do mạng"                       |
| Thủ tục dữ liệu cá nhân                                      | Bị phạt theo Luật BVDLCN   | Văn bản đồng ý, đánh giá tác động, lưu tại VN, mã hóa                  |
| Phát hành app iOS cần tài khoản Apple Developer doanh nghiệp | Chậm phát hành             | Đăng ký sớm ở P0; Android trước (APK nội bộ / Google Play)             |

## 7.3 Giai đoạn gộp hợp đồng (C0–C7)

Chạy song song P0–P6, ghi chi tiết ở [09](09-ke-hoach-trien-khai.md): C0 chốt phạm vi (12/2026) · C1 hợp đồng + khung antd (đến 01/2027) · C2 nối định biên · C3 báo cáo thay app cũ (tắt app cũ trước 31/01/2027) · C4 nghiệm thu (kỳ thí điểm ~4/2027) · C5 tài chính · C6 quản trị toàn diện · C7 bảng lương.

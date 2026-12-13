# Kế hoạch BVSV — Chấm công Bảo vệ Sao Vàng

| #   | Tài liệu                                                  | Nội dung                                                                     |
| --- | --------------------------------------------------------- | ---------------------------------------------------------------------------- |
| 1   | [Tổng quan & phạm vi](01-tong-quan.md)                    | Bối cảnh, mục tiêu, người dùng, nguyên tắc thiết kế, ngoài phạm vi           |
| 2   | [Phân tích nghiệp vụ (brainstorm)](02-nghiep-vu.md)       | 7 bài toán từ biên bản khảo sát, tình huống biên, rủi ro gian lận, phương án |
| 3   | [Kiến trúc & tech stack](03-kien-truc.md)                 | Sơ đồ hệ thống, app mobile, nhận diện khuôn mặt, offline, hạ tầng, bảo mật   |
| 4   | [Mô hình dữ liệu](04-mo-hinh-du-lieu.md)                  | Các bảng chính, sổ chấm công append-only, khóa, phạm vi quyền                |
| 5   | [Đặc tả chức năng](05-dac-ta-chuc-nang.md)                | Chi tiết từng module, luồng, quy tắc, tiêu chí                               |
| 6   | [UI/UX](06-ui-ux.md)                                      | Nhận diện thương hiệu, app cán bộ, web quản trị                              |
| 7   | [Lộ trình](07-lo-trinh.md)                                | Các giai đoạn, mốc thời gian, thí điểm                                       |
| 8   | [Quyết định & câu hỏi mở](08-quyet-dinh-va-cau-hoi.md)    | Đề xuất đã chọn và câu hỏi cần khách hàng xác nhận                           |
| 9   | [Kế hoạch triển khai chi tiết](09-ke-hoach-trien-khai.md) | Task theo giai đoạn, phụ thuộc, tiêu chí hoàn thành, model Claude            |
| 10  | [Đặc tả 4 màn "Sắp có" còn lại](10-dac-ta-man-hinh-sap-co.md) | Tiêu chuẩn NV, PCCC/CNCH, ca thay thế, yêu cầu đặc thù (D9–D12) |

**Hướng dẫn sử dụng** (cho người mới, từ hợp đồng đến lương): [HTML](huong-dan-su-dung.html) hoặc [Markdown](huong-dan-su-dung.md).

Tiến độ: [`PROGRESS.md`](../PROGRESS.md). Quy ước làm việc: [`CLAUDE.md`](../CLAUDE.md).

Nguồn: biên bản làm việc ngày 26/11/2026 giữa đơn vị tư vấn phần mềm nhân sự và Ban lãnh đạo, Khối Vận hành – Hành chính hai miền của Công ty CP Dịch vụ Bảo vệ Sao Vàng FB (không lưu bản gốc trong repo). Tài liệu này là bản kế hoạch; sẽ cập nhật khi các câu hỏi ở [08](08-quyet-dinh-va-cau-hoi.md) được trả lời.

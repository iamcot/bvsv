# 1. Tổng quan & phạm vi

## 1.1 Bối cảnh

Công ty CP Dịch vụ Bảo vệ Sao Vàng FB (sau đây gọi **Sao Vàng**) cung cấp dịch vụ bảo vệ cho khách hàng (doanh nghiệp, tòa nhà, ngân hàng...). Nhân viên bảo vệ làm việc tại các **mục tiêu** (địa điểm của khách hàng), chia thành nhiều **chốt/vị trí** và **ca trực**. Công ty có văn phòng phía Bắc và phía Nam, nhiều chi nhánh, hàng ngàn nhân viên.

Hiện trạng (theo biên bản khảo sát 26/11/2026):

- Chấm công thủ công bằng Excel, dồn số liệu cuối tháng.
- Có tình trạng sửa công từ ngày 1 đến ngày 30 sau khi đã chốt nháp ngày 20; chấm bù, chấm thay tên người khác.
- Một cán bộ quản lý 50–200 bảo vệ; bảo vệ trình độ công nghệ không đồng đều, nhiều người không có smartphone.
- Nhiều chốt lẻ (ngân hàng) chỉ có 1 bảo vệ, không có chỉ huy tại chỗ, cách văn phòng hàng chục km.
- Thường xuyên điều động/mượn quân giữa các mục tiêu; lao động thời vụ ra/vào liên tục; có người tự ý nghỉ ngang.
- Bảo vệ vắng mặt tại mục tiêu có thể khiến công ty bị khách hàng **phạt hợp đồng**.

Ban lãnh đạo đã đánh giá cao hướng **"chấm công hộ có xác thực khuôn mặt"** và nguyên tắc **"ngày nào chốt công ngày đó"**.

## 1.2 Mục tiêu

1. Ghi nhận công **thời gian thực** từ mục tiêu về hệ thống trung tâm, chấm dứt bảng công Excel.
2. **Chống gian lận**: chấm thay, chấm bù, sửa công cũ. Mọi lượt chấm có bằng chứng (ảnh, khuôn mặt, vị trí, người chấm).
3. **Khóa công tự động** sau khung giờ quy định; ngoại lệ chỉ qua **đơn giải trình** được phê duyệt, có nhật ký vết.
4. **Cảnh báo thủng vị trí** ngay khi đến giờ mà mục tiêu chưa đủ người check-in.
5. **Bảng công tháng tự động**, gộp đúng về 1 mã nhân viên kể cả khi làm ở nhiều mục tiêu; tách được theo mục tiêu để đối soát khách hàng.
6. Quản lý hồ sơ nhân sự theo **CCCD**, nối thâm niên khi quay lại làm, khóa ngay tài khoản người đã nghỉ.

## 1.3 Người dùng

| Vai trò                               | Ai                                                 | Dùng gì    | Việc chính                                                             |
| ------------------------------------- | -------------------------------------------------- | ---------- | ---------------------------------------------------------------------- |
| Ban lãnh đạo                          | Ban Giám đốc, trợ lý                               | Web, app   | Xem tổng quan toàn công ty, duyệt đơn cấp cao, xem cảnh báo            |
| Trưởng khối / Trưởng phòng Hành chính | Văn phòng miền                                     | Web, app   | Cấu hình quy tắc, duyệt đơn giải trình, chốt kỳ công                   |
| Hành chính chi nhánh                  | Nhân viên hành chính phụ trách chấm công & nhân sự | Web        | Hồ sơ, phân ca, điều động, bảng công, xử lý cảnh báo                   |
| Cán bộ nghiệp vụ                      | Quản lý nhiều mục tiêu (50–200 bảo vệ)             | **App**    | Chấm công hộ, chấm hộ từ xa cho chốt lẻ, nhận cảnh báo, lập đơn        |
| Chỉ huy / đội trưởng mục tiêu         | Tại mục tiêu lớn                                   | **App**    | Chấm công cho bảo vệ tại mục tiêu mình                                 |
| Kế toán                               | Phòng kế toán                                      | Web        | Xem và xuất bảng công đã chốt để tính lương                            |
| Bảo vệ                                | Nhân viên tại chốt                                 | (tùy chọn) | Không bắt buộc dùng app; mang thẻ QR. Giai đoạn sau có thể tự xem công |

## 1.4 Nguyên tắc thiết kế

1. **Cán bộ chấm, không bắt bảo vệ dùng app.** Bảo vệ chỉ cần có mặt (khuôn mặt) hoặc thẻ QR.
2. **Sự kiện bất biến.** Lượt chấm là sự kiện append-only; công ngày được tính lại từ sự kiện. Không có nút "sửa công".
3. **Khóa ở máy chủ.** Khung giờ được phép chấm do máy chủ quyết định theo giờ máy chủ; app không tự mở khóa.
4. **Phạm vi quyền chặt.** Mỗi người chỉ thấy và chấm được nhân sự trong phạm vi + nhân sự được điều động tới mình.
5. **Chạy được khi mạng yếu.** App lưu tạm khi mất mạng, đồng bộ sau, có kiểm tra lệch giờ và đánh dấu để hậu kiểm.
6. **Đơn giản cho người dùng phổ thông.** Nút to, ít bước, tiếng Việt rõ ràng, hoạt động trên Android tầm trung.
7. **Dữ liệu cá nhân là tài sản nhạy cảm.** Tuân thủ Luật Bảo vệ dữ liệu cá nhân 91/2025/QH15 và Nghị định 356/2025/NĐ-CP: có đồng ý của nhân viên khi thu thập khuôn mặt, mã hóa, phân quyền, lưu tại Việt Nam.

## 1.5 Ngoài phạm vi (giai đoạn đầu)

- ~~Tính lương, bảo hiểm, thuế TNCN~~ **vào phạm vi ở giai đoạn C7** (làm sau cùng, theo mẫu bảng lương khách gửi); trước đó vẫn xuất bảng công sang kế toán.
- Tuyển dụng, đào tạo, đánh giá.
- ~~Quản lý hợp đồng khách hàng~~ **đã vào phạm vi từ 12/12/2026** ([ADR 0002](adr/0002-gop-hop-dong-vao-bvsv.md)): hợp đồng, phụ lục, nghiệm thu theo giờ, phải thu, chi phí, bảng lương (C0–C7). Vẫn ngoài phạm vi: xuất hóa đơn điện tử (kế toán làm ngoài hệ thống).
- Tuần tra theo điểm (guard tour/NFC) – có thể làm ở giai đoạn mở rộng.
- Máy chấm công vân tay/khuôn mặt cố định tại mục tiêu – có thể tích hợp sau nếu khách cần.

# ADR 0002: Gộp quản lý hợp đồng vào BVSV

Trạng thái: đã chốt với khách hàng (12/12/2026). Thay thế dòng "quản lý hợp đồng khách hàng ngoài phạm vi" ở [docs/01 §1.5](../01-tong-quan.md). Liên quan: giai đoạn C0–C7 ở [docs/09](../09-ke-hoach-trien-khai.md).

## Bối cảnh

Công ty đang chạy hai hệ thống: app hợp đồng cũ (ASP.NET, không có mã nguồn, một bản "mới" dở dang chỉ còn bản biên dịch) và BVSV (vận hành, chấm công). Khách chốt **gộp thành một app**. Không viết app thứ hai, không dùng .NET.

## Quyết định

1. Thêm phân hệ hợp đồng, nghiệm thu, tài chính và (sau cùng) bảng lương vào repo BVSV, dùng chung NestJS + Prisma + MySQL + Next.js.
2. **Hợp đồng là lớp thương mại nằm trên các mục tiêu.** Vận hành giữ nguyên: cán bộ nghiệp vụ quản lý theo **mục tiêu**, không theo hợp đồng như app cũ. Không sửa các màn vận hành hiện có để phục vụ hợp đồng.
3. Mô hình tổ chức hai phía:
   - Phía khách: Ngân hàng (`Customer`) → Hội sở chính / Chi nhánh (`CustomerBranch`) → Mục tiêu (`Site`: trụ sở chi nhánh, phòng giao dịch).
   - Phía công ty: Công ty → Chi nhánh Sao Vàng → Mục tiêu. Không có cấp Đội.
4. Hợp đồng ký với cả ngân hàng hoặc với từng chi nhánh khách, gồm nhiều mục tiêu. Dòng hợp đồng (mục tiêu × vị trí × loại dịch vụ × khung giờ × số vị trí × đơn giá tháng) **tự sinh định biên** (`PostRequirement.contractLineId`) thay cho nhập tay; định biên nhập tay vẫn được phép.
5. Quy tắc tiền: giá trị hợp đồng tính **theo tháng, chưa VAT**; thành tiền dòng = số vị trí × đơn giá × số tháng; phụ lục dùng để gia hạn hoặc đổi số lượng/giá và **không ghi đè** dòng gốc (dòng có hiệu lực từ–đến, giá trị tại một ngày = các dòng hiệu lực ngày đó).
6. Nghiệm thu **theo giờ** (C4): giá trị = đơn giá tháng × giờ thực tế ÷ giờ phải cung cấp, rồi trừ phạt nếu hợp đồng quy định. Giờ thực tế là giờ vị trí có người, không cộng chồng ca, lấy từ công đã khóa. Mỗi mục tiêu một biên bản in đúng mẫu; nghiệm thu của hợp đồng = tổng các biên bản.
7. **Không có cổng khách hàng.** Biên bản in, ký giấy; trên hệ thống bấm "Đã xác nhận" kèm ảnh/scan bằng chứng, chuyển kế toán xuất hóa đơn rồi kết thúc.
8. Thanh toán giữ như app cũ: là **lịch phải thu theo tháng**, không phải tiền đã thu (`Receivable`).
9. Lợi nhuận quản trị = Doanh thu − lương/phụ cấp/BH nhân viên bảo vệ − chi phí quản lý − lương CBNV/đội trưởng/văn phòng − Lương 1 (hoa hồng) − Lương 2 (khách gửi vị trí).
10. Bảng lương **có**, làm sau cùng (C7). Dữ liệu lương cá nhân không đưa vào git.
11. **Không chuyển dữ liệu từ app cũ**: hợp đồng nhập mới trên BVSV. App cũ chỉ để tham khảo nghiệp vụ. App .NET dở dang dừng hẳn.
12. Giao diện: dùng Ant Design (antd), tông trắng + xanh tím than, tương phản sáng/tối rõ, **không kính mờ**. Thay quyết định "tone vàng, kính/HUD" ở [docs/06 §6.2](../06-ui-ux.md). Khung trang và màn hợp đồng làm bằng antd trước; màn quản trị cũ chuyển dần; trang điểm danh điện thoại chuyển sau cùng.

## Hệ quả

- Thêm khoảng 15 bảng (xem [docs/04 §4.10](../04-mo-hinh-du-lieu.md)); quyền mới `contracts.read` / `contracts.write`; mọi truy vấn hợp đồng đi qua phạm vi đơn vị của chi nhánh Sao Vàng phụ trách.
- Mốc: tắt app hợp đồng cũ trước 31/01/2027; nghiệm thu chạy với kỳ công thí điểm khoảng 4/2027 (thí điểm CN8, CN9, VietinBank, Indovina).

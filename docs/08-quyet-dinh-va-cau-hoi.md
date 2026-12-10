# 8. Quyết định & câu hỏi mở

## 8.1 Đề xuất đã chọn (chờ khách xác nhận nếu có ghi chú)

| # | Quyết định | Lý do |
|---|-----------|-------|
| D1 | **Cán bộ/chỉ huy chấm hộ**, bảo vệ không bắt buộc dùng app | Bảo vệ không phải ai cũng có smartphone (đã xác nhận 10/12/2026: người dùng hằng ngày là chỉ huy chấm hộ tại cơ sở) |
| D2 | Quản lý/Hành chính/Lãnh đạo dùng **web desktop là chính**, theo dõi trên điện thoại (web responsive + app) | Đã xác nhận 10/12/2026 |
| D3 | App mobile bằng **Expo (React Native)**, Android trước | Camera/FaceID/offline/push ổn định hơn PWA |
| D4 | Stack giống Sugami: Next.js + NestJS + Prisma/MySQL 8.4 + Redis/BullMQ, TypeScript monorepo | Tái dùng kinh nghiệm, quy ước |
| D5 | Lượt chấm **append-only**, công ngày là dữ liệu tính lại; sửa công chỉ qua đơn được duyệt | Chống "xào xáo" công, có vết |
| D6 | Cửa sổ chấm và khóa **do server quyết định theo giờ server** | App không tự mở khóa được |
| D7 | FaceID khớp **1:N trong phạm vi cán bộ** (< 300 người) + liveness, tự host | Nhanh, chính xác, dữ liệu sinh trắc học không ra ngoài |
| D8 | Ca qua đêm thuộc ngày bắt đầu ca | Thống nhất bảng công |
| D9 | Thẻ QR chứa token ngẫu nhiên, không chứa CCCD | Bảo vệ dữ liệu cá nhân |
| D10 | Giao diện kính/HUD như Sugami, **tone vàng** theo logo | Đã xác nhận 10/12/2026 |
| D11 | Máy chủ đặt tại Việt Nam | Dữ liệu sinh trắc học, CCCD là dữ liệu nhạy cảm |
| D12 | Commit thẳng `main`, không mở PR | Chủ dự án xác nhận 10/12/2026 |
| D14 | Cây tổ chức: Công ty → Văn phòng đại diện miền **Bắc/Trung/Nam** → Chi nhánh; không có cấp Đội, cán bộ gắn vào chi nhánh | Góp ý của khách 10/12/2026 |
| D15 | Chốt lẻ: chấm hộ từ xa (cuộc gọi + ảnh), **không đặt điện thoại cố định tại chốt** | Góp ý của khách 10/12/2026 |
| D16 | Khung giờ chấm cài đặt được theo ca (vd. sáng 6h–8h, chiều 17h–22h); đây là khung để chấm, không phải khung khóa | Góp ý của khách 10/12/2026 |
| D17 | Bổ sung: tìm nhân sự theo cấp chỉ huy/khu vực; chấm người khác mục tiêu/cán bộ khi điều động đột xuất; bảng công chọn kỳ tùy ý; Zalo/SMS dành cho hành chính và lãnh đạo; cảnh báo cán bộ chấm hộ là chính | Góp ý của khách 10/12/2026 |
| D18 | **Không dùng Docker**: MySQL, Redis native; các tiến trình chạy bằng pm2 | Chủ dự án chốt 10/12/2026, giống cách Sugami đang chạy |
| D13 | **Demo chạy tạm trên iMac** (như Sugami, ra internet qua Cloudflare Tunnel, chỉ dữ liệu giả); **chạy thật trên server thuê tại Việt Nam**. Không dùng Vercel cho phần lõi | Vercel không chạy được worker liên tục, dịch vụ khuôn mặt, DB; không có máy chủ tại VN (chủ dự án chốt 10/12/2026) |

## 8.2 Câu hỏi cho khách hàng

Ưu tiên: 🔴 cần trước P1 · 🟠 cần trước P2 · ⚪ cần trước triển khai.

| # | Ưu tiên | Câu hỏi | Mặc định nếu chưa trả lời |
|---|---------|---------|---------------------------|
| Q1 | 🔴 | Khách chọn tự xây thay cho phần mềm HRM thương mại đã được tư vấn, hay dùng song song (vd. phần mềm thương mại tính lương, BVSV chấm công)? | Tự xây chấm công, xuất bảng công sang phần mềm lương |
| Q2 | 🔴 | Quy mô: số nhân viên, số mục tiêu, số chi nhánh mỗi miền, số cán bộ/chỉ huy dùng app? | 3.000 NV, 300 mục tiêu, 200 người dùng app |
| Q3 | 🟠 | Các loại ca đang dùng (8h, 12h, 24h...) và cách quy đổi công (theo giờ hay theo ca)? | Lưu cả giờ và công; ca 12h = 1 công |
| Q4 | 🔴 | Cơ cấu tổ chức và ai phụ trách mục tiêu nào (file danh sách)? | Khách cung cấp Excel |
| Q5 | 🔴 | Mã nhân viên = số CCCD hiển thị khắp nơi, hay mã nội bộ + CCCD làm khóa định danh? | CCCD làm mã, giao diện che giữa theo quyền |
| Q6 | 🟠 | Điện thoại của cán bộ: công ty cấp hay dùng máy cá nhân? Android/iPhone tỉ lệ? | Máy cá nhân, đa số Android |
| Q7 | ✅ | Chốt lẻ: đã chốt A+B, không đặt điện thoại tại chốt (D15) | – |
| Q8 | 🟠 | Khóa công sau bao lâu kể từ giờ kết thúc ca? (Khung chấm đã chốt: cài đặt theo ca, D16) | Khóa sau giờ ra 2 giờ |
| Q9 | 🟠 | Thiếu check-out thì tính thế nào (đủ ca, nửa ca, không công, chờ giải trình)? | Đủ ca nếu cả ca không có cảnh báo, gắn cờ |
| Q10 | 🟠 | Hạn lập đơn giải trình (bao nhiêu ngày)? Ai duyệt ở từng cấp? | 3 ngày; HC chi nhánh → Trưởng phòng HC miền nếu > 3 ngày |
| Q11 | ⚪ | Kênh cảnh báo dự phòng: Zalo OA (có OA chưa?) hay SMS brandname? | Chỉ push app |
| Q12 | 🟠 | Vắng bao nhiêu ngày liên tiếp không phép thì coi là nghỉ ngang? | 3 ngày |
| Q13 | ⚪ | Quy định thu hồi/mất công khi nghỉ ngang (để hiển thị trên bảng công)? | Chỉ đánh dấu, xử lý ở khâu lương |
| Q14 | ⚪ | Nối thâm niên khi quay lại: nghỉ quá bao lâu thì không nối? | Luôn nối, hiển thị khoảng gián đoạn |
| Q15 | 🔴 | Server thật: thuê dưới tên ai (khách hay đội phát triển), nhà cung cấp nào, ngân sách? | Chủ dự án thuê VPS trong nước 4 vCPU/16 GB |
| Q16 | ⚪ | Tên miền dùng cho hệ thống? | `chamcong.<tên miền công ty>` |
| Q17 | ⚪ | Thời gian lưu ảnh chấm công? | 18 tháng |
| Q18 | 🟠 | Kỳ công: từ ngày 1 đến cuối tháng hay 21 → 20? Ngày chốt nháp là ngày 20 có giữ không? | 1 → cuối tháng, chốt nháp ngày 20, chốt chính thức ngày 5 tháng sau |
| Q19 | ⚪ | Mẫu file Excel bảng công mà kế toán/phần mềm lương đang dùng? | Khách cung cấp |
| Q20 | ⚪ | Có cần báo cáo giờ phục vụ gửi cho khách hàng thuê bảo vệ không? Theo mẫu nào? | Có báo cáo nội bộ, xuất Excel |
| Q21 | 🔴 | Repo `iamcot/bvsv` đang public: có chuyển private không? | Đề nghị chuyển private |

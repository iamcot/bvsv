# 9. Kế hoạch triển khai chi tiết

Chia lộ trình ở [07](07-lo-trinh.md) thành task nhỏ. Trạng thái theo dõi ở [`PROGRESS.md`](../PROGRESS.md).

Quy ước:

- **ID** dạng `P<giai đoạn>-<số>`, dùng làm tiền tố commit. **F-xx** tham chiếu chức năng ở [05](05-dac-ta-chuc-nang.md).
- **Hoàn thành khi** là tiêu chí nghiệm thu; chỉ đánh ✅ khi đạt hết và đã lên `main`.
- 👤 cần khách hàng làm hoặc cung cấp.
- **Model** là model Claude nên dùng cho task:
  - **Opus** – kiến trúc, thiết kế dữ liệu, thuật toán khó, bảo mật/chống gian lận, đồng bộ offline, phần sai là tốn kém. Khoảng 15% task.
  - **Sonnet** – mặc định: API, màn hình web/app, import/export, báo cáo, test. Khoảng 70% task.
  - **Haiku** – việc đơn giản, khuôn mẫu: cấu hình, seed, tài liệu hướng dẫn, chỉnh chữ, cập nhật PROGRESS. Khoảng 15% task.
  - Task Sonnet/Haiku gặp vấn đề thiết kế chưa có trong `docs/` → dừng, ghi câu hỏi, chuyển Opus.

## Thay đổi so với kế hoạch ban đầu (cập nhật 12/12/2026)

- **Điểm danh bằng web, bỏ app Expo** (11/12): các task P1-14, P2-04..07 làm trên web mobile-first ở `/`; P2-13 là Web Push qua PWA; P6-06 không còn phát hành lên cửa hàng ứng dụng. `apps/mobile` giữ lại nhưng ngừng phát triển. "Face" là chụp ảnh khuôn mặt, server so khớp (không phải Face ID); P0-05 và P3-01..04 hoãn.
- **Giao diện**: web quản trị dùng antd, nền trắng + xanh Ant Design (12/12), thay hướng kính/HUD tone vàng ghi ở P1-04.
- **Menu quản trị theo Đề án Smart Operations (12/12)**: 12 nhóm, đúng tên mục con; mục chưa có hiện "Sắp có". Phần còn thiếu so với đề án xếp ở mục D bên dưới.
- **Làm thêm ngoài kế hoạch gốc, đã xong**: lệnh điều động in PDF theo mẫu công ty, xin người bù, nghỉ phép và đổi ca qua đơn duyệt, đăng ký tài khoản tự động bằng SĐT + CCCD, phạm vi làm việc ở header, báo cáo quân số/nhân sự tăng cường/biến động/vi phạm, chuyển mục tiêu giữa khách hàng và xóa khi không còn dữ liệu con.
- **Trạng thái từng task**: theo dõi ở bảng Tổng quan của [`PROGRESS.md`](../PROGRESS.md), không ghi trong bảng task dưới đây.

---

## P0 — Chuẩn bị & xác minh (14/12 – 27/12/2026)

| ID    | Task                                                                                                                                                                                                       | Phụ thuộc    | Hoàn thành khi                                                                | Model    |
| ----- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------ | ----------------------------------------------------------------------------- | -------- |
| P0-01 | Khởi tạo monorepo: pnpm, Turborepo, TS strict, ESLint, Prettier; `apps/web`, `apps/api`, `apps/worker`, `apps/mobile` (Expo), `services/face`, `packages/db`, `packages/shared`, `packages/ui`             | –            | `pnpm i && pnpm build && pnpm lint` sạch                                      | Sonnet   |
| P0-02 | Môi trường dev **không Docker**: MySQL 8.4 + Redis 7 native, venv Python cho face service, storage driver `local`, `.env.example`, `pnpm dev` chạy tất cả, `pnpm env:check`                                | P0-01        | Làm theo `docs/ops/dev-setup.md` dựng được từ máy trống                       | Haiku    |
| P0-03 | CI GitHub Actions: lint, typecheck, test, build (web/api/worker), build Python face service                                                                                                                | P0-01        | Commit mẫu có check xanh                                                      | Haiku    |
| P0-04 | **Thiết kế kiến trúc chi tiết**: schema Prisma đầy đủ theo [04](04-mo-hinh-du-lieu.md), module NestJS, cơ chế scope, quy ước sự kiện append-only, ADR                                                      | P0-01        | Migration đầu chạy; ADR được duyệt                                            | **Opus** |
| P0-05 | **PoC nhận diện khuôn mặt**: face service (InsightFace ONNX + liveness), app Expo tối giản chụp & gửi; đo FAR/FRR, thời gian; so với 1 dịch vụ eKYC trong nước                                             | P0-01        | Báo cáo PoC: độ chính xác, tốc độ < 2s trên Android tầm trung, đề xuất ngưỡng | **Opus** |
| P0-06 | Mockup HTML tĩnh app chỉ huy + web quản trị (tone vàng, kính/HUD) để khách tham khảo                                                                                                                       | –            | 👤 Khách góp ý                                                                | Sonnet   |
| P0-07 | Bản đặc tả chức năng rút gọn (liệt kê hạng mục) gửi khách duyệt                                                                                                                                            | –            | 👤 Khách duyệt                                                                | Sonnet   |
| P0-08 | 👤 Khách trả lời câu hỏi 🔴/🟠 ở [08](08-quyet-dinh-va-cau-hoi.md), cung cấp: cơ cấu tổ chức, danh sách mục tiêu/vị trí/định biên, danh sách nhân viên (Excel), mẫu bảng công & quy chế tính công hiện tại | –            | Đủ file và câu trả lời                                                        | –        |
| P0-09 | Prototype bấm được (Next.js + Expo, dữ liệu giả) cho 6 màn hình: Ca hiện tại, Quét mặt, Kết quả chấm (app); Bảng trực ca, Phân ca, Bảng công (web)                                                         | P0-06        | 👤 Khách duyệt                                                                | Sonnet   |
| P0-13 | Môi trường demo trên iMac: pm2 + Cloudflare Tunnel (MySQL, Redis native), phục vụ mockup/prototype và bản dựng mới nhất với dữ liệu giả                                                                    | P0-02        | Khách mở được link demo từ 4G                                                 | Sonnet   |
| P0-10 | 👤 Thuê máy chủ tại VN (cho chạy thật), tên miền; đăng ký tài khoản Google Play Console (+ Apple Developer nếu dùng iPhone)                                                                                | –            | Có SSH + DNS                                                                  | –        |
| P0-11 | Chạy thật bằng pm2 (`ecosystem.config.cjs`, `scripts/update.sh`), HTTPS, sao lưu MySQL đêm + script khôi phục, giám sát health                                                                             | P0-02, P0-10 | Khôi phục thử thành công                                                      | Sonnet   |
| P0-12 | Hồ sơ tuân thủ dữ liệu cá nhân: mẫu văn bản đồng ý thu thập khuôn mặt/CCCD, thông báo xử lý dữ liệu, khung đánh giá tác động                                                                               | –            | 👤 Khách (pháp chế) duyệt                                                     | Sonnet   |

## P1 — Nền tảng & danh mục (28/12/2026 – 24/01/2027)

| ID    | Task                                                                                                                                                  | Phụ thuộc              | Hoàn thành khi                                                 | Model    |
| ----- | ----------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------- | -------------------------------------------------------------- | -------- |
| P1-01 | Auth web (session cookie) + mobile (access/refresh token gắn thiết bị), đổi mật khẩu, khóa tạm khi sai (F-01)                                         | P0-04                  | Test e2e đăng nhập web + app                                   | Sonnet   |
| P1-02 | **RBAC + phạm vi (scope)**: vai trò theo nhánh đơn vị, mục tiêu được giao, ủy quyền; `ScopeInterceptor` áp mọi query; test ma trận quyền (F-02, F-03) | P1-01                  | Test: cán bộ chỉ thấy NV/mục tiêu của mình, kể cả qua ủy quyền | **Opus** |
| P1-03 | Audit log nối chuỗi hash + access log dữ liệu nhạy cảm (F-81)                                                                                         | P1-01                  | Sửa 1 dòng log trong DB → lệnh kiểm tra báo lỗi                | Sonnet   |
| P1-04 | Layout web: theme kính/HUD tone vàng, sidebar nhóm, ⌘K, sáng/tối, responsive mobile bottom nav                                                        | P0-09                  | Đúng prototype đã duyệt                                        | Sonnet   |
| P1-05 | Bảng dữ liệu dùng chung (lọc, sắp xếp, phân trang server, chọn nhiều, saved views) – port từ Sugami                                                   | P1-04                  | Dùng được cho danh sách nhân sự                                | Sonnet   |
| P1-06 | Cây đơn vị: API + màn hình (F-10)                                                                                                                     | P1-02, P1-05           | CRUD, kéo thả đổi cha                                          | Sonnet   |
| P1-07 | Khách hàng, mục tiêu (bản đồ chọn tọa độ + bán kính), cờ chốt lẻ, vị trí, định biên (F-11, F-12)                                                      | P1-06                  | Tạo mục tiêu 3 vị trí, định biên theo ca                       | Sonnet   |
| P1-08 | Mẫu ca + lịch ngày lễ; thư viện tính ca thuần trong `packages/shared` (qua đêm, cửa sổ, giờ đêm) có test biên (F-13, F-14)                            | P0-04                  | 100% test biên: ca 24h, qua đêm, giao thừa, đổi tháng          | **Opus** |
| P1-09 | Hồ sơ nhân sự: person/employee/employment_period, mã hóa CCCD + hash, che theo quyền, trạng thái, khóa khi nghỉ (F-20, F-22)                          | P1-02                  | Đổi trạng thái "nghỉ ngang" → không chấm được, QR đổi token    | Sonnet   |
| P1-10 | Tuyển lại: nhận CCCD cũ, mở giai đoạn mới, nối thâm niên (F-23)                                                                                       | P1-09                  | Test re-hire tính đúng thâm niên                               | Sonnet   |
| P1-11 | Đọc QR trên CCCD gắn chip (app + web qua webcam) điền hồ sơ (F-21)                                                                                    | P1-09                  | Quét 5 CCCD thật điền đúng 100%                                | Sonnet   |
| P1-12 | Thẻ QR: sinh token, in hàng loạt PDF khổ thẻ/nhãn, thu hồi (F-24)                                                                                     | P1-09                  | In 100 thẻ, quét được bằng app                                 | Sonnet   |
| P1-13 | Import Excel: đơn vị, khách hàng, mục tiêu, vị trí, nhân viên; xem trước, lỗi từng dòng, chạy lại an toàn (F-15, F-27)                                | P1-07, P1-09, 👤 P0-08 | Import file thật của khách khớp 100%                           | Sonnet   |
| P1-14 | Khung app mobile: đăng nhập, chọn mục tiêu, theme tối tone vàng, quản lý thiết bị + duyệt thiết bị mới (F-04)                                         | P1-01                  | Cài APK trên Android thật, đăng nhập được                      | Sonnet   |
| P1-15 | Seed dữ liệu giả (2 miền, 4 chi nhánh, 50 mục tiêu, 800 NV) cho dev/demo                                                                              | P1-09                  | `pnpm db:seed`                                                 | Haiku    |
| P1-16 | Tài khoản & quyền: màn hình quản trị người dùng, giao mục tiêu, ủy quyền                                                                              | P1-02, P1-07           | Tạo cán bộ, giao 3 mục tiêu, đăng nhập app thấy đúng           | Sonnet   |

## P2 — Chấm công lõi + khóa + giải trình (25/01 – 14/03/2027)

| ID    | Task                                                                                                                                                                 | Phụ thuộc           | Hoàn thành khi                                                                      | Model    |
| ----- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------- | ----------------------------------------------------------------------------------- | -------- |
| P2-01 | Lịch phân ca dạng lưới: kéo thả, sao chép tuần, mẫu lặp, kiểm tra thiếu định biên/trùng ca (F-30, F-31)                                                              | P1-07, P1-08, P1-09 | Lập lịch 1 tháng cho mục tiêu 10 người < 5 phút                                     | Sonnet   |
| P2-02 | Import/export Excel lịch phân ca (F-32)                                                                                                                              | P2-01               | Import lịch tháng thật                                                              | Sonnet   |
| P2-03 | **API ghi lượt chấm**: validate cửa sổ ca, geofence, scope, trạng thái NV, không chồng ca (khóa hàng), idempotency; append-only, quyền DB không UPDATE/DELETE (F-46) | P2-01               | Test đồng thời: 2 máy chấm 1 người cùng lúc chỉ 1 thành công                        | **Opus** |
| P2-04 | App: màn hình Ca hiện tại (mục tiêu → vị trí → danh sách, trạng thái) + check-in/out, giao ca 24h (F-40, F-45)                                                       | P1-14, P2-03        | Chỉ huy chấm 10 người ≤ 2 chạm/người                                                | Sonnet   |
| P2-05 | App: chấm QR + bắt buộc chụp ảnh kèm (F-42)                                                                                                                          | P2-04, P1-12        | Quét thẻ in thật, ảnh lưu storage                                                   | Sonnet   |
| P2-06 | App: chọn tay + lý do, giới hạn số lần/tháng, gắn cờ (F-43)                                                                                                          | P2-04               | Vượt giới hạn bị chặn                                                               | Sonnet   |
| P2-07 | **Offline-first**: hàng đợi SQLite, giờ đơn điệu, đồng bộ lại, phát hiện lệch giờ/mock GPS, gắn cờ; hiển thị số lượt chờ gửi (F-47)                                  | P2-04               | Tắt mạng 2 giờ, chấm 20 lượt, bật lại → đủ 20, không trùng; đổi giờ máy → bị gắn cờ | **Opus** |
| P2-08 | **Engine tính công ngày** (projection từ sự kiện + lịch ca): giờ làm, giờ đêm, muộn/sớm, công quy đổi, thiếu vào/ra; tính lại theo sự kiện và theo kỳ                | P2-03, P1-08        | Bộ test ≥ 40 tình huống từ quy chế khách                                            | **Opus** |
| P2-09 | Khóa tự động theo ca (worker theo lịch) + kiểm tra khóa trong transaction (F-50)                                                                                     | P2-08               | Sau giờ khóa API từ chối, app hiện "đã khóa"                                        | Sonnet   |
| P2-10 | **Đơn giải trình + luồng duyệt nhiều cấp cấu hình được**: state machine, sinh sự kiện điều chỉnh, tính lại công, audit (F-51..F-53)                                  | P2-09               | Test luồng 2 cấp, từ chối, hủy, hết hạn lập đơn                                     | **Opus** |
| P2-11 | Màn hình đơn giải trình: lập trên app, duyệt trên app + web, thông báo người lập                                                                                     | P2-10               | Lập đơn trên app → duyệt trên web → công cập nhật                                   | Sonnet   |
| P2-12 | Bảng công cơ bản (web): lưới NV × ngày, màu trạng thái, xem chi tiết + nhật ký vết 1 ngày công (F-55, F-71)                                                          | P2-08               | Khớp tính tay 1 chi nhánh 1 tuần                                                    | Sonnet   |
| P2-13 | Push notification (Web Push qua PWA, thay Expo) + trung tâm thông báo trong app                                                                                      | P1-14               | Thông báo thử tới Android thật                                                      | Sonnet   |
| P2-14 | Hướng dẫn sử dụng app cho chỉ huy (PDF/ảnh từng bước) + video ngắn                                                                                                   | P2-06               | 👤 Khách góp ý                                                                      | Haiku    |
| P2-15 | 👤 **Thí điểm sớm**: 1 chi nhánh, 5–10 mục tiêu, QR + chọn tay, song song Excel 2 tuần                                                                               | P2-12, P0-11        | Sai lệch so với Excel được giải thích hết                                           | –        |

## P3 — FaceID + điều động + chốt lẻ (15/03 – 11/04/2027)

| ID    | Task                                                                                                                                | Phụ thuộc    | Hoàn thành khi                                            | Model    |
| ----- | ----------------------------------------------------------------------------------------------------------------------------------- | ------------ | --------------------------------------------------------- | -------- |
| P3-01 | Face service production: API nội bộ detect/embed/liveness/match, mã hóa vector, phiên bản mô hình, giới hạn tài nguyên              | P0-05        | Tải 300 lượt/phút trên máy chủ thật                       | **Opus** |
| P3-02 | Đăng ký khuôn mặt trên app: hướng dẫn tư thế, kiểm tra chất lượng, chụp văn bản đồng ý (F-25)                                       | P3-01, P0-12 | Đăng ký 1 người < 1 phút                                  | Sonnet   |
| P3-03 | Chấm bằng khuôn mặt: phát hiện trên máy, tự chụp, khớp 1:N trong phạm vi, vùng xám cho cán bộ xác nhận, chế độ quét liên tục (F-41) | P3-01, P2-04 | < 2 giây/người, 20 người liên tiếp không nhầm             | Sonnet   |
| P3-04 | FaceID offline: lưu ảnh chờ, khớp khi đồng bộ, hàng chờ xác minh cho Hành chính                                                     | P3-03, P2-07 | Lượt offline khớp sai → vào hàng chờ                      | Sonnet   |
| P3-05 | Lệnh điều động: tạo/hủy trên web + app, mở quyền chấm bên nhận, sinh lịch ca (F-33)                                                 | P2-01, P1-02 | Cán bộ B thấy A đúng thời gian điều động, hết hạn thì mất | Sonnet   |
| P3-06 | Chấm "người ngoài danh sách" (Face/QR trong toàn chi nhánh/miền) → lệnh điều động nháp chờ xác nhận (F-34)                          | P3-05, P3-03 | Test luồng xác nhận/từ chối                               | Sonnet   |
| P3-07 | Đổi ca giữa 2 nhân viên (F-35)                                                                                                      | P2-01        | –                                                         | Haiku    |
| P3-10 | Tìm nhân sự theo cấp chỉ huy và khu vực (F-36)                                                                                      | P1-02        | Lọc đúng theo chi nhánh/miền và cán bộ phụ trách          | Sonnet   |
| P3-08 | Chấm hộ từ xa cho chốt lẻ: ghi chú cuộc gọi, ảnh nhận ca, gắn cờ, hậu kiểm ngẫu nhiên (F-44)                                        | P2-04        | Chỉ mục tiêu chốt lẻ mới hiện nút                         | Sonnet   |
| P3-09 | Rà soát bảo mật & chống gian lận toàn luồng chấm (FaceID, offline, GPS giả, thiết bị)                                               | P3-04, P3-08 | Báo cáo + sửa hết lỗi mức cao                             | **Opus** |

## P4 — Cảnh báo & giám sát trực ca (12/04 – 02/05/2027)

| ID    | Task                                                                                                                                                       | Phụ thuộc     | Hoàn thành khi                                                    | Model    |
| ----- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------- | ----------------------------------------------------------------- | -------- |
| P4-01 | **Engine cảnh báo thủng vị trí**: quét mỗi phút theo định biên × ca, tính theo vị trí, leo thang nhiều cấp, chống trùng, nhận biết thiết bị offline (F-60) | P2-08, P2-13  | Giả lập 500 mục tiêu, cảnh báo tới ≤ 2 phút, không cảnh báo trùng | **Opus** |
| P4-02 | Xử lý cảnh báo trên app/web: nhận, điều người thay (gọi P3-05), đóng kèm lý do; tính phút thủng vị trí (F-61)                                              | P4-01, P3-05  | Luồng đủ trên app                                                 | Sonnet   |
| P4-03 | Bảng trực ca realtime (SSE): lưới/bản đồ mục tiêu theo màu, lọc theo miền/chi nhánh; bản điện thoại cho quản lý (F-62)                                     | P4-01         | Chấm trên app → web đổi màu < 5 giây                              | Sonnet   |
| P4-04 | Cảnh báo phụ: thiếu check-out, check-in 2 nơi, ngoài geofence, cán bộ chấm hộ là chính, nghi nghỉ ngang (F-63)                                             | P4-01         | Mỗi loại có test                                                  | Sonnet   |
| P4-05 | Kênh dự phòng Zalo ZNS / SMS (nếu khách chọn, Q11) (F-64)                                                                                                  | P4-01, 👤 Q11 | Tin thử tới được                                                  | Sonnet   |
| P4-06 | Kỳ công: chốt nháp → chốt chính thức, chặn đơn trong kỳ đã chốt, điều chỉnh sang kỳ sau (F-54)                                                             | P2-10         | Test chốt/mở lại có quyền                                         | Sonnet   |
| P4-07 | Cấu hình quy tắc (cửa sổ chấm, khóa, ngưỡng FaceID, leo thang, hạn đơn) theo đơn vị/mục tiêu (F-80)                                                        | P4-01         | Đổi quy tắc có hiệu lực, ghi audit                                | Sonnet   |

## P5 — Báo cáo & xuất lương (03/05 – 16/05/2027)

| ID    | Task                                                                                     | Phụ thuộc     | Hoàn thành khi                      | Model    |
| ----- | ---------------------------------------------------------------------------------------- | ------------- | ----------------------------------- | -------- |
| P5-01 | Bảng công tháng theo nhân viên, gộp mọi mục tiêu (F-70)                                  | P4-06         | Khớp đối chiếu thủ công 1 chi nhánh | Sonnet   |
| P5-02 | Xuất Excel theo mẫu phần mềm lương của khách (F-74)                                      | P5-01, 👤 Q19 | 👤 Kế toán import thử thành công    | Sonnet   |
| P5-03 | Báo cáo mục tiêu: giờ phục vụ vs định biên, phút thủng vị trí (F-72)                     | P4-02         | –                                   | Sonnet   |
| P5-04 | Báo cáo kiểm soát: tỉ lệ phương thức chấm theo cán bộ, đơn, offline (F-73)               | P3-09         | –                                   | Sonnet   |
| P5-05 | Tổng quan lãnh đạo (web + điện thoại) (F-75)                                             | P4-03         | –                                   | Sonnet   |
| P5-06 | Tối ưu truy vấn báo cáo (chỉ mục, bảng tổng hợp), kiểm thử tải 5.000 NV × 3 tháng (N-03) | P5-01         | Báo cáo tháng < 3 giây              | **Opus** |

## P6 — Triển khai toàn công ty (17/05 – 30/06/2027)

| ID    | Task                                                                                          | Phụ thuộc | Hoàn thành khi                           | Model  |
| ----- | --------------------------------------------------------------------------------------------- | --------- | ---------------------------------------- | ------ |
| P6-01 | 👤 Thí điểm đầy đủ 1 chi nhánh trọn 1 kỳ công (FaceID, điều động, cảnh báo, đơn, bảng công)   | P5-02     | Kế toán tính lương từ bảng công hệ thống | –      |
| P6-02 | Sửa lỗi & cải tiến từ thí điểm                                                                | P6-01     | Không còn lỗi mức cao                    | Sonnet |
| P6-03 | Tài liệu đào tạo theo vai trò (chỉ huy, HC, quản lý, kế toán) + FAQ                           | P6-01     | –                                        | Haiku  |
| P6-04 | Kế hoạch mở rộng theo đợt (chi nhánh), công cụ đăng ký khuôn mặt hàng loạt tại buổi tập trung | P6-01     | –                                        | Sonnet |
| P6-05 | 👤 Mở rộng hai miền, ngừng bảng công Excel                                                    | P6-04     | 100% mục tiêu chấm trên hệ thống         | –      |
| P6-06 | Phát hành app lên Google Play (nội bộ) / App Store (nếu có iPhone), cập nhật OTA              | P6-02     | Cài từ store                             | Haiku  |

## C — Gộp quản lý hợp đồng vào BVSV (12/2026 – 2027)

Theo [ADR 0002](adr/0002-gop-hop-dong-vao-bvsv.md). Tiền tố commit `[C1-01]`… Mốc: tắt app hợp đồng cũ trước 31/01/2027; nghiệm thu chạy với kỳ công thí điểm khoảng 4/2027 (CN8, CN9, VietinBank, Indovina). Model: Opus cho mô hình dữ liệu, tính giá trị theo ngày, nghiệm thu theo giờ, bảng lương; Sonnet cho API/màn hình/báo cáo.

| ID    | Task                                                                                                                                                                                                                                                           | Phụ thuộc | Hoàn thành khi                                                                      | Model  |
| ----- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------- | ----------------------------------------------------------------------------------- | ------ |
| C0-01 | Ghi kế hoạch vào docs (ADR 0002; 01, 04, 06, 07, 08, 09) và PROGRESS                                                                                                                                                                                           | –         | Tài liệu và PROGRESS có C0–C7                                                       | Sonnet |
| C1-01 | Migration Prisma: `customer_branches`, `service_types`, `contracts`, `contract_amendments`, `contract_lines`, cột `sites.customer_branch_id`, `post_requirements.contract_line_id`; hàm thuần giá trị theo ngày + trạng thái + mốc hết hạn ở `packages/shared` | P1-04     | Migration chạy; test thuần xanh                                                     | Opus   |
| C1-02 | API `contracts` (quyền `contracts.read/write`, phạm vi theo chi nhánh Sao Vàng, nhật ký): hợp đồng, phụ lục, dòng, chi nhánh khách, loại dịch vụ, giá trị theo ngày                                                                                            | C1-01     | Test tích hợp: 1 HĐ 2 phụ lục, giá trị tháng đúng theo từng ngày; ngoài phạm vi 404 | Sonnet |
| C1-03 | Khung antd: cài antd, theme trắng + xanh tím than (sáng/tối), bọc `ConfigProvider`                                                                                                                                                                             | –         | Trang antd hiển thị đúng theme, không kính mờ                                       | Sonnet |
| C1-04 | Màn `/quan-tri/hop-dong` (danh sách, chi tiết, phụ lục, dòng HĐ, giá trị theo ngày) + `/quan-tri/hop-dong/chi-nhanh-khach`, `/loai-dich-vu` bằng antd                                                                                                          | C1-02/03  | Nhập tay được 1 HĐ có 2 phụ lục                                                     | Sonnet |
| C1-05 | Worker cảnh báo hết hạn 90/60/30 ngày qua `notify()`                                                                                                                                                                                                           | C1-01     | Mỗi mốc báo một lần cho phụ trách; test                                             | Sonnet |
| C1-06 | Chuyển khung trang (menu, header, đăng nhập) sang antd; tài liệu đính kèm HĐ qua `storage`                                                                                                                                                                     | C1-03     | Menu/đăng nhập antd, màn cũ vẫn chạy                                                | Sonnet |
| C2    | Nối định biên: dòng HĐ sinh `PostRequirement`; báo cáo định biên HĐ so với quân số; tiêu chuẩn khách hàng kiểm khi điều động                                                                                                                                   | C1        | Đổi phụ lục thì định biên và cảnh báo thủng đổi theo                                | Opus   |
| C3    | Nhập HĐ mới (tay/Excel) + 6 báo cáo thay app cũ, xuất Excel                                                                                                                                                                                                    | C2        | HĐ đang hiệu lực đã nhập, người dùng app cũ chuyển sang                             | Sonnet |
| C4    | Nghiệm thu theo giờ, biên bản PDF đúng mẫu, quy tắc giảm trừ, duyệt, xác nhận + bằng chứng, chuyển kế toán. 👤 Hỏi khách: trừ theo tỷ lệ hay phạt riêng                                                                                                        | C2, P5    | Kỳ tháng 4 của CN thí điểm khớp đối chiếu thủ công                                  | Opus   |
| C5    | ✅ (chi phí, doanh thu, hiệu quả, phải thu theo tháng + nhập thanh toán cũ). Phải thu, chi phí 5 nhóm, mức lương ước tính, lợi nhuận quản trị. 👤 Hỏi khách: chi phí quản lý nhập từng HĐ hay phân bổ                                                                                                                                       | C4        | Báo cáo hiệu quả khớp sổ kế toán một tháng                                          | Sonnet |
| C6    | Chứng chỉ có hạn, đào tạo, kiểm tra mục tiêu, KPI chi nhánh                                                                                                                                                                                                    | C5        | Theo phạm vi khách chọn                                                             | Sonnet |
| C7    | ✅ bảng lương theo mẫu kế toán (docs/ops/luong-chi-phi.md): khoản trừ chi tiết, đơn vị chi, kênh chi CK1–CK5/TM, kế hoạch chi, xuất Excel, nhập hồ sơ từ bảng lương cũ. Khách đã trả lời đơn vị chi và CK1–CK5; không phạt thiếu giờ/công                                                                                                                                                                       | C5        | Bảng lương một tháng của CN thí điểm khớp bảng kế toán                              | Opus   |

## D — Bổ sung theo Đề án Smart Operations (12/2026 – 2027)

Rút ra từ bảng đối chiếu 12 nhóm menu ở PROGRESS. Đề án ghi rõ không cần làm hết cùng lúc; thứ tự đề xuất D3 → D1 → D6 → D4 → D2 → D7 → D8, còn tiền lương/chi phí/chứng chỉ đi theo C5–C7. D5 là phần chứng chỉ và đào tạo của C6, tách ra để tính tiến độ.

| ID  | Task                                                                                                                                                                                                                 | Phụ thuộc    | Hoàn thành khi                                                                 | Model  |
| --- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------ | ------------------------------------------------------------------------------ | ------ |
| D1 ✅ | Nhân sự mở rộng: hợp đồng lao động (số, loại, thời hạn, nhắc hết hạn), tiếp nhận nhân sự mới, trạng thái "dự phòng", tiêu chuẩn thể chất (tuổi, chiều cao, cân nặng, sức khỏe), màn Nhân sự nghỉ việc                | P1-09        | Nhập được HĐLĐ cho nhân viên; lọc nhân sự dự phòng; nghỉ việc có lý do và ngày | Sonnet |
| D2 ✅ | Kiểm tra tiêu chuẩn của khách hàng trước khi điều động (độ tuổi, chứng chỉ, kinh nghiệm; kho tiền, áp tải, CCTV): chặn hoặc cảnh báo có ngoại lệ được duyệt                                                          | C2, D1, D5   | Điều người không đạt tiêu chuẩn bị chặn, ngoại lệ có người duyệt và lưu vết    | Opus   |
| D3 ✅ | Ca trực và công: loại hình ca (24/24, ca 8 giờ, hành chính, tăng cường, áp tải, đặc thù), bàn giao ca, QR tại mục tiêu, ký hiệu bảng công mở rộng (ốm, không lương, đào tạo, trực tăng cường…), lịch trực theo tháng | P2-01, P2-08 | Bàn giao ca có biên bản; bảng công hiện đủ ký hiệu theo đề án                  | Sonnet |
| D4 ✅ | Kiểm soát chất lượng: kiểm tra mục tiêu, phản ánh khách hàng, sự cố an ninh, theo dõi khắc phục, thi đua khen thưởng                                                                                                 | P4-02        | Ghi và đóng được một phản ánh/sự cố; cảnh báo phản ánh chưa xử lý              | Sonnet |
| D5 ✅ | Chứng chỉ và đào tạo (phần của C6): chứng chỉ có hạn, kế hoạch và kết quả đào tạo, huấn luyện PCCC và CNCH, nhắc hết hạn 90/60/30                                                                                    | D1           | Nhắc đúng mốc; báo cáo chứng chỉ sắp hết hạn                                   | Sonnet |
| D6 ✅ | Báo cáo bắt buộc còn thiếu trong 20 báo cáo của đề án (mục XII): chất lượng, tuyển dụng, ổn định nhân sự theo mục tiêu, giờ làm thêm, chênh lệch công hợp đồng và thực tế…, xuất Excel/PDF, so sánh kỳ               | P5-03, C4    | Mỗi báo cáo lọc theo phạm vi, xuất được, khớp số liệu nguồn                    | Sonnet |
| D7 ✅ | Quản trị: màn Phạm vi quản lý dữ liệu, xuất dữ liệu Excel chung, sao lưu và khôi phục (cùng P0-11)                                                                                                                   | P1-02        | Xem được ai thấy dữ liệu nào; khôi phục thử thành công từ bản sao lưu          | Sonnet |
| D8 ✅ | KPI quản lý chi nhánh (đề án mục XIII): bộ chỉ số 100 điểm, xếp loại, giải trình                                                                                                                                     | D4, C5       | Điểm một chi nhánh một tháng tính được, có phần giải trình                     | Sonnet |
| D9 ✅ | Trang tổng hợp "Tiêu chuẩn nhân viên bảo vệ": bảng tiêu chuẩn theo mục tiêu, số nhân viên chưa đạt, sửa nhanh, bật menu (đặc tả docs/10 §10.1) | D2 | Menu mở đúng trang, liệt kê được người chưa đạt kèm lý do | Sonnet |
| D10 ✅ | Huấn luyện PCCC và CNCH: khóa huấn luyện, độ phủ chứng chỉ theo mục tiêu, danh sách đến hạn; diễn tập định kỳ nếu khách xác nhận (docs/10 §10.2) | D5 | Tạo khóa, ghi danh, kết quả đạt sinh chứng chỉ, độ phủ mục tiêu cập nhật | Sonnet |
| D11 ✅ | Quản lý ca thay thế: yêu cầu thay khi nghỉ phép/bỏ ca, gợi ý ứng viên, lệnh điều động, theo dõi tới khi chấm đủ (docs/10 §10.3) | D3, D2 | Duyệt đơn nghỉ sinh yêu cầu; chọn người thay sinh lệnh; chấm vào thì tự `covered` | Opus |
| D12 | Yêu cầu đặc thù của khách hàng: bảng `customer_requirements` theo khách/hợp đồng/mục tiêu, thừa kế, hiển thị cho cán bộ (docs/10 §10.4) | C1 | Thêm yêu cầu cho khách, mục tiêu con thấy kèm nhãn thừa kế, có nhật ký | Sonnet |

## P7 — Mở rộng (lên kế hoạch chi tiết sau)

Bảo vệ tự xem công qua Zalo/web, tuần tra điểm NFC/QR, API sang phần mềm lương, AI đọc CCCD/CV, máy chấm công cố định.

---

## Tổng hợp theo model

| Model    | Số task | Task                                                                               |
| -------- | ------- | ---------------------------------------------------------------------------------- |
| Opus     | 12      | P0-04, P0-05, P1-02, P1-08, P2-03, P2-07, P2-08, P2-10, P3-01, P3-09, P4-01, P5-06 |
| Sonnet   | 49      | Còn lại (trừ task 👤 và Haiku)                                                     |
| Haiku    | 7       | P0-02, P0-03, P1-15, P2-14, P3-07, P6-03, P6-06                                    |
| 👤 Khách | 5       | P0-08, P0-10, P2-15, P6-01, P6-05 (+ duyệt ở P0-06/07/09/12)                       |

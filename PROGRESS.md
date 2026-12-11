# PROGRESS — BVSV (Chấm công Bảo vệ Sao Vàng)

Theo dõi tiến độ. Chi tiết từng task (phụ thuộc, tiêu chí hoàn thành, model) ở [docs/09-ke-hoach-trien-khai.md](docs/09-ke-hoach-trien-khai.md).

**Trạng thái:** ⬜ chưa làm · 🟡 đang làm · ✅ xong · ⏸ tạm ngưng · ⛔ bị chặn · 👤 cần khách hàng

## Tổng quan

| Giai đoạn                              | Tiến độ | Ghi chú                                                                 |
| -------------------------------------- | ------- | ----------------------------------------------------------------------- |
| P0 — Chuẩn bị & xác minh               | 0/13    | Đã có bộ tài liệu kế hoạch; P0-06 mockup, P0-07 đặc tả rút gọn đang làm |
| P1 — Nền tảng & danh mục               | 0/16    |                                                                         |
| P2 — Chấm công lõi + khóa + giải trình | 0/15    |                                                                         |
| P3 — FaceID + điều động + chốt lẻ      | 0/10    |                                                                         |
| P4 — Cảnh báo & giám sát trực ca       | 0/7     |                                                                         |
| P5 — Báo cáo & xuất lương              | 0/6     |                                                                         |
| P6 — Triển khai toàn công ty           | 0/6     |                                                                         |
| P7 — Mở rộng                           | –       | Lên kế hoạch sau P6                                                     |

## Đang làm

- Kế tiếp: P0-13 demo trên iMac (hướng dẫn đã có ở docs/ops/imac-demo-setup.md, phiên Claude trên iMac đang thực hiện), P0-06/07 (mockup, đặc tả) chờ khách duyệt. P0-05 PoC khuôn mặt hoãn theo yêu cầu chủ dự án.

- P0-06 mockup app chỉ huy + web quản trị (đưa khách tham khảo).
- P0-07 đặc tả chức năng rút gọn để khách duyệt.

## Đã hoàn thành

- **P0-01** khung monorepo (api, worker, web, shared, ui; mobile và face là chỗ giữ chỗ): `pnpm i`, build, lint, typecheck, test, format đều xanh; `GET /health` trả ok.
- **P0-02** môi trường dev không Docker: `.env.example`, `pnpm env:check`, hướng dẫn `docs/ops/dev-setup.md` (chưa dựng thử MySQL/Redis trên máy sạch).
- **P0-03** CI GitHub Actions (`.github/workflows/ci.yml`): format, lint, typecheck, test, build.

- **P0-04** schema Prisma đầy đủ (32 bảng) + 2 migration (`init`, `events_append_only` có trigger chặn UPDATE/DELETE lượt chấm) + seed (vai trò, cây tổ chức, admin) + ADR 0001 (module, sự kiện bất biến, phạm vi quyền). Đã chạy thử trên MariaDB 10.11; **chưa thử trên MySQL 8.4** (collation `utf8mb4_0900_ai_ci`). ADR chờ chủ dự án duyệt.

- **P1-04 (một phần)** vỏ giao diện web `apps/web`: đăng nhập (mô phỏng), layout kính/HUD tone vàng có menu nhóm + ngăn kéo + thanh dưới cho điện thoại, Tổng quan, Cây tổ chức (Công ty → 3 miền → chi nhánh), Nhân sự (lọc, tìm không dấu, phân trang), Khách hàng & mục tiêu. Dữ liệu giả ở `apps/web/lib/mock.ts`, chờ nối API (P1-01/06/07/09). Đã thêm tiếp (dữ liệu giả ở `lib/ops-mock.ts`): Bảng trực ca, Cảnh báo, Điều động, Bảng công, Đơn giải trình (duyệt nhiều cấp), Kỳ công, Nhật ký, Mẫu ca, Phân ca, Báo cáo, Tài khoản & quyền, Cấu hình; thanh dưới điện thoại: Trực ca · Cảnh báo · Duyệt đơn · Nhân sự · Thêm. Đã có thêm: ⌘K tìm nhanh, giao diện sáng/tối (lưu trình duyệt), `DataTable` dùng chung (sắp xếp, phân trang, chọn nhiều; P1-05 phần web, chưa có lọc server/saved views). Các màn vận hành vẫn dùng dữ liệu giả, chờ endpoint API.

- **P1-01/02/03 (API)** đăng nhập JWT + refresh xoay vòng, khóa tạm khi sai, đổi mật khẩu, guard mặc định chặn, quyền `module.action`, scope thuần ở `packages/shared` (ma trận test) và điều kiện lọc Prisma, nhật ký nối chuỗi hash + lệnh kiểm (`audit:verify`). 20 test api + 15 shared xanh (dùng kho bộ nhớ). **Chưa chạy với MySQL 8.4 thật**; không cần migration mới. Chi tiết và quyết định: [docs/ops/xac-thuc-va-phan-quyen.md](docs/ops/xac-thuc-va-phan-quyen.md).
- **P1-14 (một phần)** app chỉ huy `apps/mobile` (Expo SDK 58 + expo-router, tối tone vàng kính/HUD). Đã nối API thật (để `EXPO_PUBLIC_API_URL` trống thì chạy dùng thử bằng dữ liệu giả): đăng nhập (JWT + refresh token trong secure store, tự refresh, khôi phục phiên), mục tiêu/vị trí, bảng ca có định biên, chấm vào/ra QR+ảnh/chọn tay/từ xa (camera thật, GPS, tải ảnh, idempotencyKey), hàng đợi offline lưu bền và gửi lại, điều động đột xuất (tạo/xác nhận/hủy), đơn giải trình khi ca đã khóa, cảnh báo thủng vị trí (nhận, đóng, điều người thay, thông báo, badge), tìm nhân sự theo cấp chỉ huy/khu vực. Chưa có: FaceID (hoãn), push thật, hủy lượt chấm trên app, kiểm tra lệch giờ + SQLite offline (P2-07), duyệt thiết bị mới. Chưa thử trên điện thoại thật. Chi tiết: `apps/mobile/README.md`.

- **API dữ liệu theo phạm vi** (cây đơn vị, khách hàng/mục tiêu/vị trí gác, nhân sự + biên chế + tạo mới có mã hóa CCCD, mẫu ca, phân ca) + khóa tạm/thu hồi phiên/cache scope chuyển sang Redis. 28 test tích hợp mới trên MariaDB 10.11 thật (ma trận ai thấy gì, 404 ngoài phạm vi, che CCCD, access log, chuỗi audit song song), 50 test api xanh. Không thêm migration. Danh sách endpoint và quyết định: [docs/ops/xac-thuc-va-phan-quyen.md](docs/ops/xac-thuc-va-phan-quyen.md). Chưa làm: màn web/app nối các endpoint này, giao mục tiêu/ủy quyền (P1-16), điều động (P3-05).

- **P2-03 (API) chấm công**: lượt chấm QR + ảnh, chọn tay (lý do, hạn mức tháng), từ xa chốt lẻ, idempotent, kiểm cửa sổ ca/geofence/khóa/chồng ca trong transaction, hủy (`void`) trước khóa, tính lại công ngày, bảng ca có định biên theo vị trí, lưu ảnh qua lớp storage. Luật thời gian ca và tính công thuần ở `packages/shared` (`shift-time.ts`). 13 test tích hợp (MariaDB) + 12 test thuần. Chi tiết: [docs/ops/cham-cong-api.md](docs/ops/cham-cong-api.md). Chưa làm: khuôn mặt (P3), điều động đột xuất, khóa tự động, đơn giải trình, bảng công, cảnh báo.

- **Điều động đột xuất, khóa công tự động, đơn giải trình nhiều cấp**: xem [docs/ops/cham-cong-api.md](docs/ops/cham-cong-api.md). Gói mới `@bvsv/core` (tính công ngày + khóa công, dùng chung API và worker); worker chạy `lock-due` mỗi phút. 85 test api (MariaDB) xanh. Chưa có: bảng công/kỳ công, cảnh báo, khuôn mặt.
- **Bảng công/kỳ công và cảnh báo (P2-12 API, P4-01..03 API)**: bảng công theo khoảng ngày, nhật ký vết, kỳ công (chốt nháp/chính thức). Cảnh báo thủng vị trí: worker `scan-alerts` mỗi phút, tự đóng khi đủ người, leo thang 15/30 phút (cán bộ → hành chính chi nhánh → trưởng phòng/lãnh đạo), nhận/chuyển người (liên kết điều động)/đóng kèm lý do, thông báo trong ứng dụng; xem [docs/ops/cham-cong-api.md](docs/ops/cham-cong-api.md). 95 test api (MariaDB) xanh. Chưa có: cảnh báo phụ (chấm trùng, ngoài vùng, lạm dụng chọn tay), push/Zalo, khuôn mặt, xuất Excel kế toán.
- **Quản lý tài khoản (API)**: danh sách/tạo/sửa/khóa/mở khóa/đặt lại mật khẩu, gán vai trò theo đơn vị và mục tiêu cho cán bộ, theo phạm vi, chống nâng quyền, khóa có hiệu lực ngay; xem [docs/ops/xac-thuc-va-phan-quyen.md](docs/ops/xac-thuc-va-phan-quyen.md). 102 test api (MariaDB) xanh.
- **Bắt đổi mật khẩu lần đầu**: cột `must_change_password` + migration; tài khoản mới/đặt lại mật khẩu bị chặn 403 `password_change_required` cho tới khi tự đổi; xem docs/ops/xac-thuc-va-phan-quyen.md. 103 test api xanh.
- **Nhân viên tự đăng ký (API)**: `POST /auth/register` bằng SĐT + CCCD khớp hồ sơ, tạo tài khoản chưa có vai trò, giới hạn tần suất, lỗi chung chống dò; `GET /users?noRole=true` cho quản lý cấp quyền; xem docs/ops/xac-thuc-va-phan-quyen.md. 107 test api xanh. Chưa có OTP xác minh SĐT.
- **Form danh mục nhập tay (web)**: khách hàng (thêm/sửa, liên hệ), mục tiêu (chi nhánh phụ trách, tọa độ, bán kính, chốt lẻ, ngừng hoạt động), vị trí gác (thêm/sửa), nhân sự (thêm, sửa, điều chuyển đơn vị, gán/điều chuyển/kết thúc biên chế), mẫu ca (sửa, ngừng/dùng lại). Chỉ web, dùng API có sẵn; nút chỉ hiện khi có quyền `sites.write`/`people.write`/`shifts.write`. Chưa thử trên trình duyệt với DB thật.
- **Thẻ QR, định biên, ngày lễ (API + web)**: `GET /employees/qr-cards?ids=` (in thẻ, ghi nhật ký truy cập), `POST /employees/:id/qr/rotate` (đổi mã, thẻ cũ vô hiệu); định biên `GET /sites/:id/requirements`, `POST /posts/:id/requirements`, `PATCH|DELETE /requirements/:id` (chặn chồng thứ + khoảng ngày, chỉ xóa dòng chưa hiệu lực); ngày lễ `GET|POST /holidays`, `PATCH|DELETE /holidays/:date`. Web: `/quan-tri/the-qr` (in thẻ 86×54 mm, hàng loạt), `/quan-tri/dinh-bien`, lịch ngày lễ thật ở Mẫu ca (bỏ dữ liệu giả). Không thêm migration. Chưa có test tích hợp cho 3 nhóm endpoint này (máy làm việc không có MySQL/MariaDB).

- **Trang trực ca cán bộ làm lại (web `/`)**: chỉ được giao 1 mục tiêu thì không hiện ô chọn; lưới nhân viên theo lịch ca (ảnh hoặc chữ cái đầu, tên, icon trạng thái); bấm vào mở popup Chấm công / Báo nghỉ / Đổi ca; cách chấm (Thủ công / Khuôn mặt / QR, thêm Từ xa ở chốt lẻ) chọn ở đầu trang, lưu trình duyệt; thủ công = lưu luôn. Lấy vị trí điện thoại, xa quá bán kính thì cảnh báo; lượt chấm ngoài bán kính vẫn ghi, gắn cờ và mở cảnh báo cho hành chính kèm khoảng lệch. API mới: báo nghỉ/đổi ca/ảnh nhân viên, phương thức `face` (chưa so khớp, gắn cờ `face_unverified`); migration `20261211160000_roster_absence`. 115 test api (MariaDB) xanh. Chưa thử trên điện thoại thật. Ảnh hồ sơ tải ở Nhân sự → Sửa.
- **Lệnh điều động nhân sự + ô chọn có tìm kiếm (web)**: bản xem trực tuyến `/quan-tri/dieu-dong/[id]` và PDF in ký theo mẫu công ty (ảnh 3x4, trích ngang lý lịch, người được thay, ca trực, lý do, khối ký); cấu hình tiêu đề/căn cứ/người ký/logo ở Cấu hình; hồ sơ nhân sự sửa được ngày sinh, SĐT, cấp CCCD, trình độ văn hóa, địa chỉ (theo quyền) và tải ảnh chân dung. Mọi ô chọn trên web (trừ trang trực ca) dùng `components/select.tsx`: tìm không dấu, bàn phím, giữ `required`. Gợi ý người điều động ưu tiên rảnh, gần mục tiêu trong bán kính (quy tắc `dispatchRadiusKm`, mặc định 30 km), cùng chi nhánh, cùng miền (`GET /dispatches/candidates`). Lệnh không in chức vụ/tên người ký (ký tay, đóng dấu), có logo mặc định. Migration `20261211131700_dispatch_letter`. 117 test api (MariaDB) + 34 shared xanh. Chi tiết: [docs/ops/cham-cong-api.md](docs/ops/cham-cong-api.md).

- **Góp ý giao diện đợt 2 (11/12)**: không tự phóng to khi chạm ô nhập trên điện thoại; ô ngày/giờ không tràn khung trên iOS; sửa lỗi giờ đề nghị đơn giải trình (API nhận ISO có múi giờ, web gửi UTC); dropdown tìm kiếm render ra `<body>` nên không lệch/bị che; liên kết giữa các màn (cảnh báo / bảng trực ca / trực ca → điều động điền sẵn mục tiêu/ngày/ca, tạo xong có nút quay lại trang bắt đầu; bảng trực ca ↔ phân ca ↔ định biên theo `?site=`); bộ lọc trang Phân ca (tìm không dấu theo mục tiêu/mã/nhân viên, chi nhánh, ca, chỉ mục tiêu còn ngày trống); lỗi khóa Google Maps hiện thành thông báo trên form thay vì chỉ ở console.

- **Thông báo: chuông + Web Push (P2-13, đổi Expo → PWA)**: chuông dùng chung ở header trang điểm danh `/` và `/quan-tri` (mọi tài khoản, không cần quyền cảnh báo): số chưa đọc, 30 dòng gần nhất có tên mục tiêu/ca/nhân viên, bấm mở đúng trang, đọc hết; nút "Bật thông báo trên máy này" + "Gửi thử". PWA (`manifest`, `sw.js`, biểu tượng) + Web Push (`web-push`, khóa VAPID ở `.env`); `notify()` ở `@bvsv/core` ghi chuông rồi đẩy tới máy, nên cảnh báo/leo thang từ worker cũng lên điện thoại. Thêm thông báo còn thiếu: chấm ngoài bán kính → hành chính chi nhánh; đơn chờ duyệt → người duyệt bước hiện tại. Migration `20261211180000_push_subscriptions`. 133 test api (MariaDB) + test `describeNotice` xanh. Chưa thử trên điện thoại thật; iPhone phải thêm vào màn hình chính. Xem docs/ops/cham-cong-api.md mục "Thông báo".
- **Xin người bù**: chỉ huy mục tiêu (không có quyền điều động) bấm "Xin người bù" trên trang trực ca → cảnh báo `staff_request` báo cán bộ nghiệp vụ + hành chính chi nhánh, xử lý bằng lệnh điều động; tab/link Điều động ẩn với vai trò không có `dispatch.write`. Xem docs/ops/cham-cong-api.md.
- **Điều động gắn cảnh báo**: lệnh điều động tạo ở đâu cũng tự gắn vào yêu cầu xin người bù và cảnh báo thủng vị trí của ca, chặn điều dư (409), đủ thì cảnh báo "đã xử lý"; trang trực ca chọn vị trí gác khi chấm vào người được điều tới, nút "Trả về" người điều dư, hiện lại trạng thái từng vị trí. Bảng trực ca quản trị tách nhóm theo lịch / điều động tới (link lệnh) / trực thay. Trang Định biên: một ô tìm + danh sách mục tiêu kèm số vị trí, số dòng định biên.

- **Báo cáo tổng quan (web)**: `/quan-tri/bao-cao` thay dữ liệu giả bằng `GET /reports/summary` (quyền `reports.read`, theo phạm vi): lọc tháng hoặc khoảng tùy ý (tối đa 93 ngày), miền/chi nhánh, mục tiêu; ô số (tỷ lệ đủ người, ca thiếu người, thủng vị trí, điều động + xin người bù, tổng công), biểu đồ tỷ lệ đủ người theo ngày (đánh dấu ngày có thủng/điều động), bảng theo chi nhánh, theo mục tiêu (thiếu nhiều nhất trước), chi tiết theo ngày. Không thêm migration. 4 test thuần + 4 test tích hợp (MariaDB) xanh. Chỉ xem trên web; xuất Excel chờ mẫu của khách. Cách tính: docs/ops/cham-cong-api.md mục "Báo cáo tổng quan".

## Bị chặn / chờ khách hàng

- P0-08: trả lời câu hỏi 🔴/🟠 ở [docs/08](docs/08-quyet-dinh-va-cau-hoi.md) (quan trọng nhất: Q1 phạm vi tự xây, Q2 quy mô, Q5 mã NV, Q15 máy chủ, Q21 repo public) và gửi dữ liệu mẫu.
- P0-10: thuê server tại VN cho chạy thật (demo tạm trên iMac, P0-13), tên miền, tài khoản Google Play.

## Quyết định đã chốt

- 2026-12-10: **Không dùng Docker**: MySQL 8.4, Redis 7 cài native; api/worker/web/face chạy bằng pm2.
- 2026-12-10: Góp ý của khách về đặc tả: cây tổ chức Công ty → VP đại diện miền Bắc/Trung/Nam → Chi nhánh (bỏ cấp Đội, cán bộ gắn chi nhánh); khung giờ chấm cài đặt theo ca (vd. 6h–8h, 17h–22h), không phải khung khóa; không đặt điện thoại cố định tại chốt; thêm tìm nhân sự theo cấp chỉ huy/khu vực, bảng công chọn kỳ tùy ý, Zalo/SMS cho hành chính và lãnh đạo (docs/08 D14–D17).
- 2026-12-10: **Demo tạm trên iMac** (Cloudflare Tunnel, dữ liệu giả); chạy thật trên **server thuê tại Việt Nam**; không dùng Vercel cho phần lõi.
- 2026-12-10: Làm việc trên nhánh **`main`**, commit thẳng, không mở PR.
- 2026-12-10: Người dùng hằng ngày là **cán bộ chỉ huy chấm công hộ tại cơ sở** (app mobile); admin/quản lý dùng **desktop là chính**, có theo dõi trên điện thoại.
- 2026-12-10: Giao diện **tone vàng**, phong cách **kính/HUD giống Sugami**.
- 2026-12-10: Lấy `sugami_erp` làm mẫu stack, quy ước và cấu trúc tài liệu; task chia theo model Claude (đa số Sonnet).
- 2026-12-11: Luồng tài khoản: nhập danh sách nhân viên từ Excel trước; sau đó admin (hoặc người dùng, sẽ hỏi lại về tự đăng ký) tạo tài khoản rồi liên kết với một nhân viên cụ thể (mỗi nhân viên một tài khoản).
- 2026-12-11: Điều động ưu tiên người cùng khu vực, gần mục tiêu trong bán kính cấu hình được (mặc định 30 km). Lệnh in không có dòng chức vụ/tên người ký (ký, đóng mộc tay).
- 2026-12-11: Lệnh điều động xem trực tuyến + xuất PDF để in ký; **không gửi mail từ hệ thống** (in, ký xong người dùng tự gửi khách). Mọi ô chọn (select) trên web phải tìm kiếm được.
- 2026-12-11: **Điểm danh bằng web, bỏ app Expo.** Trang điểm danh mobile-first ở `/` trong `apps/web`; quản trị ở `/quan-tri/...`. "Face" = chụp ảnh khuôn mặt qua camera trình duyệt, server so khớp (không phải Face ID). `apps/mobile` giữ lại, ngừng phát triển. Sau đăng nhập chuyển theo vai trò. Xem docs/08 D3.
- 2026-12-11: Người đến do điều động/trực thay được chấm vào lúc tới (tới hết ca), không tính muộn.
- 2026-12-11: Chỉ huy mục tiêu không tự điều động; gửi yêu cầu bù người để cán bộ nghiệp vụ/hành chính tạo lệnh (chủ dự án chọn).
- 2026-12-11: Thông báo đẩy dùng **Web Push qua PWA** cho cả `/` và `/quan-tri` (không dùng Expo push); iPhone phải thêm vào màn hình chính (docs/08 D21).
- 2026-12-11: Trang trực ca: chấm ngoài bán kính **không chặn**, chỉ gắn cờ + cảnh báo cho quản lý; chọn tay không bắt lý do; chỉ chọn tay tự do (không gắn ca) tính hạn mức. Tọa độ mục tiêu: tìm địa chỉ bằng Google Places API (New) gọi từ máy chủ (`GOOGLE_MAPS_API_KEY`, hạn chế theo IP), bản đồ xem trước bằng Maps JS (`NEXT_PUBLIC_GOOGLE_MAPS_KEY`, hạn chế theo referrer), giống anylearn.

## Nhật ký

| Ngày       | Task      | Commit        | Ghi chú                                                                                                                  |
| ---------- | --------- | ------------- | ------------------------------------------------------------------------------------------------------------------------ |
| 2026-12-10 | –         | –             | Tạo bộ tài liệu kế hoạch từ biên bản khảo sát 26/11/2026                                                                 |
| 2026-12-10 | P0-01..03 | (xem git log) | Khung monorepo, môi trường dev không Docker, CI                                                                          |
| 2026-12-10 | P1-04     | (xem git log) | Vỏ web: đăng nhập, layout, cây tổ chức, nhân sự, khách hàng & mục tiêu (dữ liệu giả)                                     |
| 2026-12-10 | P1-14     | (xem git log) | Khung app chỉ huy (Expo): ca hiện tại, chấm QR/tay, chấm hộ từ xa, điều động đột xuất, tìm người, cảnh báo (dữ liệu giả) |

## Nhập Excel (P1-13)

**Đã xong (trên `main`):** parser + kiểm tra từng dòng cho file nhân viên (`DSNV`, kèm sheet `Tổng hợp` để gán khách hàng cho chi nhánh) và file khách hàng; mã hóa CCCD; ghi DB idempotent (đã chạy thử hai lần trên MySQL, lần hai không tạo thêm); tài khoản cán bộ nghiệp vụ tạo ở trạng thái khóa + vai trò `field_officer` + gắn mục tiêu; CLI (`--commit`, `--region`, `--mapping`); file xlsx giả; màn hình web `/nhap-excel` (tải lên → xem trước/lỗi → xác nhận; bật bằng `IMPORT_ENABLED=1`); tài liệu `docs/nhap-du-lieu-excel.md`. Chạy thử khô trên file thật: 359 nhân viên hợp lệ, 2 dòng thiếu CCCD, 20 cảnh báo (SĐT/ngày).

**Còn lại:**

- Đã chốt với chủ dự án (10/12): khách hàng là đối tượng riêng, tạo khách trước rồi gán chi nhánh của khách vào (`customerBranches` trong `--mapping`, hoặc sheet `Tổng hợp`); không cần hỏi khách thuộc chi nhánh Sao Vàng nào. `CNx` lấy từ tên cán bộ, mặc định dưới miền MN. Trang Nhân sự và Khách hàng đã đọc từ DB (`/api/people`, `/api/customers`).
- Chưa có màn hình tạo/sửa khách hàng và gán chi nhánh trên web (hiện qua file mapping).
- Route upload của web chưa có xác thực (chờ P1-01): đổi sang kiểm quyền `people.write`.
- Chưa có `docs/ops/du-lieu-ca-nhan.md`.
- File thật không commit; để ngoài git (`private-data/`).
  | 2026-12-10 | P1-01 | (xem git log) | Web: nhập PR #1 (trang đăng nhập Ca đêm), nối đăng nhập thật với API, chặn trang quản trị khi chưa có phiên |
  | 2026-12-10 | P1-04/05 | (xem git log) | Web: ⌘K, sáng/tối, DataTable dùng chung (áp dụng ở Nhật ký, Điều động, Đơn giải trình, Tài khoản) |
  | 2026-12-10 | P1-06/08/04 | (xem git log) | Web nối API thật: Tổng quan, Cây tổ chức (thêm miền/chi nhánh, ngừng/bật), Mẫu ca (tạo), Phân ca (tuần, xếp/hủy ca). Còn dữ liệu giả: trực ca, cảnh báo, điều động, bảng công, đơn giải trình, nhật ký, báo cáo, tài khoản, cấu hình |
  | 2026-12-10 | P2-05/06 (web) | (xem git log) | Web: Bảng trực ca theo mục tiêu từ API board (định biên, vào/ra, tự làm mới 30 giây); Nhật ký chấm công = lịch sử chấm của người dùng + hủy lượt chấm nhầm |
  | 2026-12-10 | P3-05 (web) | (xem git log) | Web: Điều động nối API (tạo lệnh theo tên hoặc mã QR thẻ, xác nhận/từ chối/hủy, lọc theo chiều đến/đi/cần xác nhận) |
  | 2026-12-10 | P2-10/11 (web) | (xem git log) | Web: Đơn giải trình nối API (lập đơn 5 loại, duyệt/từ chối/hủy, nhật ký bước); Cấu hình: sửa luồng duyệt thật, quy tắc khác vẫn minh họa |
  | 2026-12-10 | P2-12 (web) | (xem git log) | Web: Bảng công nối API (theo tháng/ngày/khoảng tùy ý, lọc đơn vị, tìm tên, phân trang, nhật ký vết 1 ngày công); Kỳ công nối API (tạo, kiểm tra, chốt nháp, mở lại, chốt chính thức) |
  | 2026-12-10 | P4-02 (web) | (xem git log) | Web: Cảnh báo nối API (nhận, điều người thay bằng lệnh điều động, đóng/bỏ qua kèm lý do), panel cảnh báo ở Bảng trực ca và Tổng quan, chuông thông báo trong ứng dụng, số đếm động ở menu |
  | 2026-12-11 | P1-16 (web) | (xem git log) | Web: màn Quản lý tài khoản (danh sách, tạo, khóa/mở khóa, đặt lại mật khẩu, gán vai trò theo đơn vị, giao mục tiêu). Đã nối API thật (gán vai trò/mục tiêu qua PATCH thay toàn bộ phần trong phạm vi); đường dẫn gom ở `apps/web/lib/users-api.ts` |
  | 2026-12-11 | P1-01 (web) | (xem git log) | Web: màn bắt buộc đổi mật khẩu lần đầu (cờ `mustChangePassword`) và trang Đổi mật khẩu tự nguyện |
  | 2026-12-11 | P1-16 (web) | (xem git log) | Web: liên kết tài khoản với nhân viên (chọn nhân viên khi tạo, liên kết/gỡ ở chi tiết); Nhân sự có cột Tài khoản và nút Tạo tài khoản điền sẵn; sửa lỗi tên nhân viên (`fullName`) ở Phân ca, Điều động, Đơn giải trình |
  | 2026-12-11 | P3-05 (web) | (xem git log) | Web: Điều động có tab 'Tìm người theo khu vực' (mục tiêu/ngày/ca/lý do → miền → chi nhánh → chỉ huy → nhân viên kèm tình trạng rảnh/có ca/đã bị điều, chọn nhiều và điều động). Tình trạng suy ra từ lịch ca + lệnh điều động; chưa có API 'nhân viên rảnh' riêng |
  | 2026-12-11 | P1-16 (web) | (xem git log) | Web: tự đăng ký (trang /dang-ky từ màn đăng nhập, SĐT + CCCD + mật khẩu), màn 'Tài khoản đang chờ quản lý cấp quyền' khi permissions rỗng, bộ lọc 'Chưa có vai trò' ở Quản lý tài khoản (noRole=true) |
  | 2026-12-11 | P1-14 (web) | (xem git log) | Web: trang điểm danh mobile-first ở `/` (thay app Expo): chọn mục tiêu, bảng ca + định biên, chấm vào/ra bằng QR + ảnh khuôn mặt (camera trình duyệt) + GPS, chọn tay, chấm hộ từ xa (chốt lẻ), điều động, đơn giải trình, cảnh báo, hàng đợi offline (localStorage, cùng idempotencyKey), đổi mật khẩu; quản trị chuyển sang `/quan-tri/...`, đăng nhập chuyển theo quyền. Chưa thử với API/camera thật; quét QR trực tiếp cần BarcodeDetector (Chrome Android), trình duyệt khác nhập mã thẻ |
  | 2026-12-11 | P1-04 (web) | (xem git log) | Web: route nhập Excel kiểm quyền `people.write` qua access token (bỏ công tắc IMPORT_ENABLED); admin nhập được ngay sau khi đăng nhập |
  | 2026-12-11 | P1-04 (web) | (xem git log) | Sửa: nhập Excel xong danh sách nhân sự trống tới 5 phút vì phạm vi quyền cache trong Redis không biết chi nhánh/mục tiêu mới; route gọi `POST /api/people/import-done` để làm mới. Màn hình nhập ghi rõ "chưa ghi" sau bước Kiểm tra và tóm tắt kết quả ghi |
  | 2026-12-11 | P1-04 (api) | (xem git log) | Bỏ cache phạm vi cho tài khoản cấp đơn vị (admin, lãnh đạo, hành chính, kế toán): luôn tính lại từ DB. Cache 5 phút chỉ còn cho cán bộ nghiệp vụ/chỉ huy mục tiêu. CI GitHub chỉ chạy tay |
  | 2026-12-11 | P2-02 / P5 (api+web) | (xem git log) | Phân ca theo tháng và Excel (F-32): API `GET /roster/month-export`, `POST /roster/month-import` (xem trước rồi `commit=1`; file là nguồn đúng cho nhân viên có trong file, từ hôm nay; có lỗi thì không ghi; ca đã có lượt chấm không hủy được); web Phân ca có tab 'Theo tháng và Excel' (lưới tháng, sửa ô, tải/nhập Excel). Xuất bảng công cho kế toán: `GET /timesheet/export` (quyền `timesheet.export`, ghi nhật ký), nút 'Xuất Excel' ở Bảng công. Chưa chạy test tích hợp với DB (máy này không có MySQL); đã có test build/parse file Excel |
  | 2026-12-11 | P1-16/P2 (quyền & quy tắc) | (xem git log) | Quyền, ủy quyền, quy tắc, nhật ký: bảng `settings` (migration `20261211120300`); `GET/PUT /rules` (dung sai muộn/sớm, hạn lập đơn, hạn mức chọn tay; đọc ở chấm công, đơn, tính công qua `loadRules`, biến môi trường cũ chỉ còn là mặc định); `/delegations` (tạo, xem, thu hồi; người nhận chỉ nhận PHẠM VI, tối đa 90 ngày, xóa cache phạm vi); `/audit-logs`, `/audit-logs/verify`, `/access-logs` (quyền `audit.read`, chỉ admin); `GET /roles` kèm danh sách quyền. Web: Vai trò & quyền (chỉ xem), Ủy quyền, Cấu hình quy tắc thật, Nhật ký hệ thống. Test tích hợp `governance.int.test.ts` viết nhưng CHƯA chạy được (môi trường soạn thảo không có MySQL): cần chạy trên máy có DB. Quyền mới `delegations.write` (lãnh đạo, TP HC, HC chi nhánh) cần `pnpm db:seed` để cập nhật vai trò |
  | 2026-12-11 | P2-02 (api+web) | (xem git log) | Phân ca tháng: nút 'Sao chép từ 4 tuần trước' (`POST /roster/month-copy`, xem trước rồi `commit=1`; chỉ thêm ca, bỏ qua ngày đã qua/nhân viên không còn đi làm/ca đã xếp nơi khác). Chưa có test tích hợp DB
  | 2026-12-11 | P2-xx (web+api) | (xem git log) | Sửa: bấm ô công ở Bảng công bị crash vì `flags` của lượt chấm có thể là `{list, distanceM}` (không phải mảng); API trail luôn trả mảng chuỗi, web chịu được dữ liệu lạ. Ô không có công hiện ký hiệu (V vắng, TC thiếu chấm, P phép, L lễ) thay vì '0', chú thích ở dưới bảng
  | 2026-12-11 | P2-02 (web) | (xem git log) | Phân ca cho đỡ làm tay: tuần = chọn nhiều nhân sự × nhiều ngày một lần (tối đa 500 ca); tháng = tick nhân viên + chọn ca + thứ trong tuần rồi 'Xếp hàng loạt' (chỉ điền ô trống từ hôm nay)
  | 2026-12-11 | P2-13 (api+worker+web) | (xem git log) | Chuông thông báo cho trang điểm danh và quản trị, Web Push qua PWA (đăng ký máy, gửi thử, tự xóa máy hết hạn), báo chấm ngoài bán kính và đơn chờ duyệt; cần sinh khóa VAPID trên iMac. |
  | 2026-12-11 | P2-02 (db+api+web) | (xem git log) | Tự xếp ca theo định biên: `POST /roster/month-autofill` trả bản nháp (không ghi), thuật toán thuần ở `roster/autofill.ts` có test (ca theo hợp đồng `only` bắt buộc, `prefer` ưu tiên, tối đa 1 ca/ngày và 6 ngày liên tiếp, chia đều số ca, xác định không ngẫu nhiên, báo ca còn thiếu). Hồ sơ nhân viên có 'Ca theo hợp đồng' (migration 20261211190000_employee_shift_rule: `shift_rule`, `preferred_shift_id`). Web: nút 'Tự xếp theo định biên' ở tab tháng, nháp màu vàng sửa được rồi 'Lưu bản nháp'. Chưa chạy được migration/test tích hợp trên DB thật (máy này không có MySQL): cần `pnpm db:deploy` trên iMac

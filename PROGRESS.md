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

- **P1-04 (một phần)** vỏ giao diện web `apps/web`: đăng nhập (mô phỏng), layout kính/HUD tone vàng có menu nhóm + ngăn kéo + thanh dưới cho điện thoại, Tổng quan, Cây tổ chức (Công ty → 3 miền → chi nhánh), Nhân sự (lọc, tìm không dấu, phân trang), Khách hàng & mục tiêu. Dữ liệu giả ở `apps/web/lib/mock.ts`, chờ nối API (P1-01/06/07/09). Đã thêm tiếp (dữ liệu giả ở `lib/ops-mock.ts`): Bảng trực ca, Cảnh báo, Điều động, Bảng công, Đơn giải trình (duyệt nhiều cấp), Kỳ công, Nhật ký, Mẫu ca, Phân ca, Báo cáo, Tài khoản & quyền, Cấu hình; thanh dưới điện thoại: Trực ca · Cảnh báo · Duyệt đơn · Nhân sự · Thêm. Chưa có: ⌘K, sáng/tối, bảng dữ liệu dùng chung (P1-05), mọi thao tác chưa nối API.

- **P1-01/02/03 (API)** đăng nhập JWT + refresh xoay vòng, khóa tạm khi sai, đổi mật khẩu, guard mặc định chặn, quyền `module.action`, scope thuần ở `packages/shared` (ma trận test) và điều kiện lọc Prisma, nhật ký nối chuỗi hash + lệnh kiểm (`audit:verify`). 20 test api + 15 shared xanh (dùng kho bộ nhớ). **Chưa chạy với MySQL 8.4 thật**; không cần migration mới. Chi tiết và quyết định: [docs/ops/xac-thuc-va-phan-quyen.md](docs/ops/xac-thuc-va-phan-quyen.md).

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

## Nhật ký

| Ngày       | Task      | Commit        | Ghi chú                                                                              |
| ---------- | --------- | ------------- | ------------------------------------------------------------------------------------ |
| 2026-12-10 | –         | –             | Tạo bộ tài liệu kế hoạch từ biên bản khảo sát 26/11/2026                             |
| 2026-12-10 | P0-01..03 | (xem git log) | Khung monorepo, môi trường dev không Docker, CI                                      |
| 2026-12-10 | P1-04     | (xem git log) | Vỏ web: đăng nhập, layout, cây tổ chức, nhân sự, khách hàng & mục tiêu (dữ liệu giả) |

## Nhập Excel (P1-13), bàn giao cho thread mới

**Đã xong (trên `main`):** trường DB mới (migration `20261210000200_import_fields`), mã hóa AES-256-GCM + HMAC cho CCCD (`packages/db/src/crypto.ts`), gói `packages/importer`: chuẩn hóa ngày/CCCD/SĐT, đọc xlsx streaming, parser file nhân viên (`DSNV`) và file khách hàng, báo cáo lỗi không lộ dữ liệu cá nhân, sinh file xlsx giả (`pnpm --filter @bvsv/importer fixtures`), hàm ghi DB (`commit.ts`), CLI (`src/cli.ts`: `employees|customers <file> [--commit] [--region MN]`), 6 test xanh.

**Chưa làm / chưa kiểm chứng:**

- `commit.ts` và CLI **chưa chạy thử với DB** (chưa có test tích hợp); cần chạy thử trên MySQL 8.4 với file giả.
- Chưa tạo User cho cán bộ nghiệp vụ và UserSite (hiện chỉ lấy hậu tố `CNx` để tạo chi nhánh).
- Chưa đọc sheet `Tổng hợp` để gán khách hàng cho từng chi nhánh (hiện gom vào khách `CHUA-PHAN-LOAI`).
- Chưa có tài liệu `docs/nhap-du-lieu-excel.md`, `docs/ops/du-lieu-ca-nhan.md`; chưa cập nhật docs/09 (thêm task màn hình nhập Excel trên web sau P1-01/02/05).
- Câu hỏi cần chủ dự án: CHI NHÁNH trong file nhân viên là chi nhánh của khách hàng; `CNx` là chi nhánh Sao Vàng nào, thuộc miền nào; khách hàng nào ứng với chi nhánh nào.
- File thật không được commit; để ngoài git (thư mục `private-data/` đã ignore).

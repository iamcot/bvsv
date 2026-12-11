# CLAUDE.md — BVSV (Chấm công Bảo vệ Sao Vàng)

Hệ thống chấm công cho công ty dịch vụ bảo vệ: hàng ngàn bảo vệ tại hàng trăm mục tiêu, hai miền Bắc – Nam, nhiều chi nhánh. Cán bộ nghiệp vụ/quản lý mục tiêu chấm công hộ trên app mobile (FaceID, QR, chọn tay, chấm hộ từ xa). Nguyên tắc cốt lõi: **ngày nào chốt công ngày đó**, khóa tự động, sửa công chỉ qua đơn giải trình được duyệt, có nhật ký vết.

Claude viết toàn bộ code và **commit thẳng lên `main`** (không mở PR, theo yêu cầu chủ dự án). Chủ dự án (iamcot) xem lại qua lịch sử commit và PROGRESS.

## Đọc trước khi làm

1. [`PROGRESS.md`](PROGRESS.md): trạng thái hiện tại, việc đang làm, việc bị chặn.
2. [`docs/09-ke-hoach-trien-khai.md`](docs/09-ke-hoach-trien-khai.md): định nghĩa từng task, phụ thuộc, tiêu chí hoàn thành, **model Claude phù hợp**.
3. Tài liệu liên quan trong [`docs/`](docs/README.md) (nghiệp vụ, kiến trúc, mô hình dữ liệu, module).

## Quy trình mỗi task

1. Chọn task ⬜ tiếp theo có đủ phụ thuộc ✅ (hoặc task chủ dự án chỉ định). Không làm task 👤 thay khách hàng; chỉ chuẩn bị hướng dẫn.
2. Dùng model ghi ở cột **Model** của task (Opus / Sonnet / Haiku). Task Sonnet gặp vấn đề thiết kế chưa có trong `docs/` thì dừng, ghi câu hỏi vào PROGRESS hoặc chuyển sang Opus.
3. Làm trên `main`: `git pull` trước, đánh 🟡 trong PROGRESS khi bắt đầu nếu task kéo dài nhiều phiên.
4. Làm task, viết test, chạy `pnpm lint && pnpm typecheck && pnpm test`. Chỉ push khi tất cả xanh; `main` phải luôn chạy được.
5. Trong commit cuối của task (hoặc commit `[progress]` ngay sau): cập nhật `PROGRESS.md` (✅, hash commit, Nhật ký, bảng Tổng quan) và sửa `docs/` nếu thiết kế thay đổi.
6. Commit message: `[P1-04] Short description` (tiếng Anh); thân commit ghi tiêu chí hoàn thành đã đạt và cách kiểm tra.
7. Quyết định mới hoặc thông tin khách hàng cung cấp → ghi vào "Quyết định đã chốt" của `PROGRESS.md` và `docs/08-quyet-dinh-va-cau-hoi.md`.

## Tech stack

- TypeScript strict, pnpm workspaces + Turborepo.
- `apps/web`: Next.js (App Router), Tailwind, shadcn/ui, TanStack Table/Query, React Hook Form + Zod. Trang điểm danh (`/`) và màn hình quản trị (`/quan-tri`) cho Hành chính, Ban lãnh đạo, Kế toán.
- Điểm danh cho cán bộ là **web mobile-first ở `/`** trong `apps/web` (camera trình duyệt, quét QR, GPS, hàng đợi offline đơn giản); trang quản trị ở `/quan-tri`. "Face" = chụp ảnh khuôn mặt, server so khớp (không phải Face ID). `apps/mobile` (Expo) giữ lại trong repo nhưng **ngừng phát triển** (quyết định 11/12/2026).
- `apps/api`: NestJS (modular monolith). `apps/worker`: BullMQ (khóa công, cảnh báo, báo cáo, thông báo).
- `services/face`: dịch vụ nhận diện khuôn mặt (Python, ONNX), chỉ gọi nội bộ từ API.
- `packages/db`: Prisma + **MySQL 8.4** (`utf8mb4_0900_ai_ci`). `packages/shared`: Zod schema, kiểu, tiện ích thời gian ca. `packages/ui`.
- Redis 7, file (ảnh chấm công, ảnh hồ sơ) trên object storage S3-compatible qua lớp `storage`.
- **Không dùng Docker.** MySQL 8.4 và Redis 7 cài native; api/worker/web/face chạy bằng **pm2** (như Sugami). Demo trên iMac, chạy thật trên **máy chủ thuê tại Việt Nam** (dữ liệu sinh trắc học là dữ liệu cá nhân nhạy cảm).
- Lưu file: driver `local` cho dev/demo, `s3` (S3-compatible) cho chạy thật.

## Quy ước

- Code, tên biến, commit: tiếng Anh. Giao diện, tài liệu `docs/`, PROGRESS: tiếng Việt.
- Thời gian lưu UTC (`DATETIME(3)`), hiển thị và tính ca theo `Asia/Ho_Chi_Minh`. **Giờ chấm công lấy giờ máy chủ**; giờ thiết bị chỉ dùng khi đồng bộ offline và phải qua kiểm tra lệch giờ.
- Ca qua đêm thuộc **ngày bắt đầu ca** (`work_date`).
- **Không bao giờ sửa công trực tiếp.** Mọi lượt chấm là `attendance_event` (append-only). Công ngày (`attendance_day`) là dữ liệu tính lại từ sự kiện. Sửa công = sự kiện điều chỉnh sinh ra từ đơn giải trình đã duyệt.
- Dữ liệu đã khóa (`locked_at`) chỉ thay đổi qua đơn giải trình. Kiểm tra khóa ở API **và** trong transaction, không chỉ ở giao diện.
- Mọi truy vấn nghiệp vụ đi qua **phạm vi quyền** (`scope`): người dùng chỉ thấy nhân sự/mục tiêu thuộc đơn vị mình quản lý + nhân sự được điều động tới mục tiêu mình trong thời gian điều động.
- Dữ liệu cá nhân (CCCD, ảnh khuôn mặt, vector khuôn mặt, địa chỉ): mã hóa cột nhạy cảm, che số CCCD theo quyền, ghi nhật ký truy cập. **Không commit dữ liệu thật**; dữ liệu mẫu phải là dữ liệu giả.
- Không commit secret. `.env` chỉ có trên máy chạy; cập nhật `.env.example` khi thêm biến.

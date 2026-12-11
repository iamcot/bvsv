# 3. Kiến trúc & tech stack

## 3.1 Sơ đồ tổng thể

```
  Cán bộ chỉ huy tại cơ sở          Quản lý / Hành chính / Lãnh đạo / Kế toán
  (dùng hằng ngày)                  (desktop là chính, điện thoại để theo dõi)
  ┌───────────────────────┐         ┌──────────────────────────────────────┐
  │ Web điểm danh (/)        │         │ Web (Next.js) – responsive           │
  │ Chấm công: Face · QR · │         │ Tổng quan realtime · Nhân sự ·       │
  │ chọn tay · từ xa       │         │ Mục tiêu · Phân ca · Điều động ·     │
  │ Cảnh báo · Đơn · Offline│        │ Duyệt đơn · Bảng công · Báo cáo      │
  └──────────┬────────────┘         └──────────────────┬───────────────────┘
             │ HTTPS + push (FCM/APNs)                 │ HTTPS + SSE (realtime)
             └──────────────────┬──────────────────────┘
                     ┌──────────▼─────────────────────────────┐
                     │ API (NestJS, modular monolith)          │
                     │ auth/scope · org · people · sites ·     │
                     │ roster · attendance · lock · requests · │
                     │ dispatch · alerts · timesheet · audit   │
                     └──┬───────────┬──────────────┬──────────┘
                        │           │              │ gRPC/HTTP nội bộ
              ┌─────────▼──┐ ┌──────▼─────┐ ┌──────▼───────────────┐
              │ MySQL 8.4  │ │ Redis 7    │ │ Face service (Python)│
              │ sự kiện,   │ │ queue,     │ │ detect · embed ·     │
              │ công, hồ sơ│ │ cache, SSE │ │ liveness · match     │
              └─────▲──────┘ └──────▲─────┘ └──────────────────────┘
                    │               │
              ┌─────┴───────────────┴──────────────┐    ┌───────────────────┐
              │ Worker (BullMQ)                     │──▶│ Object storage S3  │
              │ khóa công theo lịch · quét thủng    │    │ (ảnh chấm công,    │
              │ vị trí · leo thang cảnh báo · tính  │    │ ảnh hồ sơ, CCCD)   │
              │ công · xuất Excel · push/Zalo/SMS   │    └───────────────────┘
              └─────────────────────────────────────┘
```

## 3.2 Tech stack

| Lớp                 | Lựa chọn                                                                                                                                                                                    | Lý do                                                                                                      |
| ------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------- |
| Ngôn ngữ            | TypeScript toàn bộ (trừ face service)                                                                                                                                                       | Giống Sugami; chung kiểu FE/BE/mobile                                                                      |
| Monorepo            | pnpm workspaces + Turborepo                                                                                                                                                                 | `apps/web`, `apps/mobile`, `apps/api`, `apps/worker`, `services/face`, `packages/*`                        |
| Web                 | Next.js (App Router) + Tailwind + shadcn/ui, TanStack Table/Query                                                                                                                           | Như Sugami; giao diện kính/HUD tone vàng                                                                   |
| Điểm danh           | **Web Next.js mobile-first** ở `/` (camera trình duyệt `getUserMedia`, quét QR, GPS, hàng đợi offline bằng IndexedDB/localStorage); chụp ảnh khuôn mặt gửi server so khớp (`services/face`) | Điểm danh không nặng, không cần app riêng; chốt 11/12/2026. `apps/mobile` (Expo) giữ lại, ngừng phát triển |
| Backend             | NestJS                                                                                                                                                                                      | Như Sugami                                                                                                 |
| ORM / DB            | Prisma + **MySQL 8.4**                                                                                                                                                                      | Như Sugami; đủ cho vài ngàn NV × 2–3 lượt/ngày (~200k sự kiện/tháng)                                       |
| Queue               | Redis + BullMQ                                                                                                                                                                              | Lịch khóa công, quét thủng vị trí mỗi phút, leo thang cảnh báo                                             |
| Realtime web        | Server-Sent Events qua Redis pub/sub                                                                                                                                                        | Bảng điều khiển trực ca cập nhật tức thì, đơn giản hơn WebSocket                                           |
| Nhận diện khuôn mặt | Face service Python: **InsightFace (ArcFace) ONNX** + mô hình anti-spoofing (MiniFASNet)                                                                                                    | Tự chủ dữ liệu sinh trắc học, không phí theo lượt; P0-PoC so với dịch vụ eKYC trong nước                   |
| Push                | Expo Push → FCM/APNs; dự phòng Zalo ZNS/SMS                                                                                                                                                 | Cảnh báo thủng vị trí phải tới được                                                                        |
| Lưu file            | S3-compatible (nhà cung cấp tại VN) qua lớp `storage`                                                                                                                                       | Ảnh chấm công ~50KB × ~150k ảnh/tháng ≈ 7–8 GB/tháng                                                       |
| Auth                | Session cookie (web), token có hạn + refresh gắn thiết bị (mobile); RBAC + scope tự quản                                                                                                    | Như Sugami, thêm ràng buộc thiết bị                                                                        |
| Test                | Vitest, Playwright (web), Maestro (mobile e2e)                                                                                                                                              |                                                                                                            |

## 3.3 Nhận diện khuôn mặt

**Luồng đăng ký (enroll):** Hành chính hoặc cán bộ chụp 3–5 ảnh chính diện của nhân viên (có hướng dẫn trên app: đủ sáng, không khẩu trang/mũ) → face service kiểm tra chất lượng, tính vector 512 chiều → lưu vector (mã hóa) + 1 ảnh tham chiếu. Nhân viên ký **văn bản đồng ý xử lý dữ liệu sinh trắc học** (bản giấy chụp lại hoặc ký trên app).

**Luồng chấm (verify 1:N trong phạm vi):**

1. App phát hiện khuôn mặt trên thiết bị (ML Kit), kiểm tra kích thước/độ nét, tự chụp khi đạt.
2. Gửi ảnh crop + ngữ cảnh (mục tiêu, ca, GPS) lên API.
3. API lấy **tập ứng viên** = nhân viên đã xếp ca tại mục tiêu này hôm nay + nhân viên trong phạm vi cán bộ + điều động tới (thường < 300).
4. Face service: liveness (chống ảnh chụp màn hình/ảnh in) → embedding → cosine similarity với tập ứng viên.
5. Kết quả: khớp rõ (≥ ngưỡng cao) → ghi nhận; vùng xám → cán bộ xác nhận chọn người + gắn cờ; không khớp → từ chối, gợi ý QR.
6. Tổng < 2 giây trên 4G.

**Offline:** app lưu ảnh + giờ thiết bị + giờ đơn điệu (monotonic) + GPS vào hàng đợi; khi có mạng gửi lên, server khớp lại và đánh dấu `offline_synced`; nếu lệch giờ > 5 phút hoặc khớp thất bại → chờ Hành chính xác minh.

**Ngưỡng và đánh giá:** P0-PoC đo FAR/FRR trên ~50 người tình nguyện với điện thoại tầm trung, ánh sáng ngày/đêm, có/không mũ bảo vệ.

## 3.4 Chống gian lận (tổng hợp)

| Gian lận                       | Biện pháp                                                                               |
| ------------------------------ | --------------------------------------------------------------------------------------- |
| Chấm cho người vắng mặt        | FaceID + liveness; QR bắt buộc chụp kèm ảnh; báo cáo tỉ lệ chấm tay/từ xa theo cán bộ   |
| Chấm bù ngày cũ                | Cửa sổ chấm do server quyết định; giờ server; khóa tự động                              |
| Đổi giờ điện thoại khi offline | Monotonic clock + so lệch khi sync; lượt chấm offline bị gắn cờ                         |
| Chấm từ nhà                    | GPS cán bộ trong geofence mục tiêu; phát hiện mock location (Android)                   |
| Dùng tài khoản cán bộ khác     | Tài khoản gắn tối đa 1–2 thiết bị đã duyệt; đăng nhập thiết bị mới cần Hành chính duyệt |
| Sửa dữ liệu trong DB           | Sự kiện append-only, audit log có hash nối chuỗi; quyền DB tách biệt                    |
| Người đã nghỉ vẫn được chấm    | Khóa ngay khi đổi trạng thái; vector khuôn mặt bị vô hiệu                               |

## 3.5 Hạ tầng

- **Demo:** chạy tạm trên iMac như Sugami (pm2 + Cloudflare Tunnel, MySQL/Redis native), chỉ dữ liệu giả.
- **Chạy thật: máy chủ thuê tại Việt Nam** (VPS/cloud trong nước, Q15): 4 vCPU, 8–16 GB RAM, 200 GB SSD đủ giai đoạn đầu; face service chạy CPU (ONNX) được, ~50–100 ms/ảnh.
- **Không dùng Docker**: MySQL 8.4 và Redis 7 cài native; `web`, `api`, `worker`, `face` (Python venv) chạy bằng pm2, tự bật lại khi lỗi/khởi động máy.
- Tên miền (Q16), HTTPS, sao lưu MySQL hằng đêm + bật versioning storage, thử khôi phục hằng tháng.
- Giám sát: health check, cảnh báo khi worker quét thủng vị trí ngừng chạy (cảnh báo không tới là rủi ro lớn nhất).

## 3.6 Bảo mật & dữ liệu cá nhân

- Cơ sở pháp lý: Luật Bảo vệ dữ liệu cá nhân số 91/2025/QH15 (hiệu lực 01/01/2026) và Nghị định 356/2025/NĐ-CP. Dữ liệu sinh trắc học và CCCD là **dữ liệu cá nhân nhạy cảm**: cần đồng ý của nhân viên, thông báo mục đích, biện pháp bảo vệ, đánh giá tác động xử lý dữ liệu (khách hàng lập hồ sơ, đội phát triển hỗ trợ – task 👤).
- Mã hóa cột: số CCCD (AES-GCM, kèm hash để tìm), vector khuôn mặt, địa chỉ. Ảnh CCCD lưu bucket riêng, link ký hạn ngắn.
- Phân quyền xem dữ liệu nhạy cảm riêng (`people.sensitive.read`), mọi lần xem đầy đủ CCCD/ảnh CCCD ghi log truy cập.
- Thời hạn lưu: ảnh chấm công 12–24 tháng (Q17), dữ liệu công lưu lâu dài; xóa vector khuôn mặt khi nhân viên nghỉ + hết thời hạn đối soát.
- **Repo `iamcot/bvsv` hiện để public**: không commit dữ liệu thật, cân nhắc chuyển private.

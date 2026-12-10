# ADR 0001: Kiến trúc module, sự kiện bất biến và phạm vi quyền

Trạng thái: đề xuất (10/12/2026), chốt khi chủ dự án duyệt. Liên quan: [docs/03](../03-kien-truc.md), [docs/04](../04-mo-hinh-du-lieu.md), task P0-04.

## 1. Module NestJS (modular monolith)

Mỗi module có `*.module.ts`, controller mỏng, service chứa luật nghiệp vụ. Module chỉ gọi module khác qua service được export, không đọc bảng của nhau.

| Module       | Việc chính                                   | Task                |
| ------------ | -------------------------------------------- | ------------------- |
| `auth`       | đăng nhập web/app, phiên, thiết bị           | P1-01               |
| `scope`      | tính phạm vi quyền, guard + interceptor      | P1-02               |
| `org`        | đơn vị, khách hàng, mục tiêu, vị trí, mẫu ca | P1-06..08           |
| `people`     | hồ sơ, CCCD, thẻ QR, trạng thái, khuôn mặt   | P1-09..12           |
| `roster`     | phân ca, điều động                           | P2-01, P3-05        |
| `attendance` | ghi lượt chấm, tính công ngày, khóa          | P2-03, P2-08, P2-09 |
| `requests`   | đơn giải trình, luồng duyệt                  | P2-10               |
| `alerts`     | cảnh báo thiếu người, leo thang              | P4-01               |
| `timesheet`  | kỳ công, bảng công, xuất Excel               | P4-06, P5           |
| `audit`      | nhật ký nối chuỗi hash, nhật ký truy cập     | P1-03               |

Luật thuần (tính ca, cửa sổ chấm, tính công) nằm ở `packages/shared`, không phụ thuộc Nest/DB, để test kín và dùng lại ở app mobile (kiểm tra nhanh phía máy).

## 2. Sự kiện bất biến

- `attendance_events` chỉ INSERT. Chốt chặn ở **hai lớp**: ứng dụng không có hàm update/delete, và **trigger MySQL** từ chối UPDATE/DELETE (migration `events_append_only`, có test tích hợp).
- `attendance_days` là bảng suy ra, tính lại từ sự kiện + lịch ca; xóa được, tính lại được.
- Hủy lượt chấm = sự kiện `void`; sửa công sau khóa = sự kiện `adjust_*` mang `request_id` của đơn đã duyệt.
- Ghi lượt chấm chạy trong một transaction: khóa hàng `employees` (`SELECT ... FOR UPDATE`), kiểm tra không chồng ca, kiểm tra cửa sổ chấm và khóa theo **giờ máy chủ**, rồi INSERT. `idempotency_key` UNIQUE để gửi lại từ offline không tạo trùng.

## 3. Phạm vi quyền (scope)

Một người dùng thấy dữ liệu nếu mục tiêu/nhân viên nằm trong tập sau, tính tại thời điểm `t`:

1. Mục tiêu giao riêng (`user_sites` hiệu lực).
2. Mọi mục tiêu thuộc nhánh đơn vị của vai trò (`user_roles.org_unit_id` và con cháu).
3. Mục tiêu nhận qua ủy quyền hiệu lực (`delegations`).
4. Nhân viên được điều động tới mục tiêu trên trong thời gian điều động (`dispatches` đang `active`).

Thực hiện: hàm thuần `resolveScope(user, t)` ở `packages/shared` (có test ma trận quyền) → `ScopeService` trong API, cache Redis 5 phút → mọi truy vấn nghiệp vụ đi qua repository nhận `Scope` bắt buộc (không có đường tắt). Thiếu `Scope` là lỗi biên dịch, không phải lỗi chạy.

## 4. Khác biệt có chủ đích so với docs/04 bản đầu

- Khóa chính `CHAR(36)` UUID v7 (như Sugami) thay cho `BINARY(16)`: dễ đọc log, Prisma hỗ trợ sẵn.
- Cây đơn vị chỉ có `company`, `region` (Bắc/Trung/Nam), `branch`; không có cấp đội (góp ý khách 10/12/2026).
- Khung chấm vào/ra nằm ngay trên `shift_templates` (`checkin_from/to`, `checkout_from/to`), cài đặt được theo ca; `lock_after_min` là khung khóa, tách riêng.

## 5. Hệ quả

- Thêm một trigger là thêm một ràng buộc vận hành: khi cần sửa dữ liệu lỗi phải tạo sự kiện `void`/`adjust`, không "sửa tay trong DB". Đây là điều mong muốn.
- Trigger cần quyền `TRIGGER` khi migrate; user chạy ứng dụng không cần quyền này.
- MariaDB không hỗ trợ collation `utf8mb4_0900_ai_ci`; chạy thử cục bộ bằng MariaDB phải thay về `utf8mb4_unicode_ci` (chỉ để kiểm tra), môi trường thật dùng MySQL 8.4.

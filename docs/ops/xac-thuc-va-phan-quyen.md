# Xác thực và phân quyền theo phạm vi (P1-01, P1-02, P1-03)

## Đăng nhập

- `POST /api/auth/login` `{ username, password, client: "web"|"mobile", deviceId? }`. Web: refresh token nằm trong cookie `bvsv_rt` (httpOnly, SameSite=Lax, Path `/api/auth`), body chỉ có access token. Mobile: cả hai token trong body.
- Access token JWT HS256, 15 phút (`JWT_SECRET` bắt buộc ≥ 32 ký tự). Refresh token ngẫu nhiên, lưu **băm SHA-256** ở bảng `sessions`, 30 ngày, **dùng một lần** (xoay vòng); dùng lại token cũ bị từ chối.
- `POST /api/auth/refresh`, `POST /api/auth/logout` (thu hồi ngay access token của phiên), `POST /api/auth/change-password` (đăng xuất mọi phiên khác), `GET /api/auth/me` (người dùng, quyền, phạm vi).
- Sai `MAX_FAILED_LOGINS` (5) lần liên tiếp: khóa tạm `LOGIN_LOCKOUT_SEC` (15 phút) theo tên đăng nhập, trả 429 (trạng thái ở Redis). `users.status = locked` là khóa của quản trị.
- Mật khẩu băm scrypt (`@bvsv/db`). Lỗi sai tên/mật khẩu trả cùng một thông điệp, có băm giả để không lộ tài khoản tồn tại.

## Web (P1-01)

`apps/web/lib/auth.ts`: access token chỉ giữ trong bộ nhớ trình duyệt; refresh token ở cookie `bvsv_rt` (JS không đọc được). Trình duyệt gọi cùng origin `/api/*`, Next rewrite sang NestJS. `AuthProvider` ở layout quản trị gọi refresh + `/auth/me` khi tải trang, chưa có phiên thì chuyển về `/dang-nhap`. Các lời gọi refresh đồng thời được gộp vì refresh token dùng một lần. Đăng xuất gọi `/auth/logout` rồi về trang đăng nhập.

## Mặc định chặn

`AuthGuard` đăng ký toàn cục: mọi route phải có Bearer hợp lệ trừ khi đánh dấu `@Public()` (chỉ `/health` và login/refresh). Quyền khai báo bằng `@RequirePermissions('people.write')`; vai trò mang quyền dạng `module.action` (xem `packages/db/src/roles.ts`), `*` là mọi quyền. Controller lấy ngữ cảnh bằng `@Auth()` (user, permissions, scope).

## Phạm vi (scope)

Hàm thuần `resolveScope` ở `packages/shared/src/scope.ts` (có test ma trận). Quy tắc đã chốt khi cài đặt:

- Vai trò **cấp đơn vị** (`admin`, `leadership`, `hr_head`, `hr_branch`, `accountant`): thấy mọi mục tiêu của nhánh `user_roles.org_unit_id` và con cháu.
- Vai trò **cấp mục tiêu** (`field_officer`, `site_commander`): gắn chi nhánh nhưng **chỉ thấy mục tiêu được giao** ở `user_sites` còn hiệu lực theo ngày công giờ VN.
- Ủy quyền hiệu lực trong `[from_at, to_at)` cộng thêm quyền của người ủy quyền; **không chuỗi**.
- Nhân viên thấy được nếu thuộc đơn vị mình quản lý, hoặc có biên chế (`assignments`) / điều động `active` tới mục tiêu trong phạm vi.
- API: `scope/scope-where.ts` (`siteWhere`, `employeeWhere`, `orgUnitWhere`) là điều kiện Prisma bắt buộc cho repository nghiệp vụ. Ngữ cảnh cache **Redis 5 phút** (`ctx:<epoch>:<user>`) **chỉ cho tài khoản cấp mục tiêu** (cán bộ nghiệp vụ, chỉ huy mục tiêu); tài khoản cấp đơn vị (admin, lãnh đạo, hành chính, kế toán) luôn tính lại từ DB để thấy ngay dữ liệu vừa ghi (kể cả nhập Excel). Đổi cấu trúc (thêm/đổi mục tiêu, đơn vị) gọi `invalidateAll()` tăng `scope:epoch` nên có hiệu lực ngay; đổi quyền một người gọi `invalidate(userId)`. Khóa tạm đăng nhập và thu hồi phiên cũng nằm ở Redis (`REDIS_URL` bắt buộc khi `NODE_ENV=production`, dev không có thì dùng bộ nhớ).

### Phạm vi làm việc (lọc sẵn miền / chi nhánh)

- Web quản trị có ô **"Phạm vi làm việc"** ở header (điện thoại: hàng riêng dưới header). Chọn một miền / chi nhánh thì mọi trang danh sách chỉ hiện dữ liệu của nhánh đó: Tổng quan, Bảng trực ca, Cảnh báo, Điều động, Bảng công (cả xuất Excel), Đơn giải trình, Khách hàng & mục tiêu, Nhân sự, Định biên, Phân ca (tuần + tháng), Thẻ QR, Báo cáo tổng quan, và số trên menu (cảnh báo, đơn chờ duyệt). Trang có lọc thì hiện dòng "Đang xem: … · Xem tất cả".
- Mặc định = `homeUnitOf` (`packages/shared/src/scope.ts`): tổ tiên chung gần nhất của các vai trò cấp đơn vị. Vai trò ở gốc công ty (admin toàn hệ thống) → không lọc; hành chính 2 chi nhánh cùng miền → miền đó. `GET /auth/me` trả `homeUnitId`. Lựa chọn của người dùng lưu ở trình duyệt (`bvsv.workUnit.<userId>`, giá trị `all` = không lọc). Ô chọn ẩn khi phạm vi chỉ có một đơn vị (vd. HC một chi nhánh: API vốn đã chỉ trả chi nhánh đó).
- Cơ chế: trang thêm `?workUnit=<orgUnitId>` vào lời gọi danh sách (`useWorkUnit().scoped(path)`, `components/work-unit.tsx`). `AuthGuard` đọc tham số này **chỉ với GET** và `AuthContextService.load` thay scope bằng `narrowScope` (giao với scope đầy đủ, không bao giờ mở rộng quyền), **chỉ cho tài khoản văn phòng** (không cache); tài khoản cấp mục tiêu bỏ qua. Ghi/sửa luôn kiểm trên scope đầy đủ. Lời gọi không gắn `workUnit` (chi tiết một bản ghi, gợi ý người điều động, ô chọn mục tiêu trong form điều động / đơn giải trình, chuông thông báo, cây tổ chức) vẫn thấy toàn bộ phạm vi.
- Trang mới có danh sách theo phạm vi: bọc đường dẫn bằng `scoped(...)` và thêm `scoped` vào `PageHeader`.

## Nhật ký

`AuditService.append` nối chuỗi hash (`sha256(prevHash + nội dung chuẩn hóa)`) trong transaction khóa dòng cuối. Ghi: đăng nhập, đăng nhập sai (không lưu mật khẩu), đăng xuất, đổi mật khẩu. `pnpm --filter @bvsv/api audit:verify` (sau build) báo dòng đầu tiên bị sửa/xóa. `AuditService.logAccess` ghi `access_logs` khi xem dữ liệu nhạy cảm.

## Chưa làm

- Quản lý thiết bị mobile (duyệt thiết bị mới): login chỉ từ chối thiết bị đã `revoked` (P1-14).
- Trang quản trị người dùng/giao mục tiêu/ủy quyền (P1-16).
- Chưa chạy trên MySQL 8.4: test tích hợp chạy trên MariaDB 10.11 (`packages/db/scripts/setup-test-db.sh`).
- Ghi audit cho thay đổi dữ liệu nghiệp vụ nằm ở từng module khi viết.

## API dữ liệu theo phạm vi (P1-06..09, P1-08, P2-01 một phần)

Mọi truy vấn qua `siteWhere`/`employeeWhere`/`orgUnitWhere`. Ngoài phạm vi trả **404** (không lộ sự tồn tại); thiếu quyền trả 403. Mọi ghi đều vào nhật ký nối chuỗi.

| Nhóm                 | Endpoint                                                                                                                                                                                                                                                 | Quyền                                     |
| -------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------- |
| Cây đơn vị           | `GET/POST /api/org-units`, `PATCH /api/org-units/:id`                                                                                                                                                                                                    | `org.read` / `org.write` (hr_head, admin) |
| Khách hàng           | `GET /api/customers` (cây khách → chi nhánh khách → mục tiêu, của thread nhập Excel), `GET /api/customers/list` (phân trang), `POST/PATCH /api/customers`, `GET /api/customers/:id/groups`                                                               | `sites.read` / `sites.write`              |
| Mục tiêu, vị trí gác | `GET/POST /api/sites`, `GET/PATCH /api/sites/:id`, `GET/POST /api/sites/:id/posts`, `PATCH /api/posts/:id`                                                                                                                                               | `sites.read` / `sites.write`              |
| Nhân sự              | `GET /api/people` (danh sách rút gọn của thread nhập Excel); `GET/POST /api/employees`, `GET/PATCH /api/employees/:id` (`?reveal=cccd` cần `people.sensitive.read`, ghi access log), `POST /api/employees/:id/assignments`, `PATCH /api/assignments/:id` | `people.read` / `people.write`            |
| Mẫu ca               | `GET/POST /api/shift-templates`, `PATCH /api/shift-templates/:id` (dùng chung toàn công ty)                                                                                                                                                              | `shifts.read` / `shifts.write` (hr_head)  |
| Định biên            | `GET /api/sites/:id/requirements`, `POST /api/posts/:id/requirements`, `PATCH/DELETE /api/requirements/:id` | `sites.read` / `staffing.write` (chỉ admin) |
| Phân ca              | `GET /api/roster?from&to&siteId`, `POST /api/roster`, `DELETE /api/roster/:id`                                                                                                                                                                           | `roster.read` / `roster.write`            |

Quyết định khi cài đặt (chờ chủ dự án xác nhận nếu muốn khác):

- Chi nhánh của khách là node trong cây Khách hàng (`customer_branches`, `sites.customer_branch_id`), tách hẳn cây tổ chức Sao Vàng. Cột cũ `sites.group_name` không còn trên form (27/12/2026) nhưng vẫn giữ dữ liệu vì nhập Excel dùng để nhận ra mục tiêu đã có.
- Khách hàng chỉ hiện qua mục tiêu trong phạm vi; khách mới chưa có mục tiêu chỉ hiện với người có `sites.write`. Khách hàng dùng chung nên ai thấy được và có `sites.write` đều sửa được tên/liên hệ.
- Mã khách hàng và mã mục tiêu sửa được (người có `sites.write`, 11/12/2026): chỉ chữ không dấu, số, `- _ .`, tối đa 32 ký tự, không trùng (không phân biệt hoa thường). Mọi liên kết dùng id nên đổi mã không ảnh hưởng chấm công, phân ca, thẻ QR (thẻ QR gắn với nhân viên). Nhập Excel lần sau: không thấy mã cũ thì tìm lại khách theo tên, mục tiêu theo tên + chi nhánh của khách. Mã chi nhánh Sao Vàng (CN1…) chưa cho sửa vì file Excel nhận chi nhánh theo đuôi "- CN1" của tên cán bộ.
- Định biên (`post_requirements`) và số vị trí / số bảo vệ kế hoạch của mục tiêu chỉ người có `staffing.write` sửa; vai trò dựng sẵn không có quyền này nên chỉ quản trị hệ thống (`*`) sửa, các vai trò khác chỉ xem (chủ dự án, 11/12/2026).
- Mã nhân viên mặc định là CCCD (Q5): che còn 4 số cuối nếu thiếu `people.sensitive.read`. Tìm theo tên không dấu; tìm theo mã chỉ khớp đúng.
- Cán bộ nghiệp vụ/chỉ huy (cấp mục tiêu) chỉ thấy nhân viên có biên chế hoặc điều động tới mục tiêu được giao; người cùng chi nhánh mà chưa biên chế vào mục tiêu của họ thì không thấy.
- Nhân viên nghỉ/nghỉ ngang: đổi `qr_token`, kết thúc biên chế đang mở và giai đoạn làm việc.
- Một người chỉ có một biên chế cố định tại một thời điểm (trùng thì 409).
- Phân ca chỉ cho từ hôm nay (giờ VN); không xếp lại quá khứ, không hủy ca đã có lượt chấm (đi qua đơn giải trình). Người được điều động `active` tới mục tiêu xếp ca được.
- Test tích hợp `src/data.int.test.ts` cần `DATABASE_URL` trỏ DB tên `*_test` (xóa sạch dữ liệu); CI chưa có DB nên bỏ qua. Dựng DB: `packages/db/scripts/setup-test-db.sh`.

## Quản lý tài khoản (F-01..F-04)

Quyền `users.read` / `users.write` (quản trị `*` và Trưởng phòng Hành chính). Tất cả theo phạm vi: người thao tác chỉ thấy tài khoản có vai trò ở đơn vị trong phạm vi của mình hoặc được giao mục tiêu trong phạm vi (quản trị thấy hết); ngoài phạm vi trả 404.

- `GET /api/roles`: `[{ code, name, assignable, siteScoped }]` (`assignable` = người gọi được cấp vai trò này).
- `GET /api/users?q&status=active|locked&roleCode&page&pageSize`, `GET /api/users/:id` → `{ id, username, fullName, phone, status, employeeId, lastLoginAt, createdAt, roles: [{ roleCode, orgUnitId }], sites: [{ siteId, fromDate, toDate }] }`.
- `POST /api/users` `{ username (a-z0-9._-, 3-64), fullName, phone?, employeeId?, password?, roles: [{ roleCode, orgUnitId }], sites?: [{ siteId, fromDate, toDate? }] }`. Không gửi `password` thì sinh mật khẩu tạm 12 ký tự, trả **một lần** trong `temporaryPassword`. Người không phải quản trị phải gán ít nhất một vai trò.
- `PATCH /api/users/:id` `{ fullName?, phone?, employeeId?, roles?, sites? }`: `roles`/`sites` là **thay toàn bộ phần trong phạm vi của người sửa**; phần ngoài phạm vi (do cấp trên gán) được giữ nguyên. Có hiệu lực ngay (xóa cache ngữ cảnh).
- `POST /api/users/:id/lock` (đăng xuất mọi phiên ngay, token cũ bị từ chối), `POST /api/users/:id/unlock` (xóa đếm sai và khóa tạm), `POST /api/users/:id/reset-password` `{ password? }` → `{ id, username, temporaryPassword }` (đăng xuất mọi phiên). Lock/unlock sai trạng thái → 409.
- Chống nâng quyền: người không phải quản trị chỉ cấp `hr_branch`, `field_officer`, `site_commander`, `accountant`, tại đơn vị/mục tiêu trong phạm vi của mình (403 nếu vượt); không sửa/khóa tài khoản đang giữ vai trò cao hơn hoặc chính mình (403); quản trị không tự gỡ vai trò `admin` hay tự khóa. Chỉ vai trò cán bộ/chỉ huy được giao mục tiêu (400). `employeeId` phải trong phạm vi và chưa có tài khoản khác (409).
- Mọi thao tác ghi audit (`user.create|update|lock|unlock|reset_password`), không chứa mật khẩu. Chưa có: xóa tài khoản (chỉ khóa), quản lý thiết bị của tài khoản.

### Bắt đổi mật khẩu lần đầu

- Cột `users.must_change_password` (migration `20261211000000_must_change_password`). Bật khi tạo tài khoản qua `POST /api/users` và khi `reset-password` (kể cả khi quản trị tự nhập mật khẩu); tắt khi người dùng tự đổi mật khẩu. Tài khoản tạo bằng seed/script mặc định không bị ép.
- `POST /auth/login` và `/auth/refresh` trả thêm `mustChangePassword`; `GET /auth/me` trả `mustChangePassword`.
- Khi cờ bật, mọi API khác trả **403** `{ code: "password_change_required", message }`; chỉ `GET /auth/me`, `POST /auth/change-password`, `POST /auth/logout` dùng được. Client thấy cờ (hoặc mã lỗi này) thì chuyển tới màn đổi mật khẩu.
- `POST /auth/change-password` `{ oldPassword, newPassword (≥ 8) }` → 204; mật khẩu mới phải khác cũ (400), cờ xóa ngay (token hiện tại dùng tiếp được), các phiên khác bị đăng xuất.

### Nhân viên tự đăng ký (F-05)

- `POST /api/auth/register` (công khai) `{ cccd (12 số, hoặc CMND 9 số), phone, password (≥ 8) }` → 201 `{ username, message }`, **không** trả token (đăng nhập sau). So khớp: `persons.cccd_hash` (băm khóa, không giải mã) và SĐT trong hồ sơ (chuẩn hóa `+84…`/`84…` → `0…`); người đó phải có đúng một nhân viên đang làm và chưa có tài khoản.
- Khớp → tạo tài khoản: `username` = SĐT, `fullName` theo hồ sơ, gắn `employeeId`, **chưa có vai trò/mục tiêu nào** (đăng nhập được nhưng không có quyền, `/auth/me` trả `permissions: []`), `mustChangePassword = false` (người dùng tự đặt mật khẩu).
- Mọi thất bại (CCCD không có, SĐT lệch, đã có tài khoản, trùng SĐT) trả cùng `400 { code: "register_failed" }`; quá nhiều lần → `429 { code: "too_many_attempts" }` (theo IP 10 lần/15 phút và theo CCCD 5 lần/giờ, chỉnh bằng `REGISTER_MAX_PER_IP`, `REGISTER_MAX_PER_CCCD`). Audit `user.self_register` / `user.self_register_failed` (không ghi CCCD, mật khẩu).
- Quản lý: `GET /api/users?noRole=true` liệt kê tài khoản chưa có vai trò. Tài khoản chưa có vai trò hiện cho người quản lý khi nhân viên gắn kèm thuộc phạm vi của họ (quản trị thấy hết); cấp quyền bằng `PATCH /api/users/:id { roles, sites }`.
- Hạn chế: SĐT trong hồ sơ nhân sự phải đúng/đủ thì mới đăng ký được; chưa xác minh SĐT bằng OTP (CCCD + SĐT do nhân viên biết, rủi ro người khác đăng ký thay, được giảm vì tài khoản chưa có quyền gì cho tới khi quản lý duyệt).

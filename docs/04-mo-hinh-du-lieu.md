# 4. Mô hình dữ liệu

MySQL 8.4, InnoDB, `utf8mb4_0900_ai_ci`. Mọi bảng có `id` (UUID v7 `CHAR(36)`, xem [ADR 0001](adr/0001-kien-truc-module-va-pham-vi.md)), `created_at`, `updated_at`, `created_by`. Thời gian lưu UTC `DATETIME(3)`. Ngày công `work_date` là `DATE` theo giờ Việt Nam. Cột `json` là kiểu `JSON`.

## 4.1 Tổ chức & phân quyền

```
org_unit        (id, parent_id, kind[company|region|branch], code, name, is_active)   -- region = Văn phòng đại diện miền Bắc/Trung/Nam
user            (id, person_id?, username, phone, password_hash, status[active|locked], last_login_at)
role            (id, code, name, permissions json)     -- leadership, hr_head, hr_branch, field_officer, site_commander, accountant, admin
user_role       (user_id, role_id, org_unit_id)        -- vai trò áp dụng trên nhánh cây đơn vị
user_site       (user_id, site_id, from_date, to_date?) -- mục tiêu được giao cho cán bộ/chỉ huy
delegation      (id, from_user_id, to_user_id, from_at, to_at, reason, approved_by)
device          (id, user_id, platform, model, push_token, status[pending|approved|revoked])
```

**Phạm vi (scope)** của một người dùng tại thời điểm `t`:

- Mục tiêu: `user_site` hiệu lực + mọi mục tiêu thuộc nhánh `org_unit` của `user_role` có quyền cấp đơn vị + mục tiêu nhận qua `delegation`.
- Nhân viên: người có `assignment` hoặc `roster_entry` hoặc `dispatch` hiệu lực tại các mục tiêu trên.
- Tính trong `packages/shared` (thuần) + cache Redis 5 phút cho tài khoản cấp mục tiêu (tài khoản cấp đơn vị không cache); áp ở mọi query qua `ScopeInterceptor` (như `withShopScope` của Sugami).

## 4.2 Nhân sự

```
person          (id, cccd_enc, cccd_hash UNIQUE, cccd_last4, full_name, dob, gender, hometown,
                 permanent_address_enc, phone, photo_key, cccd_front_key, cccd_back_key)
employee        (id, person_id, code UNIQUE, org_unit_id, title, kind[official|probation|seasonal],
                 -- division[guard|office]: khối bảo vệ (mặc định) hoặc hành chính văn phòng
                 status[active|suspended|resigned|abandoned], qr_token UNIQUE, face_status[none|enrolled|disabled])
employment_period (id, employee_id, start_date, end_date?, end_reason[resigned|abandoned|terminated|contract_end], note)
assignment      (id, employee_id, site_id, post_id?, from_date, to_date?)   -- biên chế cố định tại mục tiêu
face_template   (id, employee_id, embedding_enc, model_version, quality, ref_photo_key, consent_doc_key, enrolled_by, disabled_at?)
```

- `employee.code`: mặc định = CCCD (Q5) hoặc mã nội bộ; giao diện che theo quyền.
- Thâm niên = tổng `employment_period` của cùng `person` (quy tắc gián đoạn Q14).
- Đổi `status` sang `resigned|abandoned` → đóng period, xoay `qr_token`, `face_template.disabled_at`, chặn chấm.

## 4.3 Khách hàng, mục tiêu, ca

```
customer        (id, code, name, contact json)
site            (id, customer_id, org_unit_id, code, name, address, lat, lng, radius_m,
                 is_single_guard, timezone, is_active)
post            (id, site_id, name, sort)
shift_template  (id, code, name, start_time, end_time, crosses_midnight, paid_hours, work_units DECIMAL(5,2),
                 checkin_before_min, checkin_after_min, checkout_before_min, checkout_after_min, lock_after_min)
post_requirement(id, post_id, shift_template_id, weekdays json, headcount, from_date, to_date?)  -- định biên
holiday         (date, name, multiplier)
```

## 4.4 Phân ca & điều động

```
roster_entry    (id, work_date, site_id, post_id?, shift_template_id, employee_id, source[plan|dispatch|swap],
                 status[planned|cancelled], UNIQUE(employee_id, work_date, shift_template_id))
dispatch        (id, employee_id, from_site_id, to_site_id, from_at, to_at, reason,
                 status[draft|active|cancelled], requested_by, confirmed_by, roster_entry_id?)
```

## 4.5 Chấm công (lõi)

```
attendance_event  (id, employee_id, site_id, post_id?, roster_entry_id?, kind[in|out|adjust_in|adjust_out|void],
                   method[face|qr|manual|remote|adjust], server_at, device_at?, device_monotonic_ms?,
                   offline BOOL, actor_user_id, device_id, lat?, lng?, gps_accuracy_m?, mock_location BOOL,
                   photo_key?, face_score?, liveness_score?, note?, request_id?, flags json, idempotency_key UNIQUE)
attendance_day    (id, employee_id, work_date, roster_entry_id?, site_id, shift_template_id,
                   in_at?, out_at?, worked_minutes, night_minutes, late_minutes, early_minutes,
                   work_units DECIMAL(5,2), status[ok|late|missing_in|missing_out|absent|leave|holiday],
                   flags json, locked_at?, period_id, computed_at)
```

- **`attendance_event` chỉ INSERT.** Không UPDATE/DELETE ở tầng ứng dụng; quyền DB của app trên bảng này không có UPDATE/DELETE.
- `attendance_day` là bảng tính lại (projection) từ sự kiện + lịch ca, có thể xóa đi tính lại toàn bộ.
- Hủy một lượt chấm nhầm = sự kiện `void` trỏ tới sự kiện gốc (qua đơn hoặc trong cửa sổ chưa khóa, có lý do).
- `idempotency_key` do app sinh (UUID) để đồng bộ offline gửi lại không bị trùng.
- Ràng buộc không chồng ca: trong transaction kiểm tra nhân viên không có `in` mở ở mục tiêu khác (khóa hàng `employee` bằng `SELECT ... FOR UPDATE`).

**Chấm công cán bộ nhân viên** (tách khỏi chấm công ca của bảo vệ): `staff_workplaces` (tọa độ, giờ, cự ly theo đơn vị), `staff_punches` (lượt chấm, chỉ thêm, kèm cờ), `staff_face_requests` (ảnh mặt chờ duyệt, duyệt xong mới thành `face_templates`). Cấu hình chung ở `settings` khóa `staff_attendance`.

## 4.6 Khóa, đơn giải trình, kỳ công

```
lock_rule         (id, scope_org_unit_id?, site_id?, rule json)   -- ghi đè cửa sổ chấm/khóa theo đơn vị/mục tiêu
correction_request(id, employee_id, work_date, roster_entry_id?, type[forgot_in|forgot_out|wrong_person|dispatch|other],
                   proposed json, reason, attachments json, status[draft|pending|approved|rejected|cancelled],
                   created_by, current_step)
approval_flow     (id, name, conditions json, steps json)          -- vd [{role:'hr_head'}, {role:'leadership', if:'age_days>3'}]
approval_action   (id, request_id, step, actor_user_id, action[approve|reject|comment], note, at)
timesheet_period  (id, org_unit_id, from_date, to_date, status[open|draft_closed|closed], draft_closed_at, closed_at, closed_by)
```

- Đơn `approved` → sinh `attendance_event` loại `adjust_*`/`void` với `request_id`, tính lại `attendance_day` (kể cả khi đã `locked_at`).
- Kỳ `closed` → không nhận đơn cho ngày trong kỳ; điều chỉnh sau đó ghi vào kỳ kế tiếp (`period_adjustment`).

## 4.7 Cảnh báo & thông báo

```
alert           (id, kind[post_gap|missing_checkout|double_checkin|out_of_geofence|abnormal_manual|abandon_suspect],
                 site_id?, post_id?, employee_id?, work_date, shift_template_id?, expected, actual,
                 level, status[open|acknowledged|resolved|dismissed], opened_at, ack_by?, ack_at?, resolved_by?, resolved_at?,
                 resolution json, gap_minutes)
alert_rule      (id, kind, scope json, params json, escalation json)
notification    (id, user_id, channel[push|zalo|sms|in_app], payload json, sent_at, delivered_at?, error?)

customer_field_type  (id, code unique, label, data_type[text|longtext|date|number|phone|email|url], remindable, default_repeat,
                      default_lead_days/hours, show_age, sort_order, is_active)   -- admin định nghĩa, có sẵn 12 loại (sinh nhật, ngày thành lập...)
customer_field_value (id, customer_id, type_id, label?, value, remind, remind_repeat, remind_lead_days/hours)   -- hồ sơ khách dạng động; ngày lưu 'YYYY-MM-DD' hoặc 'MM-DD'
reminder        (id, subject_type? 'customer', subject_id?, kind[field|custom], source_id? (= customer_field_value.id), title, note?, event_date, event_time 'HH:mm',
                 repeat[none|yearly], lead_days, lead_hours, notify_defaults, recipient_ids json, is_active)
reminder_run    (reminder_id, occurrence date; unique)   -- mỗi lần xảy ra nhắc một lần
settings.reminder_config = { includeAdmins, userIds[] }  -- người nhận chung (admin + người được chọn)
```

Nhắc việc là cơ chế chung: giờ nhắc = ngày xảy ra + giờ − (lead_days ngày + lead_hours giờ), giờ Việt Nam. Worker `reminders` (5 phút/lần)
gửi chuông + push (`kind: 'reminder'`) tới admin (nếu bật) + người cấu hình chung + người chọn riêng của việc đó. Mỗi giá trị hồ sơ kiểu ngày bật `remind`
tự sinh/sửa/xóa một việc `field` (sourceId = giá trị đó). Thêm loại nhắc mới = thêm `subject_type` hoặc `kind`, không cần bảng mới.

## 4.8 Kiểm toán

```
audit_log       (id, at, actor_user_id, action, entity, entity_id, before json, after json, ip, device_id, prev_hash, hash)
access_log      (id, at, user_id, entity, entity_id, field)   -- xem CCCD đầy đủ, ảnh CCCD, ảnh khuôn mặt
```

`hash = sha256(prev_hash || nội dung)` → phát hiện sửa/xóa log.

## 4.9 Ước lượng khối lượng

| Bảng             | Ước lượng (3.000 NV)            |
| ---------------- | ------------------------------- |
| attendance_event | ~6.000/ngày, ~2,2 triệu/năm     |
| attendance_day   | ~3.000/ngày, ~1,1 triệu/năm     |
| roster_entry     | ~3.000/ngày                     |
| Ảnh chấm công    | ~6.000/ngày × 50KB ≈ 9 GB/tháng |

Chỉ mục chính: `attendance_event(employee_id, server_at)`, `(site_id, server_at)`; `attendance_day(work_date, site_id)`, `UNIQUE(employee_id, work_date, shift_template_id)`; `roster_entry(site_id, work_date)`.

## 4.10 Hợp đồng, nghiệm thu, tài chính (gộp app hợp đồng, ADR 0002)

Lớp thương mại nằm trên `Customer`/`Site`; không đổi bảng vận hành, chỉ thêm `Site.customer_branch_id` và `PostRequirement.contract_line_id` (cột tùy chọn).

| Bảng (giai đoạn)                                                                                                                                                   | Nội dung                                                                                                                                                                                                                                     |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `customer_branches` (C1)                                                                                                                                           | Hội sở chính / chi nhánh của khách (vd. VietinBank CN6 TP.HCM), thuộc `customers`, có `kind` (`head_office`/`branch`); `sites.customer_branch_id`                                                                                            |
| `service_types` (C1)                                                                                                                                               | Loại dịch vụ (24/24, ca ngày 12h, áp tải, tăng cường…), số giờ/ngày, lịch (mọi ngày / ngày làm việc)                                                                                                                                         |
| `contracts` (C1)                                                                                                                                                   | Số HĐ duy nhất, khách hàng, chi nhánh khách (tùy chọn), chi nhánh Sao Vàng phụ trách (`org_unit_id`, dùng làm phạm vi), VAT %, ngày hiệu lực/hết hạn, trạng thái nháp/hiệu lực/hết hạn/thanh lý/hủy                                          |
| `contract_amendments` (C1)                                                                                                                                         | Phụ lục: số, loại (gia hạn, đổi số vị trí, đổi giá, thêm/bớt mục tiêu), ngày hiệu lực, ngày hết hạn mới (nếu gia hạn)                                                                                                                        |
| `contract_lines` (C1)                                                                                                                                              | (có `full_by_contract`: nghiệm thu tính đủ giờ, không cần ca) Mục tiêu × vị trí × loại dịch vụ × khung ca × số vị trí × đơn giá tháng (`Decimal(18,0)`), hiệu lực từ–đến; thuộc HĐ gốc hoặc phụ lục, không ghi đè                            |
| `acceptance_reports` (C4)                                                                                                                                          | Biên bản nghiệm thu theo HĐ × mục tiêu × tháng (`CHAR(7)`): giờ phải cung cấp, giờ thực tế, thành tiền, VAT, `detail` JSON theo dòng; không có giảm trừ phạt; trạng thái nháp → đã duyệt → đã xác nhận (bắt buộc bản ký) → đã chuyển kế toán |
| `deduction_rules` (C4)                                                                                                                                             | Giảm trừ theo HĐ (tỷ lệ giờ thiếu hoặc mức phạt riêng khách)                                                                                                                                                                                 |
| `receivables`, `receipts` (C5)                                                                                                                                     | Lịch phải thu theo tháng; phiếu thu tùy chọn                                                                                                                                                                                                 |
| `cost_categories`, `cost_entries` (C5)                                                                                                                             | 5 nhóm: lương/phụ cấp/BH bảo vệ; chi phí quản lý; lương CBNV/đội trưởng/văn phòng; Lương 1 (hoa hồng); Lương 2 (khách gửi vị trí)                                                                                                            |
| `wage_rates`, `employee_wages`, `employee_allowances`, `payroll_runs`, `payroll_lines`, `site_costs`, `pay_units`, `pay_channels`, `employee_pay_profiles` (C5/C7) | Mức lương, mức lương và phụ cấp từng người, bảng lương ước tính, chi phí nhập tay theo mục tiêu; xem [docs/ops/luong-chi-phi.md](ops/luong-chi-phi.md)                                                                                       |

Giá trị hợp đồng tại ngày D = tổng (số vị trí × đơn giá tháng) của các dòng có hiệu lực D (hàm thuần `contractValueOn` ở `packages/shared`). Phạm vi: người dùng thấy hợp đồng khi chi nhánh Sao Vàng phụ trách (`org_unit_id`) thuộc phạm vi đơn vị của họ.

### 4.10a Ghi chú triển khai hợp đồng (C1)

- Phụ lục không sửa đè dòng cũ: dòng mới có `from_date` = ngày hiệu lực của phụ lục; dòng bị thay được đóng bằng `closed_from` + `closed_by_amendment_id`. Giá trị hợp đồng tại ngày D = tổng (số vị trí × đơn giá) các dòng hiệu lực ngày D, VAT làm tròn.
- `contract_expiry_notices`: mỗi (hợp đồng, ngày hết hạn, mốc 90/60/30) một dòng để worker `contract-expiry` báo đúng một lần; gia hạn đổi ngày hết hạn nên các mốc báo lại.
- Chứng chỉ và đào tạo (D5): `certificate_types` (mã, tên, nhóm security/fire/first_aid/other, `validity_months` mặc định), `employee_certificates` (nhân viên × loại, số, `issued_on`, `expires_on` NULL = không thời hạn, `course_id` nếu cấp qua khóa), `training_courses` (tên, loại chứng chỉ cấp khi đạt, ngày, địa điểm, giảng viên, trạng thái kế hoạch/đã tổ chức/hủy), `training_attendees` (khóa × nhân viên duy nhất, kết quả, điểm, `certificate_id`). `certificate_expiry_notices` khóa duy nhất (chứng chỉ, ngày hết hạn, mốc) như hợp đồng. Thay cho cột JSON `employees.certificates`; chữ chứng chỉ import từ Excel cũ nằm ở `note` đến khi bổ sung ngày.
- DB đã có sẵn cần `pnpm db:deploy` (migration `20261212100000_contracts`) và `pnpm db:seed` (quyền `contracts.read/write` cho các vai trò).
- Định biên từ hợp đồng (C2): `PostRequirement.contractLineId` trỏ dòng sinh ra nó. Số người = `quantity`; thứ theo `service_types.schedule`; khoảng ngày = từ `from_date` của dòng đến sớm nhất của (`to_date`, ngày trước `closed_from`, hết hạn hợp đồng). Đồng bộ ở `apps/api/src/contracts/contract-requirements.ts`, gọi lại nhiều lần cho cùng kết quả; định biên tay trùng (cùng vị trí, ca, thứ, ngày) được giữ nguyên.

## Thứ tự migration

Prisma chạy migration theo thứ tự tên thư mục. Ba cặp migration trùng timestamp (`20261212500000_site_inspections` / `_site_qr_token`, `20261212600000_quality_cases` / `_roster_absence_kinds`, `20261212700000_hr_extended` / `_payroll_costs`) vì vậy luôn chạy theo thứ tự chữ cái của phần tên, và các cặp này không phụ thuộc nhau. **Không đổi tên migration đã áp dụng**: DB demo trên iMac đã ghi tên cũ trong `_prisma_migrations`, đổi tên sẽ khiến `db:deploy` chạy lại và lỗi. Migration mới dùng timestamp duy nhất.

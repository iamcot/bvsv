# 10. Đặc tả các màn "Sắp có" còn lại (12/12/2026)

> Viết ngày 12/12/2026 cho 4 mục menu còn hiện "Sắp có" trong `apps/web/lib/nav.ts`. Đề án gốc không nằm trong repo, nên đặc tả dựa trên **tên mục trong đề án, mô hình dữ liệu đã có (D1–D5) và nghiệp vụ ở docs/02**. Chỗ nào là suy đoán ghi **[Suy đoán]** và có câu hỏi tương ứng ở [docs/08](08-quyet-dinh-va-cau-hoi.md) (Q22–Q27). Mã task mới: D9–D12 ở [docs/09](09-ke-hoach-trien-khai.md).

| Mục menu                       | Nhóm         | Đường dẫn                    | Hiện trạng                                                                 | Task |
| ------------------------------ | ------------ | ---------------------------- | -------------------------------------------------------------------------- | ---- |
| Tiêu chuẩn nhân viên bảo vệ    | 10 Đào tạo   | `/quan-tri/tieu-chuan`       | **Đã xong (D9)** | D9   |
| Huấn luyện PCCC và CNCH        | 10 Đào tạo   | `/quan-tri/pccc`             | **Đã xong (D10)** | D10  |
| Quản lý ca thay thế            | 05 Ca trực   | `/quan-tri/ca-thay-the`      | Chưa có spec riêng; có sẵn nguyên liệu (nghỉ phép, dự phòng, điều động)     | D11  |
| Yêu cầu đặc thù của khách hàng | 03 Khách hàng| `/quan-tri/yeu-cau-dac-thu`  | Chưa có spec và chưa có dữ liệu                                            | D12  |

## 10.1 Tiêu chuẩn nhân viên bảo vệ (D9)

**Đã có (D2):** bảng `site_standards` theo mục tiêu (tuổi tối thiểu/tối đa, chiều cao, kinh nghiệm, chứng chỉ bắt buộc còn hạn, `enforcement` chặn hoặc cảnh báo, ghi chú); `GET/PUT /sites/:id/standards`; `GET /dispatches/check`; lỗi 422 `standard_unmet`; ngoại lệ có người duyệt (quyền `dispatch.exception`). Hộp nhập tiêu chuẩn đang nằm trong trang Mục tiêu.

**Việc còn lại:** trang tổng hợp để menu trỏ vào, không đổi nghiệp vụ.
- Bảng theo mục tiêu: tên mục tiêu, khách, các tiêu chuẩn đang áp dụng (chip), chế độ chặn/cảnh báo, số nhân viên đang xếp ca **chưa đạt**, nút sửa (mở hộp tiêu chuẩn có sẵn). Lọc theo khách, chi nhánh, "chỉ mục tiêu có người chưa đạt".
- Bấm số "chưa đạt" mở danh sách nhân viên kèm lý do (thiếu chứng chỉ X, hết hạn, chưa đủ tuổi…), dùng lại logic của `dispatches/check`.
- Quyền: xem `sites.read`, sửa như hộp hiện có; phạm vi theo `scope`.
- Cập nhật menu: `ready: true`.
- **[Suy đoán]** "Tiêu chuẩn nhân viên bảo vệ" trong đề án cũng có thể là **tiêu chuẩn chung của công ty** (chuẩn tuyển dụng) chứ không chỉ tiêu chuẩn theo mục tiêu. Mặc định: thêm một dòng "Tiêu chuẩn mặc định toàn công ty" làm giá trị gợi ý khi tạo tiêu chuẩn mục tiêu mới. Cần khách xác nhận (Q22).

**Đã làm (D9, 12/12/2026):** `GET /sites/standards/overview` (lọc khách, đơn vị, chỉ mục tiêu có người chưa đạt), `GET /sites/:id/standards/unmet`, `GET/PUT /sites/standards/default` (Setting `standards.default`); trang `components/dao-tao/standards-page.tsx`. "Đang làm tại mục tiêu" = nhân viên `active` có biên chế (assignment còn hiệu lực) hoặc điều động đang hiệu lực tới mục tiêu hôm nay. Hộp tiêu chuẩn của mục tiêu chưa có tiêu chuẩn riêng tự điền sẵn theo mặc định công ty nhưng chỉ lưu khi bấm Lưu. Hàm `evaluate` dùng chung với `dispatches/check`.

## 10.2 Huấn luyện PCCC và CNCH (D10)

**Đã có (D5):** `certificate_types` (PCCC thuộc nhóm `fire`, CNCH, sơ cấp cứu), `employee_certificates` (ngày cấp, hạn), `training_courses` + `training_attendees` (đăng ký, đạt, không đạt, vắng, điểm), nhắc hết hạn 90/60/30.

**Màn mới** = góc nhìn chuyên biệt trên dữ liệu D5, không tạo mô hình song song:
1. **Khóa huấn luyện PCCC/CNCH:** danh sách khóa có `typeId` thuộc PCCC hoặc CNCH (lịch, địa điểm, giảng viên, số đăng ký/đạt); tạo khóa, ghi danh, nhập kết quả dùng lại form D5, loại chứng chỉ khóa sẵn theo PCCC hoặc CNCH.
2. **Độ phủ theo mục tiêu:** mỗi mục tiêu hiện số nhân viên đang xếp ca có chứng chỉ PCCC/CNCH còn hạn so với **số tối thiểu** (cấu hình ở mục tiêu, mặc định 0 = không yêu cầu). Mục tiêu thiếu được tô đỏ; đây là cầu nối với tiêu chuẩn D2 (chứng chỉ bắt buộc).
3. **Danh sách đến hạn:** chứng chỉ PCCC/CNCH hết hạn trong 90 ngày, bấm để ghi danh nhanh vào khóa sắp tới.
4. **Diễn tập định kỳ [Suy đoán]:** ghi nhận buổi diễn tập PCCC/CNCH tại mục tiêu (ngày, số người tham gia, đánh giá, ảnh/biên bản đính kèm), chu kỳ nhắc mặc định 6 tháng/lần. Bảng mới `drills` (mục tiêu, ngày, loại PCCC/CNCH, người tham gia, kết luận, tệp) — chỉ làm khi khách xác nhận (Q24).
- Quyền: `training.read/write` hiện có. Thông báo: dùng kênh nhắc D5.
- Hoàn thành khi: tạo khóa PCCC, ghi danh, nhập kết quả "đạt" → chứng chỉ PCCC sinh ra và độ phủ mục tiêu tăng.

**Đã làm (D10, 12/12/2026):** "PCCC/CNCH" = mọi loại chứng chỉ nhóm `fire` (hiện là `pccc`, `cnch`). Cột `sites.min_safety_certified` (migration `site_safety_minimum`, mặc định 0) là số tối thiểu người có chứng chỉ `fire` còn hạn trong số người đang làm tại mục tiêu (cùng định nghĩa "đang làm" như D9). API: `GET /safety-training/coverage`, `GET /safety-training/due?withinDays=` (bỏ chứng chỉ đã có bản cùng loại hạn muộn hơn; kèm khóa PCCC/CNCH sắp tới để ghi danh nhanh qua `POST /training-courses/:id/attendees`), `PUT /safety-training/sites/:id/minimum` (quyền `sites.write`), `GET /training-courses?category=fire`. Trang `components/dao-tao/safety-training-page.tsx`, tab khóa dùng lại `CoursesTab` với `category="fire"`. **Diễn tập định kỳ (bảng `drills`) chưa làm, chờ khách xác nhận Q24.**

## 10.3 Quản lý ca thay thế (D11)

**Bài toán:** ca đã xếp nhưng người được xếp vắng (nghỉ phép được duyệt, ốm, bỏ ca, nghỉ ngang) → mục tiêu thủng vị trí; cần tìm và theo dõi người thay đến khi ca được chấm đủ. Hiện chỉ có rời rạc: đơn nghỉ phép/đổi ca (D22), nhân sự dự phòng, lệnh điều động có `replacesEmployeeId`, cảnh báo thủng vị trí.

**Mô hình [Suy đoán]:** bảng `shift_replacements`
| Cột | Ý nghĩa |
| --- | --- |
| `rosterEntryId`, `siteId`, `workDate`, `shiftTemplateId` | Ca bị thủng (khóa tự nhiên: một ca một yêu cầu thay) |
| `absentEmployeeId`, `reason` | Người vắng; lý do: nghỉ phép, ốm, bỏ ca, nghỉ ngang, khác |
| `source` | `leave_request` (tự sinh khi đơn nghỉ được duyệt), `no_show` (tự sinh từ cảnh báo thủng), `manual` |
| `status` | `open` cần thay → `proposed` đã đề xuất → `confirmed` đã xác nhận → `covered` đã chấm đủ; hoặc `unfilled` không thay được, `cancelled` |
| `replacementEmployeeId`, `dispatchId` | Người thay; nếu từ mục tiêu khác thì sinh lệnh điều động (`replacesEmployeeId` = người vắng) |
| `deadlineAt` | Hạn phải có người (mặc định trước giờ vào ca 2 giờ, [Suy đoán]) |
| `note`, `createdBy`, `confirmedBy` | |

**Luồng:**
1. Tự sinh yêu cầu `open` khi đơn nghỉ được duyệt hoặc ca không có chấm vào sau X phút (dùng cảnh báo thủng vị trí sẵn có); cán bộ cũng tạo tay được.
2. Màn hình hiện hàng "đang cần thay" sắp theo hạn, gợi ý ứng viên: nhân sự **dự phòng** cùng chi nhánh trước, rồi người nghỉ ca hôm đó trong phạm vi, loại người trùng ca, quá giờ làm, hoặc **không đạt tiêu chuẩn mục tiêu** (kiểm tra D2, có thể xin ngoại lệ).
3. Chọn người → `proposed`; người đó thuộc mục tiêu khác thì tạo lệnh điều động nháp, cán bộ có quyền xác nhận → `confirmed` (mở quyền chấm cho bên nhận như F-33).
4. Khi người thay chấm vào đúng ca → `covered` tự động. Quá `deadlineAt` mà chưa `confirmed` → thông báo đẩy cho cán bộ phụ trách và quản lý chi nhánh.
5. Công tính: người vắng theo ký hiệu nghỉ tương ứng; người thay được công đầy đủ ca đó (không phải tăng cường trừ khi vượt giờ).
- Quyền: `roster.write`; phạm vi theo `scope`. Mọi chuyển trạng thái ghi nhật ký.
- Báo cáo kèm: số ca thay thế theo mục tiêu/tháng, tỷ lệ thay kịp, thời gian trung bình để tìm người (đưa vào D6/D8 sau).
- Hoàn thành khi: duyệt đơn nghỉ → xuất hiện yêu cầu thay; chọn người từ mục tiêu khác sinh lệnh điều động; người thay chấm vào thì yêu cầu tự chuyển `covered`.
- Câu hỏi: ca thay có tính phụ cấp/trả thêm không, ai quyết (Q23).

**Đã làm (D11, 13/12/2026):** bảng `shift_replacements`, trang `/quan-tri/ca-thay-the`, API ở docs/ops/cham-cong-api.md. Giữ mặc định chưa có phụ cấp riêng và hạn 2 giờ trước ca (chờ Q23). Chưa làm: thông báo đẩy quá hạn, tự sinh từ cảnh báo thủng vị trí, ứng viên từ nhân sự dự phòng, báo cáo thay ca.

## 10.4 Yêu cầu đặc thù của khách hàng (D12)

**Bài toán [Suy đoán từ tên mục]:** mỗi khách hoặc mục tiêu có những yêu cầu riêng ngoài hợp đồng khung (đồng phục, giới tính/độ tuổi, ngoại ngữ, vũ khí/công cụ hỗ trợ, quy trình ra vào, báo cáo định kỳ, ca đặc biệt…). Hiện chỉ có ô ghi chú và tiêu chuẩn D2 (phần kiểm tra được bằng máy), chưa có chỗ ghi tập trung và theo dõi thực hiện.

**Mô hình:** bảng `customer_requirements`
| Cột | Ý nghĩa |
| --- | --- |
| `scopeType` + `customerId` / `contractId` / `siteId` | Áp dụng cho khách, hợp đồng hoặc một mục tiêu (kế thừa từ khách xuống mục tiêu) |
| `category` | `uniform`, `equipment`, `personnel` (tuổi, giới, ngoại ngữ), `procedure` (ra vào, bàn giao), `reporting` (báo cáo cho khách), `schedule` (ca đặc biệt), `other` |
| `title`, `detail` | Nội dung yêu cầu |
| `isMandatory` | Bắt buộc hay mong muốn |
| `effectiveFrom`, `effectiveTo` | Hiệu lực |
| `source` | Hợp đồng, phụ lục, email/văn bản khách (kèm tệp đính kèm) |
| `status` | `active`, `expired`, `cancelled` |
| `standardField` (tùy chọn) | Nếu yêu cầu là loại kiểm tra được (tuổi, chứng chỉ, kinh nghiệm), liên kết sang `site_standards` thay vì nhập hai nơi |

**Màn hình:** bảng lọc theo khách/mục tiêu/loại/bắt buộc/hiệu lực; mở khách hoặc mục tiêu thấy tab "Yêu cầu đặc thù" (gồm cả yêu cầu thừa kế từ khách); cán bộ chỉ huy xem được yêu cầu của mục tiêu mình trên app điểm danh (chỉ đọc, hiện ở trang mục tiêu). Quyền `customers.read` xem, `customers.write` sửa; ghi nhật ký thay đổi.
- Hoàn thành khi: thêm yêu cầu cho khách, mục tiêu con thấy lại có nhãn "thừa kế", cán bộ thấy trên app, đổi/hết hiệu lực có vết.
- **Không** làm: tự động ép buộc mọi loại yêu cầu (chỉ loại kiểm tra được đi qua D2); công thông báo cho khách.
- Câu hỏi: khách thật sự có những loại yêu cầu nào, có cần cán bộ tick "đã thực hiện" mỗi ca/tháng không (Q25–Q26).

## 10.5 Câu hỏi cho khách hàng (đã chép sang docs/08)

Q22 Tiêu chuẩn nhân viên có bộ chuẩn chung toàn công ty, hay chỉ theo từng mục tiêu? · Q23 Ca thay thế có phụ cấp/trả thêm không, ai quyết, hạn tìm người thay là bao lâu? · Q24 Có cần ghi nhận diễn tập PCCC/CNCH định kỳ tại mục tiêu, chu kỳ bao lâu, số người PCCC tối thiểu mỗi mục tiêu? · Q25 Các loại yêu cầu đặc thù khách thường đưa ra (xin 3–5 ví dụ thật)? · Q26 Có cần cán bộ xác nhận đã thực hiện yêu cầu theo kỳ không? · Q27 Cán bộ chỉ huy có được xem yêu cầu đặc thù của khách trên app không?

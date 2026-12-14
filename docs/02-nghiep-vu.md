# 2. Phân tích nghiệp vụ (brainstorm)

Mỗi mục dưới đây đi từ **nhu cầu trong biên bản** → **tình huống biên / rủi ro** → **phương án đề xuất**. Những điểm cần khách xác nhận được đánh số `Q..` và gom ở [08](08-quyet-dinh-va-cau-hoi.md).

## 2.1 Khái niệm

| Khái niệm                    | Ý nghĩa                                                                                                                          |
| ---------------------------- | -------------------------------------------------------------------------------------------------------------------------------- |
| Đơn vị (org unit)            | Cây tổ chức: Công ty → Văn phòng đại diện miền (Bắc/Trung/Nam) → Chi nhánh. Cán bộ quản lý gắn vào chi nhánh. Dùng để phân quyền |
| Khách hàng                   | Bên thuê dịch vụ bảo vệ                                                                                                          |
| Mục tiêu (site)              | Địa điểm bảo vệ của khách, có tọa độ + bán kính (geofence), thuộc 1 chi nhánh                                                    |
| Vị trí/chốt (post)           | Điểm trực trong mục tiêu (cổng chính, bãi xe...), có định biên theo ca                                                           |
| Mẫu ca (shift template)      | Giờ vào/ra, khung được phép check-in, số công quy đổi. Ví dụ ca 8h, 12h ngày/đêm, 24h                                            |
| Lịch phân ca (roster)        | Nhân viên X trực vị trí Y, ca Z, ngày D                                                                                          |
| Lượt chấm (attendance event) | 1 lần check-in/check-out, có người chấm, phương thức, ảnh, tọa độ, giờ máy chủ                                                   |
| Công ngày (attendance day)   | Kết quả tính từ lượt chấm: giờ làm, đi muộn, về sớm, số công, trạng thái                                                         |
| Lệnh điều động               | Cho mượn nhân viên sang mục tiêu khác trong khoảng thời gian, mở quyền chấm cho cán bộ bên nhận                                  |
| Đơn giải trình               | Đề nghị bổ sung/sửa công sau khi đã khóa, phải được duyệt                                                                        |
| Kỳ công                      | Khoảng thời gian tính lương (vd. 1→cuối tháng hoặc 21→20), có chốt nháp và chốt chính thức                                       |

## 2.2 Bài toán 1 — Phân quyền & tìm nhân sự trên mobile

**Nhu cầu:** 1 cán bộ quản lý 50–200 bảo vệ, mở app không được thấy hàng ngàn người.

**Tình huống biên:**

- Cán bộ phụ trách nhiều mục tiêu ở nhiều chi nhánh.
- Cán bộ nghỉ phép, người khác chấm thay một thời gian (ủy quyền).
- Nhân viên mới chưa có ảnh khuôn mặt.

**Phương án:**

- Phạm vi = các **mục tiêu được giao** cho cán bộ (không chỉ theo cây đơn vị) + đơn vị con nếu là quản lý cấp trên + nhân sự điều động đến. Hỗ trợ **ủy quyền có thời hạn**.
- Màn hình chấm công mặc định mở **theo mục tiêu → ca hiện tại → danh sách bảo vệ đã xếp ca**, nên thường chỉ 1–10 người, không cần tìm.
- Tìm không dấu theo tên, mã NV, 4 số cuối CCCD.
- FaceID khớp 1:N chỉ trong phạm vi của cán bộ (tối đa vài trăm khuôn mặt) → nhanh và chính xác hơn khớp toàn công ty.

## 2.3 Bài toán 2 — Điều động / mượn quân liên mục tiêu

**Nhu cầu:** Bảo vệ A (thuộc quản lý A) trực tại mục tiêu B (quản lý B). B có chấm cho A được không? Cuối tháng gộp hay tách, có trùng/mất công không?

**Tình huống biên:**

- Điều động đột xuất lúc nửa đêm, chưa kịp lập lệnh.
- A làm ca sáng ở mục tiêu 1, ca đêm ở mục tiêu 2 cùng ngày (tăng ca).
- Cả A và B cùng chấm cho A trong cùng khung giờ → trùng.

**Phương án:**

- **Lệnh điều động** (nhân viên, từ mục tiêu, đến mục tiêu, từ ngày–đến ngày, ca) do Hành chính/cán bộ lập; hiệu lực ngay, mở quyền chấm cho cán bộ bên nhận đúng khoảng thời gian.
- Điều động đột xuất: cán bộ B **chấm "nhân viên ngoài danh sách"** bằng FaceID/QR (tìm trong toàn chi nhánh hoặc toàn miền theo cấu hình) → hệ thống tự tạo **lệnh điều động nháp** cần quản lý A hoặc Hành chính xác nhận trong ngày.
- **Ràng buộc không chồng ca:** 1 nhân viên không thể có 2 lượt check-in mở cùng lúc ở 2 mục tiêu; lượt thứ 2 bị chặn kèm thông báo "A đang check-in tại X lúc 07:02".
- Công luôn gắn **1 mã nhân viên** + `site_id` từng ca → bảng công tháng gộp theo người, báo cáo mục tiêu tách theo nơi làm.

## 2.4 Bài toán 3 — Mục tiêu 1 người / chốt lẻ ngân hàng

**Nhu cầu:** Chốt lẻ 1 bảo vệ, không có chỉ huy, bảo vệ không có smartphone; cán bộ không thể đi hàng chục km để chấm.

**Rủi ro:** "Chấm hộ từ xa" là phương thức **yếu nhất** – cán bộ có thể chấm cho người không có mặt.

**Phương án (đề xuất nhiều mức, khách chọn – Q7):**

| Mức   | Cách làm                                                                                                                                                                                           | Chi phí    | Độ tin cậy        |
| ----- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------- | ----------------- |
| A     | Cán bộ bấm "chấm hộ từ xa" dựa trên lịch phân ca + cuộc gọi nhận ca; bắt buộc ghi chú, ghi lại thời điểm cuộc gọi                                                                                  | 0          | Thấp              |
| B     | Như A + bảo vệ gửi ảnh nhận ca qua Zalo cho cán bộ, cán bộ đính kèm ảnh vào lượt chấm                                                                                                              | 0          | Trung bình        |
| ~~C~~ | ~~**Điện thoại dùng chung đặt tại chốt**~~ (khách không dùng, 10/12/2026) (Android giá rẻ ~1,5–2 triệu, chế độ kiosk) chạy app ở chế độ "trạm chấm công": bảo vệ tự quét khuôn mặt, có GPS cố định | 1 máy/chốt | Cao               |
| D     | Gọi video ngắn trong app, cán bộ chụp khuôn mặt từ cuộc gọi để FaceID                                                                                                                              | 0          | Khá, phức tạp hơn |

Khách chốt (10/12/2026): **A+B**, không đặt điện thoại cố định tại chốt. Mọi lượt chấm hộ từ xa được **gắn cờ**, có báo cáo tỉ lệ theo cán bộ và **hậu kiểm ngẫu nhiên** (cán bộ/Hành chính đến kiểm tra đột xuất, ghi kết quả).

## 2.5 Bài toán 4 — Chặn chấm bù, khóa công, đơn giải trình

**Nhu cầu:** Khóa theo ngày/khung giờ; không tự ý chấm bù, sửa công cũ; sửa phải qua đơn được duyệt.

**Phương án:**

- Mỗi **ca** có cửa sổ chấm: check-in từ `start − X` tới `start + Y`, check-out từ `end − X` tới `end + Z` (cấu hình theo mẫu ca/mục tiêu). Ngoài cửa sổ: nút chấm bị khóa trên app và **bị từ chối ở API**.
- **Khóa công ngày**: sau `end + Z` của ca cuối (mặc định 2 giờ, Q8), công ngày của ca đó chuyển `locked`. Thiếu check-out → hệ thống tự đánh "thiếu check-out" theo quy tắc (Q9).
- **Đơn giải trình** (quên chấm, điều động đột xuất, mất mạng, chấm nhầm người...): người lập chọn ngày/ca, lý do, đính kèm bằng chứng. Duyệt theo **luồng nhiều cấp** cấu hình được (vd. Trưởng phòng Hành chính chi nhánh → nếu quá N ngày thì thêm Ban Giám đốc). Duyệt xong hệ thống sinh **sự kiện điều chỉnh** và tính lại công; mọi bước ghi audit log.
- **Hạn lập đơn**: chỉ được lập đơn trong N ngày sau ngày công (Q10) và **trước khi chốt kỳ**.
- **Kỳ công**: chốt nháp (vd. ngày 20) → Hành chính rà soát → chốt chính thức. Sau chốt chính thức, sửa chỉ ghi vào kỳ sau dưới dạng truy lĩnh/truy thu.

## 2.6 Bài toán 5 — Cảnh báo thủng vị trí

**Nhu cầu:** Đến giờ vào ca (vd. 7:30–8:00) mà mục tiêu chưa có người check-in → cảnh báo tới cán bộ phụ trách và Hành chính lúc 8:01.

**Tình huống biên:**

- Mục tiêu có 5 vị trí, 4 người đã check-in → thủng 1 vị trí (không phải "chưa có ai").
- Ca 24h giao ca 7:00, người ca trước chưa được thay → không được bỏ chốt (khác với vắng).
- Người check-in xong rồi rời đi (không giải quyết được bằng chấm công đầu ca; cần tuần tra/kiểm tra đột xuất – ngoài phạm vi giai đoạn đầu).
- Mất mạng: app đã chấm offline nhưng chưa đồng bộ → cảnh báo giả.

**Phương án:**

- So **định biên theo vị trí × ca** với số check-in hợp lệ tại thời điểm `start + Y + 1 phút`.
- Cấp độ: (1) push tới cán bộ phụ trách; (2) sau 15 phút chưa xử lý → Hành chính chi nhánh; (3) sau 30 phút → Trưởng phòng/Lãnh đạo miền (cấu hình).
- Cảnh báo có trạng thái: mới → đã nhận → đã điều người thay (gắn lệnh điều động) → đóng, kèm lý do. Báo cáo **số phút thủng vị trí** theo mục tiêu (rủi ro phạt hợp đồng).
- Kênh: push app (chính), Zalo OA/ZNS hoặc SMS (dự phòng, Q11).
- Giảm cảnh báo giả: app gửi "heartbeat có lượt chấm offline chờ đồng bộ" qua SMS-less kênh nhẹ khi có mạng yếu; cảnh báo hiển thị "có thể do mạng" nếu thiết bị của cán bộ đang offline.
- Cảnh báo phụ: thiếu check-out, 1 người check-in 2 nơi, chấm ngoài geofence, cán bộ tỉ lệ chấm thủ công/từ xa cao bất thường.

## 2.7 Bài toán 6 — Lao động thời vụ & nghỉ ngang

**Nhu cầu:** Ra/vào liên tục; nghỉ ngang bị thu hồi/mất công theo quy định; chặn chấm thay tên người khác; không tốn phí theo số hồ sơ.

**Phương án:**

- Tự xây nên **không giới hạn số hồ sơ** – lợi thế chi phí so với phần mềm tính phí theo nhân viên.
- Trạng thái nhân viên: đang thử việc / chính thức / thời vụ / tạm nghỉ / **đã nghỉ** / **nghỉ ngang**. Chuyển sang đã nghỉ hoặc nghỉ ngang → **khóa chấm công ngay** (cả FaceID, QR), thu hồi thẻ QR (token đổi).
- Nghỉ ngang: hệ thống tự gợi ý khi nhân viên **vắng N ngày liên tiếp có lịch mà không có đơn** (Q12); Hành chính xác nhận. Quy tắc trừ/thu hồi công theo quy chế công ty – hệ thống chỉ đánh dấu và xuất trong bảng công, việc trừ tiền làm ở khâu lương (Q13).
- FaceID là lớp chống chấm thay chính; QR luôn **chụp kèm ảnh** để hậu kiểm/đối chiếu khuôn mặt sau.

## 2.8 Bài toán 7 — Hồ sơ nhân sự theo CCCD

**Nhu cầu:** Dùng số CCCD làm mã nhân viên cố định để tính thâm niên xuyên suốt; giảm nhập tay; AI đọc ảnh CCCD.

**Cân nhắc:**

- CCCD là dữ liệu cá nhân; dùng làm mã hiển thị ở mọi nơi (bảng công, báo cáo gửi khách, thẻ QR) làm lộ số CCCD.
- Có người chưa có CCCD gắn chip/đổi số (CMND 9 số cũ), người nước ngoài (ít gặp).

**Phương án (đề xuất – Q5):**

- **Người (person)** định danh duy nhất bằng số CCCD (12 số, kiểm tra trùng, mã hóa lưu trữ, có cột hash để tìm).
- **Mã nhân viên hiển thị**: mặc định = số CCCD như khách yêu cầu, nhưng giao diện **che giữa** (`0791****1234`) với người không có quyền xem đầy đủ. Phương án thay thế: mã nội bộ ngắn (vd. `SV-N-00123`) + CCCD là khóa định danh.
- **Thẻ QR chứa token ngẫu nhiên**, không chứa CCCD; in lại thẻ là đổi token.
- **Nối thâm niên**: một người có nhiều **giai đoạn làm việc** (employment period). Quay lại làm → tạo giai đoạn mới cùng person; thâm niên = tổng các giai đoạn (quy tắc ngắt quãng Q14).
- **Đọc CCCD bằng AI**: chụp 2 mặt CCCD (hoặc quét QR trên CCCD gắn chip – chính xác 100%, miễn phí) → điền sẵn họ tên, ngày sinh, giới tính, quê quán, thường trú, ngày cấp. Ưu tiên **đọc QR trên CCCD**; AI vision (OCR) chỉ làm dự phòng.

## 2.9 Các phương thức chấm công

| Phương thức                   | Ai thao tác                         | Bằng chứng lưu                               | Dùng khi                                   |
| ----------------------------- | ----------------------------------- | -------------------------------------------- | ------------------------------------------ |
| `FACE` – quét khuôn mặt       | Cán bộ/chỉ huy, hoặc trạm chấm công | Ảnh, điểm khớp, điểm liveness, GPS, thiết bị | Mặc định                                   |
| `QR` – quét thẻ               | Cán bộ/chỉ huy                      | Token thẻ + **ảnh chụp kèm bắt buộc**, GPS   | Khuôn mặt chưa đăng ký / FaceID lỗi        |
| `MANUAL` – chọn tay, nhập giờ | Cán bộ có quyền                     | Lý do bắt buộc, GPS                          | Ngoại lệ, có giới hạn số lần/tháng, gắn cờ |
| `REMOTE` – chấm hộ từ xa      | Cán bộ phụ trách chốt lẻ            | Ghi chú cuộc gọi, ảnh Zalo tùy chọn          | Chỉ mục tiêu được đánh dấu "chốt lẻ"       |
| `ADJUST` – điều chỉnh         | Hệ thống                            | Đơn giải trình đã duyệt                      | Sau khi khóa                               |

Mọi lượt chấm đều kiểm tra: trong cửa sổ ca, nhân viên đang hoạt động, trong phạm vi người chấm, không chồng ca, GPS của người chấm trong geofence mục tiêu (trừ `REMOTE`).

## 2.10 Tính công

- **Đơn vị**: lưu cả **giờ làm thực tế** và **số công quy đổi** (ca 8h = 1 công, ca 12h = 1,5 công, ca 24h = 3 công... cấu hình theo mẫu ca, Q3).
- Ca qua đêm thuộc ngày bắt đầu ca. Thống kê riêng giờ làm đêm (22h–6h) vì có phụ cấp theo luật lao động.
- Đi muộn/về sớm theo ngưỡng dung sai; làm thêm khi được phân thêm ca hoặc đơn tăng ca được duyệt.
- Ngày lễ/Tết: lịch ngày lễ cấu hình, đánh dấu ca làm vào ngày lễ.
- Công tính lại khi có sự kiện mới (realtime) và chạy lại toàn kỳ khi đổi quy tắc trước chốt.

## 2.11 So sánh nhanh: tự xây vs phần mềm thương mại

| Tiêu chí                                                                                | Phần mềm HRM thương mại                 | Tự xây (BVSV)                                          |
| --------------------------------------------------------------------------------------- | --------------------------------------- | ------------------------------------------------------ |
| Thời gian có dùng                                                                       | Nhanh (vài tuần)                        | 3–5 tháng tới khi triển khai rộng                      |
| Chi phí                                                                                 | Theo số nhân viên/năm, tăng theo quy mô | Chi phí phát triển + máy chủ, không phí theo đầu người |
| Nghiệp vụ đặc thù bảo vệ (định biên vị trí, thủng chốt theo vị trí, chốt lẻ, điều động) | Đáp ứng qua cấu hình chung              | Thiết kế riêng, sâu hơn                                |
| Tích hợp hệ sinh thái lương/kế toán                                                     | Sẵn                                     | Xuất Excel/API theo mẫu khách                          |
| Bảo trì, hỗ trợ                                                                         | Nhà cung cấp                            | Đội phát triển                                         |

Tài liệu này giả định khách chọn **tự xây** (Q1).

## Hợp đồng và nghiệm thu (gộp app hợp đồng, ADR 0002)

- Hợp đồng ký với ngân hàng (hoặc từng chi nhánh ngân hàng) và gồm nhiều mục tiêu. Giá trị hợp đồng tính **theo tháng, chưa VAT**; chi tiết = số vị trí × đơn giá × số tháng. Phụ lục gia hạn hoặc đổi số lượng/giá, có hiệu lực từ một ngày, không ghi đè dòng gốc.
- Hợp đồng chỉ là lớp thương mại: cán bộ nghiệp vụ vẫn quản lý theo mục tiêu. Dòng hợp đồng sinh định biên cho mục tiêu.
- Nghiệm thu theo giờ: giá trị = đơn giá tháng × giờ thực tế ÷ giờ phải cung cấp, trừ phạt nếu hợp đồng quy định. Giờ thực tế là giờ vị trí có người (không cộng chồng ca) từ công đã khóa. Ví dụ biên bản mẫu: 1 vị trí 24/24 × 31 ngày (744 giờ) + 1 vị trí 12 giờ ngày thường × 23 ngày (276 giờ) = 1.020 giờ.
- Dòng hợp đồng có cờ **"tính đủ theo hợp đồng, không cần ca"** (`full_by_contract`, 14/12/2026): vị trí có tiền nhưng không xếp ca (vd chỉ để hợp thức hóa chi phí hoa hồng). Nghiệm thu coi giờ thực tế = giờ phải cung cấp trong các ngày dòng hiệu lực (theo phụ lục), không cần công; biên bản ghi rõ "Tính đủ theo hợp đồng". Bật ở form dòng hợp đồng / phụ lục.
- Biên bản in, ký giấy, khách xác nhận trên giấy; hệ thống ghi "Đã xác nhận" kèm ảnh/scan rồi chuyển kế toán xuất hóa đơn.

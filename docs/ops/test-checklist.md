# Checklist test thủ công (những gì đã có trên `main`)

Dùng khi tự thử bản cài trên iMac với MySQL 8.4 thật và điện thoại thật. Mỗi mục: làm theo bước, tick khi kết quả đúng như mô tả. Gặp sai thì ghi lại: bước, tài khoản, thông báo lỗi (mã `code` nếu có), giờ xảy ra.

Chỉ dùng **dữ liệu giả** (file trong `packages/importer/fixtures/`), không đưa CCCD/nhân viên thật lên bản demo.

## 0. Chuẩn bị

- [ ] Cập nhật bản cài: `bash scripts/update.sh` (tự pull, build, `db:deploy` chạy migration). Thấy migration `must_change_password` được áp, `pm2 status` có `bvsv-api`, `bvsv-worker`, `bvsv-web` online.
- [ ] `curl -s localhost:4100/health` trả `ok`; mở `http://localhost:3100` ra trang đăng nhập.
- [ ] Có tài khoản quản trị: đặt `SEED_ADMIN_USERNAME`, `SEED_ADMIN_PASSWORD` trong `.env` rồi `pnpm db:seed` (chạy lại không tạo trùng). Seed tạo 7 vai trò + Công ty → 3 miền (MB, MT, MN).
- [ ] Nhập Excel: đăng nhập bằng tài khoản có quyền `people.write` (admin) rồi vào `/quan-tri/nhap-excel`; không cần biến môi trường.
- [ ] App điện thoại: điện thoại cùng Wi-Fi với iMac, `.env` có `EXPO_PUBLIC_API_URL=http://<IP-iMac>:4100/api`, chạy `pnpm --filter @bvsv/mobile dev`, mở bằng Expo Go. Để trống biến này thì app chạy **dữ liệu giả** (không phải bản test thật).

### Tài khoản dùng để thử

Tạo ở mục 3 (Quản lý tài khoản), ghi lại mật khẩu tạm:

| Tên gợi ý | Vai trò                  | Gắn ở đâu             | Dùng cho                                  |
| --------- | ------------------------ | --------------------- | ----------------------------------------- |
| `admin`   | Quản trị hệ thống (seed) | Công ty               | Mọi thứ                                   |
| `tp.hc`   | Trưởng phòng Hành chính  | Công ty hoặc miền MN  | Mẫu ca, kỳ công, luồng duyệt, duyệt cấp 2 |
| `hc.cn1`  | Hành chính chi nhánh     | Chi nhánh CN1         | Phân ca, đơn giải trình, duyệt cấp 1      |
| `hc.cn2`  | Hành chính chi nhánh     | Chi nhánh CN2         | Kiểm phạm vi, xác nhận điều động          |
| `cb.a`    | Cán bộ nghiệp vụ         | CN1 + giao mục tiêu A | App điện thoại: chấm công, cảnh báo       |
| `cb.b`    | Cán bộ nghiệp vụ         | CN2 + giao mục tiêu B | Điều động chéo                            |
| `lanhdao` | Ban lãnh đạo             | Công ty               | Xem, duyệt, nhận cảnh báo cấp 3           |

### Dữ liệu chưa có màn hình (làm bằng SQL)

Web chưa có màn tạo/sửa mục tiêu, vị trí gác, định biên, và chưa hiện mã QR của nhân viên. Chạy trong `mysql bvsv` (thay giá trị trong `<>`):

```sql
-- Tọa độ mục tiêu (để thử GPS/geofence; NULL = bỏ kiểm, gắn cờ site_no_geo)
UPDATE sites SET lat=<vĩ độ>, lng=<kinh độ>, radius_m=150 WHERE code='<mã mục tiêu>';
-- Đánh dấu chốt lẻ (để thử chấm hộ từ xa)
UPDATE sites SET is_single_guard=1 WHERE code='<mã mục tiêu>';
-- Thêm vị trí gác
INSERT INTO posts (id, site_id, name, sort) SELECT UUID(), id, 'Cổng chính', 1 FROM sites WHERE code='<mã>';
-- Định biên: 1 người/vị trí, mọi ngày trong tuần (1 = thứ Hai ... 7 = Chủ nhật), cho ca <mã ca>
INSERT INTO post_requirements (id, post_id, shift_template_id, weekdays, headcount, from_date)
SELECT UUID(), p.id, t.id, '[1,2,3,4,5,6,7]', 1, CURDATE()
FROM posts p JOIN sites s ON s.id=p.site_id JOIN shift_templates t ON t.code='<mã ca>' WHERE s.code='<mã>';
-- Lấy token QR của nhân viên để in/hiện QR (nội dung QR = BVSV:<token> hoặc chỉ token)
SELECT e.code, p.full_name, e.qr_token FROM employees e JOIN persons p ON p.id=e.person_id LIMIT 5;
-- Rút ngắn thời gian khóa để thử khóa công nhanh (mặc định 120 phút sau giờ kết thúc ca)
UPDATE shift_templates SET lock_after_min=5 WHERE code='<mã ca test>';
```

Tạo mã QR từ token bằng bất kỳ trang tạo QR nào, mở trên máy khác để điện thoại quét. Kiểm lại tên cột với `DESCRIBE <bảng>` nếu câu lệnh báo lỗi.

## 1. Nhập Excel

Tài khoản: `admin`. Màn: Hệ thống → Nhập Excel (`/nhap-excel`).

- [ ] Chọn loại **Khách hàng**, tải `packages/importer/fixtures/customers.fake.xlsx` → **Kiểm tra**: hiện bảng lỗi/cảnh báo theo dòng, không hiện dữ liệu cá nhân.
- [ ] **Xác nhận ghi** → Khách hàng & mục tiêu có dữ liệu (khách → chi nhánh của khách → mục tiêu).
- [ ] Tương tự với **Nhân viên** `employees.fake.xlsx` → Nhân sự có danh sách, Cây tổ chức có chi nhánh CNx dưới miền.
- [ ] Ghi lại lần hai cùng file: không sinh bản ghi trùng (số nhân viên/mục tiêu không đổi).
- [ ] Dòng thiếu CCCD bị báo lỗi, không ghi; SĐT/ngày sai định dạng hiện cảnh báo.
- [ ] Tài khoản cán bộ nghiệp vụ do file tạo ra nằm ở trạng thái **khóa**, vai trò Cán bộ nghiệp vụ, đã gắn mục tiêu (xem ở Quản lý tài khoản).

## 2. Đăng nhập, phiên, mật khẩu

- [ ] Web: đăng nhập `admin` đúng mật khẩu → vào Tổng quan. Tải lại trang (F5) vẫn còn phiên.
- [ ] Sai mật khẩu: thông báo chung, không nói tài khoản có tồn tại hay không (thử cả tên không tồn tại, thông báo giống nhau).
- [ ] Sai 5 lần liên tiếp → lần sau bị chặn (khóa tạm 15 phút) kể cả nhập đúng; quản trị bấm **Mở khóa** ở Quản lý tài khoản thì đăng nhập lại được ngay.
- [ ] Mở trực tiếp `/tong-quan` khi chưa đăng nhập → chuyển về `/dang-nhap`.
- [ ] Đăng xuất → quay lại trang đăng nhập; nút Back không vào lại được trang quản trị.
- [ ] Trang **Đổi mật khẩu** tự nguyện: sai mật khẩu cũ báo lỗi; mật khẩu mới trùng cũ bị từ chối; đổi xong các phiên khác (vd. trên app) bị đăng xuất.
- [ ] Điện thoại: đăng nhập app bằng `cb.a`; tắt hẳn app mở lại vẫn còn phiên.
- [ ] Để app không dùng hơn 15 phút rồi thao tác: không bị đá ra (tự làm mới phiên).
- [ ] Giao diện web sáng/tối đổi được và nhớ sau khi tải lại; `Ctrl+K` (⌘K) mở tìm nhanh.

## 3. Quản lý tài khoản và phân quyền

Tài khoản: `admin` rồi `tp.hc`. Màn: Hệ thống → Tài khoản & quyền.

- [ ] Tạo tài khoản không nhập mật khẩu → hiện **mật khẩu tạm một lần**. Tạo đủ các tài khoản ở bảng trên.
- [ ] Gán vai trò theo đơn vị; với Cán bộ nghiệp vụ giao mục tiêu (từ ngày). Vai trò khác giao mục tiêu bị từ chối.
- [ ] Liên kết tài khoản với nhân viên khi tạo, và liên kết/gỡ ở chi tiết. Nhân viên đã có tài khoản không liên kết được lần nữa. Nhân sự có cột Tài khoản và nút **Tạo tài khoản** điền sẵn.
- [ ] **Khóa** một tài khoản đang đăng nhập trên máy khác → máy đó bị đăng xuất ngay ở thao tác kế tiếp. **Mở khóa** đăng nhập lại được.
- [ ] **Đặt lại mật khẩu** → mật khẩu tạm mới, mọi phiên cũ bị đăng xuất.
- [ ] Chống nâng quyền: `tp.hc` không cấp được vai trò Quản trị/Ban lãnh đạo/Trưởng phòng; không sửa/khóa được `admin` hay chính mình. `admin` không tự gỡ vai trò quản trị hay tự khóa được.
- [ ] Phạm vi: `hc.cn1` chỉ thấy nhân sự, mục tiêu, tài khoản thuộc CN1; không thấy CN2. Cán bộ `cb.a` chỉ thấy mục tiêu A và nhân viên biên chế/điều động tới A.
- [ ] Gỡ mục tiêu khỏi `cb.a` → app của `cb.a` không còn thấy mục tiêu đó (có hiệu lực ngay, tối đa vài phút).
- [ ] Mã nhân viên (CCCD) bị che còn 4 số cuối với vai trò không có quyền xem dữ liệu nhạy cảm (vd. `tp.hc`, `lanhdao`); Hành chính chi nhánh xem được đầy đủ.

## 4. Bắt đổi mật khẩu lần đầu

- [ ] Web: đăng nhập tài khoản vừa tạo bằng mật khẩu tạm → chỉ vào được màn **Đổi mật khẩu**, không vào màn khác.
- [ ] Đổi xong → dùng bình thường, không phải đăng nhập lại.
- [ ] App: đăng nhập `cb.a` lần đầu (hoặc sau khi đặt lại mật khẩu) → chỉ hiện màn Đổi mật khẩu; đổi xong tải dữ liệu bình thường.

## 5. Tự đăng ký (SĐT + CCCD)

Cần một nhân viên giả có SĐT trong hồ sơ và chưa có tài khoản: lấy CCCD + SĐT của một dòng trong `employees.fake.xlsx` đã nhập ở mục 1.

- [ ] Web: màn đăng nhập → **Đăng ký** (`/dang-ky`), nhập CCCD + SĐT đúng hồ sơ + mật khẩu ≥ 8 ký tự → báo thành công, tên đăng nhập là SĐT.
- [ ] Đăng nhập tài khoản đó → màn **Tài khoản đang chờ quản lý cấp quyền**, không thấy dữ liệu.
- [ ] CCCD sai, SĐT lệch, hoặc nhân viên đã có tài khoản → cùng một thông báo lỗi chung.
- [ ] Thử sai liên tục (> 5 lần cùng CCCD hoặc > 10 lần từ một máy) → báo thử quá nhiều lần.
- [ ] `admin`/`hc.cn1`: Quản lý tài khoản lọc **Chưa có vai trò** thấy tài khoản mới; cấp vai trò + mục tiêu → người đó đăng nhập lại thấy dữ liệu.
- [ ] App: nút **Đăng ký** ở màn đăng nhập làm được như trên; màn chờ cấp quyền có nút **Kiểm tra lại**, sau khi được cấp quyền bấm thì vào app.

## 6. Cây tổ chức, khách hàng, mục tiêu

Tài khoản: `tp.hc`.

- [ ] Cây tổ chức: Công ty → 3 miền → chi nhánh. Thêm chi nhánh dưới một miền; ngừng/bật một đơn vị.
- [ ] `hc.cn1` không thêm/sửa được cây tổ chức.
- [ ] Khách hàng & mục tiêu: xem dạng cây khách → chi nhánh khách → mục tiêu (chỉ xem; tạo/sửa khách và gán chi nhánh hiện qua file Excel/mapping).
- [ ] Nhân sự: lọc theo đơn vị, tìm tên **không dấu** (gõ "nguyen van" ra "Nguyễn Văn"), phân trang.
- [ ] Tổng quan hiện số nhân sự, khách hàng, mục tiêu, đơn vị và cảnh báo đang mở.

## 7. Mẫu ca và phân ca

- [ ] `tp.hc`: Mẫu ca → tạo ca ngày (07:00–19:00, khung vào 06:00–08:00, khung ra 18:00–22:00) và một ca **qua đêm** (19:00–07:00). `hc.cn1` không tạo được mẫu ca.
- [ ] Tạo thêm một **ca test** bắt đầu vài phút tới, kết thúc sau 30 phút (khung vào/ra bao quanh giờ hiện tại) để thử chấm công ngay.
- [ ] `hc.cn1`: Phân ca theo tuần, xếp ca cho nhân viên tại mục tiêu A (hôm nay và vài ngày tới). Xếp ca ngày đã qua bị từ chối.
- [ ] Hủy một ca chưa có lượt chấm được; ca đã có lượt chấm không hủy được.

## 8. Chấm công trên app

Tài khoản: `cb.a` trên điện thoại, mục tiêu A, ca test đang trong khung chấm.

- [ ] Tab **Ca**: thấy mục tiêu, vị trí gác, quân số đã vào/thiếu, đếm ngược ca.
- [ ] **QR + ảnh**: quét QR nhân viên có ca → chụp ảnh → chấm vào thành công. Không chụp ảnh thì không cho gửi.
- [ ] GPS: mục tiêu có tọa độ, đứng ngoài bán kính → bị từ chối "ngoài vùng". Mục tiêu chưa có tọa độ vẫn chấm được.
- [ ] QR của người không có ca hôm nay → báo không có lịch ca. Quét lại cùng người vừa vào → báo đã chấm vào.
- [ ] Chấm ra khi đến khung ra → thành công; chấm ra khi chưa vào → báo chưa chấm vào.
- [ ] Chấm ngoài khung giờ của mẫu ca → báo ngoài khung chấm.
- [ ] **Chọn tay**: chọn người từ danh sách + lý do ≥ 5 ký tự → thành công, lượt được gắn cờ chọn tay. Lý do ngắn bị từ chối. (Hạn mức 20 lượt/cán bộ/tháng, `MANUAL_PUNCH_MONTHLY_CAP`.)
- [ ] **Chấm hộ từ xa**: chỉ hiện/được phép ở mục tiêu chốt lẻ; nhập ghi chú cuộc gọi ≥ 5 ký tự → thành công. Ở mục tiêu thường bị từ chối.
- [ ] **Offline**: bật chế độ máy bay → chấm vào → lượt nằm trong Hàng đợi. Tắt chế độ máy bay → tự gửi trong ~30 giây hoặc bấm **Đồng bộ ngay**; không tạo lượt trùng. Tắt hẳn app khi đang có hàng đợi, mở lại vẫn còn.
- [ ] Lượt offline bị server từ chối (vd. ca đã khóa) bị bỏ khỏi hàng đợi và có thông báo trên màn Hàng đợi.
- [ ] Web `hc.cn1` → **Bảng trực ca**: thấy người vừa vào/ra theo mục tiêu, định biên theo vị trí, tự làm mới ~30 giây.
- [ ] Web **Nhật ký chấm công** (lượt chấm của chính người dùng): hủy một lượt chấm nhầm kèm lý do trước khi khóa → công ngày tính lại.
- [ ] Tab **Tìm người**: tìm theo cấp chỉ huy/khu vực, tìm không dấu, chỉ ra người trong phạm vi.

## 9. Điều động

- [ ] App `cb.a`: điều động người cùng phạm vi sang mục tiêu A cho ca hôm nay → có hiệu lực ngay, chấm được người đó tại A.
- [ ] App `cb.a`: điều động người của CN2 (của `cb.b`) → thành **lệnh nháp chờ xác nhận**, chỉ thấy họ tên; `cb.a` vẫn chấm được người đó.
- [ ] `hc.cn2` (web, Điều động → Cần xác nhận) **Xác nhận** lệnh → chuyển hiệu lực. Người tạo lệnh không tự xác nhận được.
- [ ] Hủy/từ chối lệnh chưa có lượt chấm → lịch ca trả về mục tiêu cũ. Lệnh đã có lượt chấm không hủy được.
- [ ] Web: tạo lệnh bằng tên hoặc mã QR thẻ; lọc chiều đến/đi/cần xác nhận.
- [ ] Web tab **Tìm người theo khu vực**: chọn mục tiêu/ngày/ca/lý do → miền → chi nhánh → chỉ huy → danh sách nhân viên kèm tình trạng rảnh/có ca/đã bị điều; chọn nhiều người và điều động.

## 10. Khóa công và đơn giải trình

Dùng ca test đã rút `lock_after_min=5`.

- [ ] Ca test có người chỉ vào không ra. Đợi quá giờ kết thúc + 5 phút (worker chạy mỗi phút) → ngày công bị khóa: người không chấm = vắng, thiếu ra = thiếu chấm ra.
- [ ] Sau khóa: chấm trên app bị từ chối "ca đã khóa"; hủy lượt chấm cũng bị từ chối.
- [ ] App: khi bị từ chối do khóa → nút **Lập đơn giải trình** (quên chấm vào/ra/khác, giờ đề xuất) → gửi được. Tôi → **Đơn giải trình của tôi** thấy đơn, hủy được đơn đang chờ.
- [ ] Web `hc.cn1` → Đơn giải trình: lập đơn đủ 5 loại (quên vào, quên ra, khác, chấm nhầm người, điều động). Giờ đề xuất lệch xa ca hoặc vào > ra bị từ chối. Lập trùng đơn cùng loại đang chờ bị từ chối.
- [ ] Đơn cho ngày quá 3 ngày (`REQUEST_MAX_AGE_DAYS`) bị từ chối.
- [ ] Luồng duyệt mặc định: `hc.cn1` duyệt cấp 1; đơn lập muộn hơn 3 ngày sau ngày công cần thêm `tp.hc` duyệt. Người lập không tự duyệt. Từ chối bắt buộc ghi lý do.
- [ ] Duyệt bước cuối → công ngày tính lại (ngày vẫn khóa), người lập nhận thông báo; chi tiết đơn có nhật ký từng bước và sự kiện điều chỉnh.
- [ ] `tp.hc` → Cấu hình: sửa luồng duyệt (thêm/bớt bước) → đơn mới đi theo luồng mới. (Các quy tắc khác trên màn Cấu hình mới là minh họa.)

## 11. Bảng công và kỳ công

- [ ] Bảng công (`hc.cn1`): xem theo tháng, theo ngày, khoảng ngày tùy ý (tối đa 63 ngày); lọc đơn vị, tìm tên, phân trang. Ô ngày hiện ca, trạng thái, công; ca chưa có công hiện "chờ". Tổng công, phút làm, phút đêm, số lần muộn/vắng/thiếu chấm đúng.
- [ ] Ca qua đêm tính vào **ngày bắt đầu ca**, có phút đêm (22:00–06:00).
- [ ] Bấm một ô → **nhật ký vết**: ai chấm, cách chấm, lượt đã hủy, có ảnh hay không, đơn giải trình và các bước duyệt.
- [ ] Kỳ công (`tp.hc`): tạo kỳ → Kiểm tra (liệt kê ca chưa khóa, đơn đang chờ) → **Chốt nháp** (chỉ khi mọi ca đã khóa) → Mở lại → **Chốt chính thức** (không còn đơn chờ). Sau chốt chính thức không mở lại được, đơn mới cho ngày trong kỳ bị từ chối.
- [ ] `hc.cn1` không chốt được kỳ công.

## 12. Cảnh báo thủng vị trí và leo thang

Cần vị trí gác có định biên (SQL ở mục 0) cho ca đang chạy tại mục tiêu A, và không ai chấm vào vị trí đó.

- [ ] Quá giờ cuối khung chấm vào 1 phút → có cảnh báo thủng vị trí (số người cần/thực có, số phút thiếu tăng dần). App `cb.a`: tab Cảnh báo có cảnh báo, badge hiện số, thấy thông báo.
- [ ] Không ai nhận sau 15 phút → lên cấp 2, `hc.cn1` nhận thông báo (chuông trên web). Sau 30 phút → cấp 3, `tp.hc`/`lanhdao` nhận thông báo.
- [ ] **Nhận xử lý** → ngừng leo thang; người khác nhận lần hai bị báo đã có người nhận.
- [ ] **Điều người thay** → tạo lệnh điều động tới mục tiêu → cảnh báo đóng kèm liên kết lệnh.
- [ ] **Đóng/Bỏ qua** bắt buộc lý do; cảnh báo đã đóng không tự mở lại.
- [ ] Đủ người trở lại (vd. đơn giải trình được duyệt) → cảnh báo tự đóng.
- [ ] Ca thiếu chấm ra sau khóa → có cảnh báo "thiếu check-out".
- [ ] Web Cảnh báo, panel cảnh báo ở Bảng trực ca và Tổng quan, số đếm ở menu khớp với app. Người ngoài phạm vi (`hc.cn2`) không thấy cảnh báo của mục tiêu A.

## 13. Nhật ký hệ thống

- [ ] Sau các bước trên, chạy `pnpm --filter @bvsv/api audit:verify` → báo chuỗi nhật ký nguyên vẹn.

## Chưa có (không cần test)

- Nhận diện khuôn mặt (nút "sắp có" trên app, PoC đang hoãn).
- Push notification thật trên điện thoại, Zalo/SMS cho hành chính và lãnh đạo (hiện chỉ thông báo trong ứng dụng; app tự làm mới ~45 giây).
- Xuất Excel bảng công cho kế toán, màn Báo cáo (đang là số liệu minh họa).
- Xác minh SĐT bằng OTP khi tự đăng ký.
- Màn tạo/sửa khách hàng, mục tiêu, vị trí gác, định biên, hiện/in mã QR nhân viên (đang làm bằng file Excel hoặc SQL ở mục 0).
- Hủy lượt chấm trên app (chỉ có trên web), đổi mật khẩu tự nguyện trên app, đơn "chấm nhầm người"/"điều động" và đính kèm ảnh trên app.
- Kiểm tra lệch giờ thiết bị khi offline, duyệt thiết bị mới, cảnh báo phụ (chấm trùng, ngoài vùng, lạm dụng chọn tay), cấu hình ngưỡng leo thang.

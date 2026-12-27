> Bản Markdown của [huong-dan-su-dung.html](huong-dan-su-dung.html) (bản HTML có sơ đồ, mục lục dính, lọc theo vai trò và in được đẹp hơn). Nội dung giống nhau.

Hướng dẫn sử dụng · phiên bản 13/12/2026

# Từ một bản hợp đồng đến tờ phiếu lương, trong một hệ thống.

BVSV là hệ thống chấm công cho công ty dịch vụ bảo vệ: hàng ngàn bảo vệ, hàng trăm mục tiêu, hai miền, nhiều chi nhánh. Nguyên tắc cốt lõi chỉ có một câu: **ngày nào chốt công ngày đó**. Công đã khóa thì chỉ sửa được bằng đơn giải trình có người duyệt, và mọi bước đều có nhật ký vết.

Tài liệu này dẫn bạn đi theo đúng đường đi của dữ liệu: ký hợp đồng, xếp người, chấm công ngoài hiện trường, chốt công, tính lương, thu tiền khách, đánh giá KPI. Đọc từ đầu đến cuối mất khoảng 40 phút. Chỉ cần việc của mình thì dùng mục lục bên trái hoặc nút chọn vai trò ở phần “Ai làm bước nào”.

`11 nhóm menu` · `7 vai trò` · `10 bước nghiệp vụ` · `1 hợp đồng mẫu xuyên suốt`

**Độ tin cậy của tài liệu này.** Tài liệu được viết bằng cách đọc mã nguồn, danh mục menu, các màn hình và tài liệu thiết kế của hệ thống trên nhánh `main` ngày 13/12/2026. **Chưa có ai mở giao diện thật để đối chiếu từng nút.** Tên nút, tên tab, tên menu được chép từ mã nguồn nên đáng tin; vị trí chính xác của một số nút nhỏ và vài hành vi suy ra từ mã thì đánh dấu **⚠ cần xác nhận**. Các con số trong hợp đồng mẫu là **giả định để minh họa**, không phải dữ liệu thật của khách.

## *Phần 0 · Bức tranh tổng thể* — Một dòng chảy, mười chặng

Hãy nhớ một câu: **hợp đồng sinh ra định biên, định biên sinh ra lịch trực, lịch trực sinh ra chấm công, chấm công sinh ra công ngày, công ngày sinh ra tiền** (cả tiền lương trả bảo vệ lẫn tiền thu của khách). Mỗi chặng dùng dữ liệu của chặng trước, nên làm sai ở đầu thì sai đến cuối.

    KHÁCH HÀNG → HỢP ĐỒNG → MỤC TIÊU + ĐỊNH BIÊN → NHÂN SỰ → LỊCH TRỰC + ĐIỀU ĐỘNG
                                                                  │
       ┌──────────────────────────────────────────────────────────┘
       ▼
    CHẤM CÔNG (mặt / QR + ảnh / chọn tay) ──► CẢNH BÁO THỦNG VỊ TRÍ (15' → HC, 30' → TP)
       │
       ▼
    KHÓA CÔNG NGÀY (tự động) → ĐƠN GIẢI TRÌNH (duyệt nhiều cấp) → BẢNG CÔNG, KỲ CÔNG (chốt nháp → chính thức)
       │
       ├──► BẢNG LƯƠNG (mức lương, phụ cấp, khoản trừ, bảng lương kế toán, kế hoạch chi)
       ├──► NGHIỆM THU → PHẢI THU (biên bản theo giờ thực tế, phiếu thu, tuổi nợ)
       └──► KPI CHI NHÁNH + KHEN THƯỞNG (100 điểm)

Hình 1. Đường đi của dữ liệu. Ô vàng = chuẩn bị (làm một lần, chỉnh khi đổi hợp đồng). Ô xanh lá = vận hành hằng ngày. Ô xanh dương = cuối tháng, ra tiền. Ô tím = đánh giá.

#### Chuẩn bị

Làm khi có khách mới hoặc hợp đồng mới: khách hàng → hợp đồng → mục tiêu/định biên → nhân sự → lịch trực. Làm đúng thì ngày thường gần như không phải đụng đến.

#### Mỗi ngày

Cán bộ chấm công trên điện thoại, hệ thống tự cảnh báo thủng vị trí, tự khóa công sau ca. Hành chính chỉ xử lý ngoại lệ: cảnh báo, điều động đột xuất, đơn giải trình.

#### Mỗi tháng

Kiểm tra công đã khóa hết, chốt kỳ công, tính bảng lương, lập biên bản nghiệm thu, sinh khoản phải thu, xem KPI chi nhánh.

### Ba quy tắc sắt của hệ thống

#### 1 · Công không sửa trực tiếp

Mỗi lượt chấm là một bản ghi chỉ thêm, không sửa, không xóa. “Công ngày” là kết quả hệ thống tính lại từ các lượt chấm. Muốn sửa công đã khóa phải có đơn giải trình được duyệt.

#### 2 · Mỗi người chỉ thấy phần của mình

Cán bộ chỉ thấy mục tiêu được giao. Hành chính chi nhánh chỉ thấy đơn vị mình. Thấy gì do **vai trò + đơn vị + mục tiêu được giao** quyết định, không phải do bạn tự lọc.

#### 3 · Giờ của máy chủ là giờ chuẩn

Giờ chấm công lấy từ máy chủ, không lấy từ điện thoại, nên chỉnh giờ máy cũng không gian lận được. Ca qua đêm tính vào **ngày bắt đầu ca**.

## *Phần 0 · Thuật ngữ* — Nói cùng một thứ tiếng

Người mới thường vấp ở chỗ “mục tiêu”, “vị trí”, “định biên”, “ca” nghe giống nhau mà khác hẳn nhau. Hình dưới là cách chúng lồng vào nhau; bảng sau là định nghĩa ngắn.

    Khách hàng (Ngân hàng Mẫu)
     └─ Chi nhánh khách (CN Đồng Nai)
         └─ Mục tiêu (PGD Biên Hòa)  ← nơi bảo vệ đứng gác, có tọa độ GPS
             ├─ Vị trí gác "Cổng chính"  ← một chỗ đứng cụ thể
             │    └─ Định biên: ca ngày 1 người, ca đêm 1 người, thứ 2–CN
             └─ Vị trí gác "Hầm xe"
                  └─ Định biên: ca ngày 1 người, thứ 2–T7
    Hợp đồng ký với khách → chứa các "dòng dịch vụ" (vị trí × số lượng × đơn giá) cho từng mục tiêu

**Đơn vị (cây tổ chức)**

Cây của Sao Vàng: Công ty → 3 miền (Bắc, Trung, Nam) → Chi nhánh. Khách hàng **không** nằm trong cây này. Cây này dùng để phân quyền và chia báo cáo.

**Nhóm khách hàng**

Gom nhiều khách cùng một tập đoàn (ví dụ một ngân hàng có nhiều pháp nhân). Nhóm là tầng cao nhất của cây khách hàng.

**Khách hàng**

Bên ký hợp đồng thuê bảo vệ, có mã số thuế. Khách có tên ngắn để hiển thị gọn trên cây.

**Chi nhánh khách**

Chi nhánh, phòng giao dịch hoặc hội sở của khách. Nằm dưới khách, chứa các mục tiêu.

**Mục tiêu (site)**

Một địa điểm bảo vệ cụ thể của khách: một phòng giao dịch, một nhà máy. Có địa chỉ, tọa độ, bán kính chấm công và do **một chi nhánh Sao Vàng** phụ trách.

**Bán kính chấm công**

Vòng tròn quanh tọa độ mục tiêu (10–5000 m). Chấm công mà điện thoại nằm ngoài vòng này bị từ chối hoặc bị gắn cờ “chấm ngoài bán kính”.

**Chốt lẻ**

Mục tiêu chỉ có 1 bảo vệ, không có chỉ huy tại chỗ (thường là ngân hàng nhỏ). Chỉ mục tiêu này mới được “chấm hộ từ xa”.

**Vị trí gác (post)**

Chỗ đứng cụ thể trong mục tiêu: cổng chính, hầm xe, quầy giao dịch. Không phải “chức danh”.

**Danh mục vị trí / dịch vụ**

Danh mục dùng trong hợp đồng, có hai loại: **Vị trí** (ví dụ 12 giờ ngày thường, 24/24) và **Nhóm dịch vụ** (bảo vệ, vệ sinh…). Mỗi vị trí có số giờ yêu cầu mỗi ngày và lịch (mọi ngày hoặc ngày làm việc).

**Dòng dịch vụ**

Một dòng trong hợp đồng: mục tiêu nào, vị trí gì, số lượng, đơn giá tháng chưa VAT, hiệu lực từ ngày nào đến ngày nào.

**Phụ lục**

Thay đổi sau khi ký: gia hạn, đổi số lượng, đổi đơn giá, thêm hoặc bớt mục tiêu. Có hiệu lực từ một ngày, **không ghi đè** dòng gốc nên lịch sử luôn còn.

**Định biên**

Số người **cần có** ở mỗi vị trí gác, theo từng ca và từng thứ trong tuần. Là “đề bài”; lịch trực là “bài làm”. Bảng trực ca và cảnh báo thủng vị trí so thực tế với định biên.

**Mẫu ca**

Khuôn của một ca: giờ vào, giờ ra, khung giờ được phép chấm vào/ra, số công quy đổi, thời gian tự khóa. Ví dụ ca ngày 07:00–19:00, ca đêm 19:00–07:00.

**Khung chấm**

Khoảng giờ cho phép bấm “vào” hoặc “ra” của một ca (ví dụ vào từ 06:00 đến 08:00). Ngoài khung thì nút chấm bị khóa và máy chủ từ chối.

**Lịch trực (phân ca)**

Ai đứng vị trí nào, ca nào, ngày nào. Xếp vào các ô của định biên.

**Lệnh điều động**

Mượn một người sang mục tiêu khác cho **một ca của một ngày**. Người cùng phạm vi thì có hiệu lực ngay; người của đơn vị khác thì chờ bên họ xác nhận. Có thêm loại “điều động tăng cường”.

**Lượt chấm**

Một lần bấm vào hoặc ra. Ghi: ai chấm, chấm cho ai, bằng cách nào (mặt, thẻ QR, chọn tay, từ xa), ảnh, tọa độ, giờ máy chủ. Chỉ thêm, không sửa; muốn bỏ thì “hủy” kèm lý do (trước khi khóa).

**Công ngày**

Kết quả hệ thống **tự tính** từ các lượt chấm của một người trong một ca: giờ làm, phút làm đêm, đi muộn, vắng, thiếu chấm ra, số công. Trạng thái: Đủ công, Đi muộn, Thiếu chấm vào, Thiếu chấm ra, Vắng, Nghỉ phép, Ngày lễ.

**Khóa công**

Sau giờ kết thúc ca một khoảng (mặc định 120 phút, chỉnh theo mẫu ca) công ngày tự chuyển sang “đã khóa”. Từ đó không chấm bù, không hủy lượt chấm được nữa.

**Đơn giải trình**

Đề nghị sửa công sau khi khóa: quên chấm vào, quên chấm ra, chấm nhầm người, điều động, nghỉ phép, đổi ca, khác. Phải được duyệt đủ các cấp.

**Chấm hộ từ xa**

Cán bộ chấm cho bảo vệ ở chốt lẻ dựa trên cuộc gọi nhận ca. Là cách chấm yếu nhất nên luôn gắn cờ và bắt buộc ghi chú.

**Thủng vị trí**

Quá khung chấm vào mà vị trí còn thiếu người so với định biên. Không phải “chưa có ai”: thiếu 1 trong 5 người cũng là thủng.

**Kỳ công**

Khoảng thời gian tổng hợp công để tính lương. Có hai lần chốt: **chốt nháp** (khi mọi ca đã khóa) và **chốt chính thức** (khi không còn đơn chờ; không mở lại được).

**Nghiệm thu**

Biên bản chốt với khách cuối tháng: giờ thực tế bảo vệ có mặt so với giờ phải cung cấp theo hợp đồng, từ đó ra số tiền được thanh toán.

**Phải thu**

Khoản tiền khách còn nợ theo từng kỳ thanh toán của hợp đồng; ghi nhận phiếu thu khi khách trả; xem tuổi nợ.

**Phạm vi (scope)**

Tập đơn vị, mục tiêu, nhân sự mà một tài khoản được thấy. Do vai trò gắn với đơn vị nào, mục tiêu nào được giao riêng và ủy quyền đang hiệu lực quyết định.

**Mục tiêu thử**

Mục tiêu dùng để tập, thử hệ thống. Mọi báo cáo, KPI, bảng lương, phải thu tự bỏ qua mục tiêu thử, nên thử thoải mái không làm bẩn số liệu thật.

## *Phần 0 · Ai làm bước nào* — Bảy vai trò, mười chặng

Hệ thống có 7 vai trò dựng sẵn.

| Vai trò                   | Phạm vi thấy                          | Làm được gì chính                                                                                                            | Không làm được                                                                                        |
|---------------------------|---------------------------------------|------------------------------------------------------------------------------------------------------------------------------|-------------------------------------------------------------------------------------------------------|
| *Quản trị hệ thống*       | Toàn công ty                          | Mọi thứ: tài khoản, phân quyền, cấu hình, dữ liệu nền, sao lưu.                                                              | Không tự khóa mình, không tự gỡ vai trò quản trị của mình.                                            |
| *Ban lãnh đạo*            | Theo đơn vị được gán                  | Xem tổng quan, báo cáo, bảng lương (chỉ xem), duyệt đơn giải trình cấp cao, nhận cảnh báo cấp 3.                             | Không ghi dữ liệu nghiệp vụ, không tạo hợp đồng.                                                      |
| *Trưởng phòng Hành chính* | Theo đơn vị được gán (thường cả miền) | Cây tổ chức, mẫu ca, hợp đồng, hồ sơ nhân sự, **chốt kỳ công**, duyệt đơn cấp 2, quy tắc nghiệp vụ, bảng lương (đọc và ghi). | —                                                                                                     |
| *Hành chính chi nhánh*    | Một chi nhánh và con                  | Hợp đồng và mục tiêu của chi nhánh, tiếp nhận nhân sự, xếp lịch trực, điều động, lập và duyệt đơn cấp 1, xem số CCCD đầy đủ. | Không sửa mẫu ca, cây tổ chức; không chốt kỳ công; **không có quyền lương** (cố ý, dữ liệu nhạy cảm). |
| *Cán bộ nghiệp vụ*        | Chỉ mục tiêu được giao riêng          | Chấm công trên điện thoại, chấm hộ từ xa (chốt lẻ), điều động, xử lý cảnh báo, lập đơn giải trình.                           | Thấy mục tiêu nào chỉ khi đã được giao mục tiêu đó.                                                   |
| *Chỉ huy mục tiêu*        | Chỉ mục tiêu được giao                | Chấm công tại mục tiêu của mình, xem lịch, lập đơn giải trình.                                                               | Không chấm hộ từ xa, không điều động, không nhận xử lý cảnh báo.                                      |
| *Kế toán*                 | Theo đơn vị được gán                  | Bảng lương, bảng lương kế toán, hồ sơ chi trả, xuất Excel lương, xem hợp đồng và công.                                       | Không sửa công, không duyệt đơn.                                                                      |

### Ma trận: chặng nào do ai làm

| Chặng                            | Admin | Lãnh đạo  | TP HC                   | HC CN                    | Cán bộ NV     | Chỉ huy     | Kế toán |
|----------------------------------|-------|-----------|-------------------------|--------------------------|---------------|-------------|---------|
| 1 Quản trị hệ thống, tài khoản   | ●     |           | ◐ (không cấp quyền cao) | ◐ (trong chi nhánh)      |               |             |         |
| 2–3 Khách hàng, hợp đồng         | ●     | ○         | ●                       | ●                        |               |             | ○       |
| 4 Mục tiêu, định biên, mẫu ca    | ●     | ○         | ● (mẫu ca)              | ● (mục tiêu)             | ○             | ○           | ○       |
| 5 Tiếp nhận nhân sự              | ●     | ○         | ●                       | ●                        | ○             | ○           |         |
| 6 Lịch trực, điều động           | ●     | ○         | ●                       | ●                        | ● (điều động) | ○           |         |
| 7 Chấm công, cảnh báo            | ●     | ○         | ●                       | ●                        | ●             | ● (chấm)    |         |
| 8 Giải trình, bảng công, kỳ công | ●     | ● (duyệt) | ● (duyệt, chốt kỳ)      | ● (lập, duyệt cấp 1)     | ● (lập đơn)   | ● (lập đơn) | ○       |
| 9 Nghiệm thu, lương, phải thu    | ●     | ○ (lương) | ●                       | ● (nghiệm thu, phải thu) |               |             | ●       |
| 10 KPI, khen thưởng              | ●     | ●         | ●                       | ○                        |               |             |         |

● làm chính · ◐ làm một phần · ○ chỉ xem. Bảng được suy từ danh sách quyền của 7 vai trò dựng sẵn; khách có thể tạo vai trò riêng nên thực tế có thể khác. Cột Kế toán “nghiệm thu” là ⚠ cần xác nhận (kế toán nhận biên bản sau khi chuyển kế toán).

## *Phần 0 · Hợp đồng mẫu* — Ngân hàng Mẫu, CN Đồng Nai

Từ đây đến hết tài liệu ta theo dõi **một hợp đồng giả**, để mỗi chặng có ví dụ cụ thể. Số liệu hoàn toàn giả định.

**Hợp đồng mẫu.** **Khách:** Ngân hàng Mẫu (nhóm “Ngân hàng Mẫu”), chi nhánh khách “CN Đồng Nai”.  
**Mục tiêu:** PGD Biên Hòa, do chi nhánh Sao Vàng “CN2” (miền Nam) phụ trách. Có tọa độ, bán kính 150 m.  
**Hợp đồng số** `HD-2026/001`, thời hạn 01/01/2026 – 31/12/2026, giá tính theo tháng, chưa VAT:

| Dòng dịch vụ                         | Số lượng | Đơn giá/tháng    | Giờ phải cung cấp (tháng 12/2026, 31 ngày) |
|--------------------------------------|----------|------------------|--------------------------------------------|
| Cổng chính, 24/24 mọi ngày           | 1        | 15.000.000 đ     | 24 × 31 = 744 giờ                          |
| Quầy giao dịch, 12 giờ ngày làm việc | 1        | 9.000.000 đ      | 12 × 23 = 276 giờ                          |
| **Cộng**                             |          | **24.000.000 đ** | **1.020 giờ**                              |

**Nhân sự:** ba bảo vệ *An*, *Bình*, *Cường* luân phiên ca ngày/đêm. *Dũng* là cán bộ nghiệp vụ phụ trách mục tiêu. *Hà* là hành chính CN2. *Lan* là kế toán.

Ở mỗi chặng dưới đây bạn sẽ gặp lại khung màu vàng “Ví dụ” với các nhân vật này.

## *Bước 01 · Quản trị hệ thống* — Dựng nền: tài khoản, quyền, phạm vi

**Ai làm***Quản trịTP Hành chínhHC chi nhánh*

**Menu**11. Quản trị hệ thống

**Làm khi nào**Lúc triển khai, và mỗi khi có người vào/nghỉ/đổi việc

Trước khi ai chấm công được, hệ thống phải biết **ai là ai** (tài khoản), **được làm gì** (vai trò), **được thấy cái gì** (đơn vị và mục tiêu). Ba thứ này tách bạch; hiểu rõ chúng là hiểu 80% chuyện “sao tôi không thấy mục tiêu X”.

### 1.1 Đăng nhập và đổi mật khẩu lần đầu

1.  Mở địa chỉ hệ thống (ví dụ `erp` của công ty) → trang **Đăng nhập**. Nhập tên đăng nhập và mật khẩu.
2.  Tài khoản mới tạo, hoặc vừa được đặt lại mật khẩu, **bị buộc đổi mật khẩu**: chỉ vào được trang **Đổi mật khẩu** cho đến khi đổi xong.
3.  Sai mật khẩu 5 lần liên tiếp thì tài khoản bị khóa tạm 15 phút. Quản trị có thể **Mở khóa** ngay.

**Mẹo.** Hệ thống không cho biết tên đăng nhập có tồn tại hay không khi bạn gõ sai (cố ý, để chống dò tài khoản). Đừng mất công đoán, hãy nhờ quản trị kiểm tra.

Thanh trên cùng có chuông thông báo, nút đổi giao diện sáng/tối (hệ thống nhớ lựa chọn) và ô **Phạm vi làm việc** để lọc sẵn một miền/chi nhánh cho mọi danh sách. Phím <span class="kbd">Ctrl</span>+<span class="kbd">K</span> (macOS: <span class="kbd">⌘</span>+<span class="kbd">K</span>) mở tìm nhanh.

### 1.2 Tạo tài khoản và cấp quyền

`11. Quản trị hệ thống › Quản lý tài khoản`

1.  Bấm **Thêm tài khoản**. Có thể để trống mật khẩu: hệ thống sinh **mật khẩu tạm một lần**, hãy ghi lại và đưa cho người dùng ngay, vì sau đó không xem lại được.
2.  Nên **liên kết với nhân viên** (ô “Liên kết với nhân viên”) để biết tài khoản này là ai trong hồ sơ nhân sự. Mỗi nhân viên chỉ gắn với một tài khoản.
3.  Mở chi tiết tài khoản → phần vai trò → chọn **Vai trò** và **Đơn vị** → **Gán**. Vai trò + đơn vị cho biết “làm gì, ở nhánh nào của cây tổ chức”.
4.  Với **Cán bộ nghiệp vụ** và **Chỉ huy mục tiêu**, phải giao thêm **mục tiêu cụ thể** (kèm “Từ ngày”, “Đến ngày” nếu có hạn). Chưa giao mục tiêu thì họ không thấy gì. Gỡ mục tiêu thì mất quyền thấy ngay (tối đa vài phút).

**Ví dụ.** Hà (hành chính CN2) tạo tài khoản `dung.cb` cho Dũng, liên kết hồ sơ Dũng, gán vai trò *Cán bộ nghiệp vụ* ở đơn vị CN2, rồi giao mục tiêu *PGD Biên Hòa* từ 01/01/2026. Từ phút đó Dũng mở điện thoại là thấy PGD Biên Hòa và ba bảo vệ biên chế tại đó, không thấy mục tiêu nào khác.

#### Tự đăng ký (không cần quản trị tạo tay)

Nhân viên đã có hồ sơ (nhập từ Excel hoặc qua Tiếp nhận) có thể vào trang **Đăng ký**, nhập **CCCD + số điện thoại đúng hồ sơ** + mật khẩu từ 8 ký tự. Tài khoản tự tạo, tên đăng nhập là số điện thoại, nhưng ở trạng thái **“chờ quản lý cấp quyền”**: đăng nhập được nhưng không thấy dữ liệu. Quản trị lọc **Chưa có vai trò**, gán vai trò và mục tiêu là xong. Mọi lỗi (sai CCCD, lệch SĐT, đã có tài khoản) đều báo chung một câu để không lộ thông tin.

#### Các thao tác khác trên tài khoản

- **Khóa / Mở khóa**: khóa là máy khác đang đăng nhập bị đá ra ở thao tác kế tiếp.
- **Đặt lại mật khẩu**: sinh mật khẩu tạm mới, mọi phiên cũ bị đăng xuất.
- **Chống nâng quyền**: Trưởng phòng Hành chính không cấp được vai trò Quản trị hay Ban lãnh đạo; không ai sửa/khóa được tài khoản quản trị gốc hay chính mình.

### 1.3 Phạm vi, ủy quyền, cấu hình, dữ liệu

| Mục menu                                                          | Dùng để                                                                                                                                                                                                                |
|-------------------------------------------------------------------|------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------|
| **Vai trò và phân quyền**                                         | Xem 7 vai trò dựng sẵn và quyền của từng vai trò.                                                                                                                                                                      |
| **Phạm vi quản lý dữ liệu**                                       | Chỉ xem. Gõ tài khoản, mục tiêu hoặc đơn vị để biết **ai đang thấy gì và vì sao**. Đây là công cụ đầu tiên cần mở khi có người báo “không thấy mục tiêu”.                                                              |
| **Quản lý ủy quyền**                                              | Ủy quyền tạm thời tối đa 90 ngày: người nhận xem và xử lý được dữ liệu trong phạm vi của bạn nhưng **không nhận thêm quyền thao tác**, và ủy quyền không bắc cầu. Thu hồi có hiệu lực ngay. Dùng khi cán bộ nghỉ phép. |
| **Cấu hình quy tắc nghiệp vụ** · **Cấu hình quy trình phê duyệt** | Chỉnh quy tắc (hạn lập đơn, ngưỡng…) và **luồng duyệt đơn giải trình** (thêm bớt cấp duyệt). Đơn mới đi theo luồng mới.                                                                                                |
| **Nhập, xuất dữ liệu Excel**                                      | Nhập hàng loạt khách hàng, nhân viên… Có bước **Kiểm tra** (báo lỗi theo dòng, không ghi) trước khi **Xác nhận ghi**. Nhập lại cùng file không sinh bản ghi trùng.                                                     |
| **Nhật ký hệ thống**                                              | Mọi thao tác ghi và đăng nhập đều có vết, nối chuỗi mã băm để không sửa lén được.                                                                                                                                      |
| **Sao lưu dữ liệu**                                               | Theo dõi sao lưu và khôi phục.                                                                                                                                                                                         |
| **Mục tiêu thử**                                                  | Tạo mục tiêu tập chấm công mà không làm bẩn báo cáo.                                                                                                                                                                   |

### 1.4 Danh mục nền trước khi vận hành

- **Cơ cấu tổ chức** (menu 02): Công ty → miền → chi nhánh Sao Vàng. Chỉ Quản trị và Trưởng phòng Hành chính sửa được.
- **Danh mục mẫu ca** (menu 04) và **Danh mục vị trí** (menu 03): xem ở bước 3 và 4.
- **Danh mục mức lương** (menu 07): xem ở bước 9.

**Lỗi thường gặp.** **“Cán bộ không thấy mục tiêu nào”**: gần như luôn là chưa giao mục tiêu (vai trò cấp mục tiêu), hoặc giao rồi nhưng “Đến ngày” đã qua. Mở *Phạm vi quản lý dữ liệu* kiểm tra trước.  
**“Số CCCD chỉ thấy 4 số cuối”**: đúng thiết kế; chỉ Hành chính chi nhánh (và quản trị) xem đầy đủ.

## *Bước 02 · Khách hàng* — Cây khách hàng: nơi mọi hợp đồng bắt đầu

**Ai làm***TP Hành chínhHC chi nhánhQuản trị*

**Menu**03. Khách hàng & hợp đồng › Danh mục khách hàng

Khách hàng là **đối tượng phục vụ, tách hẳn cây tổ chức của Sao Vàng**. Trang này là một cây bốn tầng: **Nhóm khách hàng › Khách hàng (mã số thuế) › Chi nhánh › Mục tiêu**.

    ▾ Nhóm: Ngân hàng Mẫu
       ▾ Khách: Ngân hàng Mẫu   MST 0312345678
          ▾ Chi nhánh: CN Đồng Nai
              • Mục tiêu: PGD Biên Hòa      ● đang hoạt động
              • Mục tiêu: PGD Long Khánh    Chốt lẻ
       ▸ Khách lẻ (chưa vào nhóm)

1.  (Tùy chọn) **Thêm nhóm** nếu khách thuộc một tập đoàn nhiều pháp nhân.
2.  **Thêm khách hàng**: nhập tên, mã số thuế (thiếu MST sẽ hiện nhãn **Chưa có MST**), tên ngắn để cây hiển thị gọn.
3.  Thêm **chi nhánh** của khách (loại “Chi nhánh / phòng giao dịch” hoặc “Hội sở”) rồi thêm **mục tiêu** bên dưới. Mục tiêu cần: mã (chữ không dấu, số, `-_.`), tên, **chi nhánh Sao Vàng phụ trách**, địa chỉ, tọa độ và bán kính chấm công, số vị trí/số bảo vệ kế hoạch.
4.  Cách khác để dựng nhanh hàng trăm mục tiêu: **Nhập, xuất dữ liệu Excel** loại **Khách hàng**.

#### Tính năng đáng biết

- **Tìm** theo tên khách, chi nhánh, mục tiêu hoặc địa chỉ; **Mở hết** / **Thu gọn hết**.
- **Di chuyển**: chọn nhiều dòng rồi chuyển mục tiêu sang chi nhánh/khách khác, chi nhánh sang khách khác, khách sang nhóm khác. **Hợp đồng đi theo mục tiêu.**
- **Xóa** (nút hiện khi rê chuột): chỉ xóa được khi không còn con hay dữ liệu liên quan. Hộp thoại sẽ liệt kê chính xác cái gì đang cản (*Không xóa được*) và cái gì chỉ bị gỡ chứ không mất (*Chỉ gỡ, không xóa người*). Nếu muốn xóa cả dữ liệu liên quan có nút **Xóa cả dữ liệu liên quan**, hãy đọc kỹ danh sách trước khi bấm.
- Mở một mục tiêu để thấy **vị trí theo hợp đồng** và **định biên đang hiệu lực**; từ đó in được **mã QR của mục tiêu** và quản lý **vị trí gác**.

**Ví dụ.** Hà tạo khách “Ngân hàng Mẫu”, chi nhánh “CN Đồng Nai”, mục tiêu `BH-PGD01` “PGD Biên Hòa”, gán CN2 phụ trách, đặt tọa độ 10.9447, 106.8243, bán kính 150 m. (Tọa độ giả.)

**Mẹo.** Chọn bán kính không quá chặt: GPS điện thoại trong nhà có thể lệch 30–80 m. 100–200 m là vùng an toàn cho phòng giao dịch. Mục tiêu **chưa có tọa độ** thì hệ thống bỏ kiểm GPS và gắn cờ “chưa có tọa độ”: tiện lúc đầu nhưng nên bổ sung sớm.

## *Bước 03 · Hợp đồng* — Tạo hợp đồng, dòng dịch vụ, phụ lục

**Ai làm***TP Hành chínhHC chi nhánh*

**Menu**03. Hợp đồng dịch vụ · Danh mục vị trí · Nhập hợp đồng từ Excel

Hợp đồng ở đây là **lớp thương mại**: ký với ai, bao nhiêu tiền, bao nhiêu vị trí. Nó **sinh ra định biên** cho mục tiêu, nên khai báo đúng ở đây thì phần sau gần như tự chạy. Giá tính **theo tháng, chưa VAT**.

### 3.1 Chuẩn bị danh mục vị trí

`03. Khách hàng & hợp đồng › Danh mục vị trí`

Mỗi loại dịch vụ trong hợp đồng phải chọn từ danh mục. Có hai loại mục: **Vị trí** (ví dụ “24/24 mọi ngày”, “12 giờ ngày làm việc”) và **Nhóm dịch vụ** (bảo vệ, vệ sinh…). Một vị trí khai báo **số giờ yêu cầu mỗi ngày** và **lịch** (*Mọi ngày* hoặc *Ngày làm việc*). Số giờ này chính là cơ sở tính “giờ phải cung cấp” lúc nghiệm thu.

Đổi tên một vị trí trong danh mục thì các dòng của hợp đồng **nháp** đổi theo. Hợp đồng đã hiệu lực, thanh lý hoặc hủy giữ tên lúc nhập; dòng được đặt tên riêng cũng giữ nguyên.

### 3.2 Tạo hợp đồng

`03. Khách hàng & hợp đồng › Hợp đồng dịch vụ`

1.  Mở trang, bấm thêm hợp đồng (hộp thoại **Thêm hợp đồng**) ⚠ <span class="small">tên nút ngoài danh sách có thể là “Thêm hợp đồng” hoặc dấu +; cần xác nhận khi chạy thật</span>.
2.  Điền: **Số hợp đồng**, **Khách hàng**, **Chi nhánh khách hàng** (chỉ khi ký riêng với một chi nhánh), **Chi nhánh phụ trách** (Sao Vàng), **Thời hạn**, **Ngày ký**, **Dịch vụ** (mặc định “Bảo vệ”), **Ghi chú**.
3.  Phần **Dịch vụ (đơn giá theo tháng, chưa VAT)**: mỗi dòng chọn **Mục tiêu**, **Vị trí (chọn từ danh mục)**, **Số lượng**, **Đơn giá/tháng**. Thêm nhiều dòng cho nhiều mục tiêu.
4.  Lưu. Hợp đồng mới có trạng thái nháp cho đến khi bạn chuyển trạng thái; chỉ hợp đồng nháp mới có nút **Xóa** đơn giản.

**Ví dụ.** Hà tạo `HD-2026/001` cho Ngân hàng Mẫu: dòng 1 PGD Biên Hòa × “24/24 mọi ngày” × 1 × 15.000.000; dòng 2 PGD Biên Hòa × “12 giờ ngày làm việc” × 1 × 9.000.000. Trang chi tiết hiện **Chưa VAT / tháng = 24.000.000**.

### 3.3 Trang chi tiết hợp đồng

Bấm một hợp đồng để mở ngăn chi tiết với các tab: **Dịch vụ**, **Hồ sơ** (tài liệu đính kèm), **Định biên**, **Phụ lục**. Mỗi dòng dịch vụ có nhãn trạng thái chia ca, đây là chỗ nhìn nhanh “hợp đồng đã được xếp người chưa”:

| Nhãn                                | Nghĩa                           | Việc cần làm             |
|-------------------------------------|---------------------------------|--------------------------|
| **Đã chia ca đủ**                   | Định biên đủ so với hợp đồng    | Không                    |
| **Chia ca chưa đủ so với hợp đồng** | Có chia ca nhưng thiếu số người | Vào Định biên bổ sung ca |
| **Chưa chia ca**                    | Có vị trí gác nhưng chưa gắn ca | Vào Định biên chia ca    |
| **Chưa có vị trí gác**              | Mục tiêu chưa khai vị trí gác   | Khai vị trí gác (bước 4) |

### 3.4 Phụ lục, gia hạn, đổi giá, bớt mục tiêu

Đừng sửa đè dòng gốc. Bấm **Thêm phụ lục**, chọn loại: **Gia hạn**, **Đổi số lượng**, **Đổi đơn giá**, **Thêm mục tiêu**, **Bớt mục tiêu**. Điền **Số phụ lục**, **Hiệu lực từ**, và tùy loại: **Hết hạn mới** (gia hạn), **Dòng cũ đóng lại** + **Dòng mới** (đổi số lượng/giá). Bấm **Ghi phụ lục**. Dòng cũ được đóng đến ngày liền trước, dòng mới mở từ “Hiệu lực từ”, nên nghiệm thu các tháng cũ vẫn dùng đúng giá cũ.

**Ví dụ.** Từ 01/03/2027 khách tăng giá cổng chính lên 16.000.000. Hà tạo phụ lục “Đổi đơn giá”, hiệu lực từ 01/03/2027, đóng dòng cũ, thêm dòng mới 16.000.000. Biên bản nghiệm thu tháng 02/2027 vẫn tính 15.000.000.

### 3.5 Xóa, sửa, thanh lý

- **Sửa hợp đồng**: sửa phần đầu (số, thời hạn, ghi chú…).
- **Xóa riêng một dòng**: hộp xác nhận “Xóa riêng dòng này?” → **Xóa dòng**. Chỉ dòng đó bị xóa, không ảnh hưởng dòng khác.
- **Gỡ mục tiêu khỏi hợp đồng**: **Gỡ mục tiêu** (xóa các dòng của mục tiêu đó trong hợp đồng, không xóa mục tiêu).
- **Xóa hợp đồng đã hết hạn**: nút **Xóa hợp đồng** → “Xóa hợp đồng đã hết hạn?” → **Xóa tất cả** (xóa luôn các dòng và khoản phải thu của hợp đồng; **nếu đã có phiếu thu thì không xóa được**).
- **Thanh lý hợp đồng**: xác nhận “Thanh lý hợp đồng?” để chuyển trạng thái chấm dứt.

### 3.6 Nhập hợp đồng từ Excel

Menu **Nhập hợp đồng từ Excel** dành cho lúc triển khai, khi phải đưa hàng trăm hợp đồng cũ vào. Luôn **kiểm tra** trước, đọc bảng lỗi theo dòng, sửa file rồi mới ghi.

**Lỗi thường gặp.** **Lọc “Đã hết hạn”** bao gồm cả hợp đồng ghi trạng thái hết hạn lẫn hợp đồng quá ngày kết thúc.  
**Quên phụ lục khi khách đổi giá** → nghiệm thu thu sai tiền. Mọi thay đổi sau ký phải qua phụ lục.  
**Dòng dịch vụ chọn sai mục tiêu** → định biên sinh sai nơi. Kiểm tra nhãn “Chưa chia ca” ngay sau khi tạo.

## *Bước 04 · Mục tiêu, vị trí gác, định biên, mẫu ca* — Khai “đề bài” cho từng ca

**Ai làm***TP Hành chính (mẫu ca)HC chi nhánh (mục tiêu, định biên)*

**Menu**04. Ca trực và Điều động › Danh mục mẫu ca · Định biên nhân sự thực tế

### 4.1 Mẫu ca

`04. Ca trực và Điều động › Danh mục mẫu ca`

Bấm **Thêm mẫu ca**. Mỗi mẫu ca có: mã, tên, **giờ vào/ra**, **khung chấm vào** và **khung chấm ra**, **số công quy đổi** (ví dụ ca 8 giờ = 1 công, ca 12 giờ = 1,5 công, ca 24 giờ = 3 công, cấu hình được), **loại hình ca**, và **thời gian tự khóa sau ca**. Trang này nhắc rõ: *khung giờ chấm cài theo ca (ví dụ 6h–8h, 17h–22h), không phải khung khóa; ca qua đêm tính theo ngày bắt đầu ca.*

**Ví dụ.** Ca ngày 07:00–19:00, khung vào 06:00–08:00, khung ra 18:00–22:00. Ca đêm 19:00–07:00 (qua đêm, thuộc ngày bắt đầu). Ca 24/24 bắt đầu 07:00.

**Lưu ý.** Chỉ Trưởng phòng Hành chính (và Quản trị) sửa được mẫu ca, và mẫu ca dùng chung toàn công ty. Đổi mẫu ca đang chạy sẽ ảnh hưởng mọi mục tiêu dùng nó; hãy tạo mẫu mới thay vì sửa khi chỉ cần cho một khách.

### 4.2 Vị trí gác và tọa độ của mục tiêu

Mở mục tiêu (từ cây khách hàng hoặc trang Định biên) → **Quản lý vị trí gác** → **Thêm vị trí**: nhập **Tên vị trí** và **Thứ tự**. Ví dụ “Cổng chính”, “Quầy giao dịch”. Mục tiêu chốt lẻ có cờ riêng; nên đặt **tọa độ** và **bán kính** ở form mục tiêu.

Từ hộp thoại **Mã QR mục tiêu** bạn in tờ QR dán tại mục tiêu (mỗi tờ có tên và mã mục tiêu).

### 4.3 Định biên

`04. Ca trực và Điều động › Định biên nhân sự thực tế`

Trang nêu rõ: *Số người cần ở mỗi vị trí gác theo ca và thứ trong tuần. Bảng trực ca và cảnh báo thủng vị trí dựa vào đây. Vị trí và số người tự lấy từ hợp đồng đang hiệu lực của mục tiêu, trong thời gian hiệu lực. Ca bạn tự tạo sau, rồi chia ca cho từng vị trí ở đây; lịch trực dựa vào định biên đã chia ca.*

1.  Chọn mục tiêu ở ô tìm bên trái.
2.  Kiểm tra mỗi vị trí đã có dòng định biên chưa. Chưa có thì **Thêm định biên**: chọn **ca**, **Số người**, các **thứ áp dụng** (T2…CN) và **Hiệu lực**.
3.  Quay lại tab Định biên của hợp đồng: nhãn phải chuyển thành **Đã chia ca đủ**.

**Ví dụ.** PGD Biên Hòa: “Cổng chính” → ca ngày (1 người) + ca đêm (1 người), cả 7 ngày; “Quầy giao dịch” → ca ngày 1 người, thứ 2–thứ 6. Tổng nhu cầu: 3 người mỗi ngày làm việc, 2 người cuối tuần. Thấy ba bảo vệ An, Bình, Cường là hơi mỏng; đó là lý do cần cả điều động và người dự phòng.

**⚠ Cần xác nhận khi chạy thật.** Tài liệu thiết kế mô tả định biên “tự lấy từ hợp đồng”; còn bước chia ca vẫn là thao tác tay ở trang Định biên. Hãy kiểm tra trên một hợp đồng thật xem định biên sinh sẵn đến mức nào trước khi hướng dẫn nhân viên.

## *Bước 05 · Nhân sự* — Tiếp nhận hồ sơ, cấp thẻ QR, đăng ký khuôn mặt

**Ai làm***HC chi nhánhTP Hành chính*

**Menu**02. Tổ chức & nhân sự

Mọi nhân viên mới **phải đi qua “Tiếp nhận nhân sự mới”**: đây là nơi duy nhất tạo nhân sự (nút ở trang Hồ sơ nhân sự cũng dẫn về đây). Hồ sơ được tạo ở trạng thái chờ duyệt.

`02. Tổ chức & nhân sự › Tiếp nhận nhân sự mới`

1.  Bấm **Tiếp nhận hồ sơ mới**, nhập thông tin: họ tên, ngày sinh, **số CCCD** (12 số, kiểm tra trùng, được mã hóa khi lưu), số điện thoại, đơn vị… Có thể nhập hàng loạt qua Excel.
2.  Hồ sơ nằm trong danh sách **chờ duyệt**. Người có quyền chọn một trong ba:
    - **Duyệt vào làm** → nhân viên đang làm, xếp lịch được.
    - **Duyệt dự phòng** → vào danh sách **Nhân sự dự phòng**, chờ khi cần bù người.
    - **Từ chối** → bắt buộc ghi *Lý do từ chối*.
3.  Bổ sung **Hợp đồng lao động** (menu cùng nhóm): số hợp đồng, loại, ngày bắt đầu/kết thúc, ghi chú lương và phụ cấp. Ghi **Thể chất và sức khỏe** (chiều cao, cân nặng, ngày khám sức khỏe gần nhất) nếu khách yêu cầu.
4.  Mở hồ sơ để tải **ảnh chân dung**.
5.  **Cấp thẻ QR**: ở trang **Hồ sơ nhân sự**, nút “Xem, in, đổi mã QR” hiện thẻ có mã QR chứa **mã ngẫu nhiên** (không chứa CCCD). In ra làm thẻ cho bảo vệ. Mất hay lộ thẻ thì **đổi mã**: thẻ cũ vô hiệu ngay. Mỗi lần xem mã đều được ghi nhật ký.

**Ví dụ.** Hà tiếp nhận Cường (CCCD giả 079200012345), bấm *Duyệt vào làm*, đưa vào đơn vị CN2, biên chế tại PGD Biên Hòa, in thẻ QR đưa Cường.

### Đăng ký khuôn mặt

Nhận diện khuôn mặt nghĩa là **chụp ảnh khuôn mặt bằng camera trình duyệt, máy chủ so khớp** (không phải Face ID của điện thoại). Màn đăng ký trên điện thoại có hai chế độ: *Đăng ký khuôn mặt (chụp ảnh 3x4)* hoặc *Quét khuôn mặt (quay mặt các góc)*; có nút **Thêm ảnh khuôn mặt**, **Tắt nhận diện** / **Bật nhận diện**. Khi có ảnh mẫu, lần chấm sau chọn **Chấm mặt**. Mức khớp được chia: khớp, *gần giống cần cán bộ xác nhận*, không khớp. Người không có ảnh mẫu vẫn chấm bằng thẻ QR kèm ảnh.

**⚠ Cần xác nhận.** Dịch vụ so khớp khuôn mặt chạy riêng (thư mục `services/face`); bản demo có thể chưa bật. Cũng chưa rõ đường dẫn mở màn đăng ký khuôn mặt từ giao diện (có vẻ từ thẻ người ở tab *Nhân viên* trên điện thoại). Hãy thử trên bản thật trước khi triển khai.

### Khi nhân viên nghỉ

**Nhân sự nghỉ việc** → **Cho nghỉ việc**, nhập ngày nghỉ và ghi chú: nhân viên bị khóa chấm công và thẻ QR bị thu hồi. Nếu quay lại làm, hồ sơ tạo giai đoạn làm việc mới cùng một con người nên thâm niên được nối lại.

**Lỗi thường gặp.** **CCCD trùng**: hệ thống nhận ra một người đã tồn tại; hãy dùng lại hồ sơ cũ. **Quét QR báo “không có lịch ca”**: chưa xếp lịch trực cho người đó hôm nay (bước 6), không phải lỗi thẻ.

### Cán bộ, nhân viên tự chấm công

Mở trang chấm công trên điện thoại, bấm **Chấm vào / Chấm ra** ở thẻ *Chấm công của tôi* hoặc bấm nút tròn giữa thanh dưới (đang có ca cần chấm hộ thì chọn *cho tôi* hay *cho người khác*). Lần đầu bấm **Đăng ký khuôn mặt** và quay mặt theo hướng dẫn (5 góc), Hành chính duyệt một lần ở tab *Duyệt ảnh mặt*. Khi duyệt, các lượt chấm trước đó (62 ngày gần nhất, có lưu ảnh) được so lại; khớp thì gỡ nhãn *Chưa đối chiếu mặt*. Người đã duyệt từ trước: bấm **Đối chiếu lại lượt chấm cũ**. Tab *Cấu hình* có mục **Người nhận thông báo**: những tài khoản này được báo khi có lượt chấm ngoài vị trí hoặc khuôn mặt không khớp. Nút **Khuôn mặt của tôi** trên trang chấm công cho xem ảnh, quét lại (dùng sau khi được duyệt, thay bộ cũ) và hủy ảnh đang chờ. Chấm bằng khuôn mặt thì chỉ cần đưa mặt vào khung, nhận ra là chấm (chấm ra trước giờ sẽ hỏi lại). Trình duyệt chưa cho đọc vị trí thì bấm **Cho phép truy cập vị trí** dưới cảnh báo. Giờ làm, cự ly và hình thức chấm cài ở *Quản lý chấm công › Chấm công nhân viên › Cấu hình*. Ở bảng *Nơi làm việc theo đơn vị*, bỏ chọn **Cho phép** thì người của đơn vị đó (và đơn vị con không khai riêng) không chấm được khi ở ngoài cự ly hoặc không bật vị trí. Trong *Nhật ký*, bấm giờ chấm hoặc ghi chú *Ngoài vị trí* để xem tọa độ, khoảng cách, tên địa điểm và mở Google Maps.

## *Bước 06 · Lịch trực, ca trực, điều động* — Xếp đúng người vào đúng ô

**Ai làm***HC chi nhánhTP HCCán bộ NV (điều động)*

**Menu**04. Ca trực và Điều động

### 6.1 Lịch trực

`04. Ca trực và Điều động › Lịch trực`

Trang nói thẳng: *xếp người vào từng ô định biên: vị trí gác × ca × ngày; ca và số người cần lấy từ trang Định biên, không chọn ca*. Nghĩa là bạn không “tạo ca” ở đây, bạn **điền người vào các ô đã được định biên sẵn**.

1.  Chọn kiểu xem: **Theo vị trí**, **Theo mục tiêu** hoặc **Theo ngày**; chọn **Tuần** hoặc **Tháng**; dùng mũi tên *Kỳ trước*/*Kỳ sau*.
2.  Chọn mục tiêu (ô *Chọn mục tiêu cần xếp lịch*, gõ tên hoặc mã).
3.  Điền nhân viên vào từng ô (ô nào còn thiếu hiện cảnh báo). Chỉ xếp được cho ngày hôm nay trở đi; ngày đã qua bị từ chối.
4.  Hủy một ô chỉ được khi chưa có lượt chấm; ô đã có lượt chấm thì không hủy.

Hệ thống tô cảnh báo ngay trên lịch, đây là “người bạn” kiểm tra lỗi:

| Cảnh báo                          | Nghĩa                                                                                       |
|-----------------------------------|---------------------------------------------------------------------------------------------|
| **Thiếu so với định biên**        | Chưa đủ người cho ô này. Chấm công sẽ báo thủng vị trí.                                     |
| **Xếp thừa**                      | Xếp nhiều hơn định biên, thường là lãng phí hoặc xếp nhầm ô.                                |
| **Vi phạm tiêu chuẩn**            | Người được xếp không đạt tiêu chuẩn mà khách đặt cho mục tiêu (ví dụ chiều cao, chứng chỉ). |
| **Dùng chung nhiều ca**           | Cùng một người nằm trong nhiều ca. Kiểm tra xem có chồng giờ không.                         |
| **Người ngoài biên chế mục tiêu** | Người không thuộc biên chế mục tiêu này (được điều động hoặc xếp nhầm).                     |

**Ví dụ.** Hà mở PGD Biên Hòa, tuần 14–20/12. Cổng chính ca ngày: An thứ 2–4, Bình thứ 5–CN. Cổng chính ca đêm: Cường cả tuần. Quầy giao dịch thứ 2–6: Bình. Lịch hiện đỏ “Thiếu” ở quầy thứ 5, vì Bình đã đứng cổng chính (ca ngày) cùng giờ: ghi nhận lỗi xếp chồng, đổi An sang quầy thứ 5–6.

### 6.2 Bảng trực ca thời gian thực

`04. Ca trực và Điều động › Bảng trực ca thời gian thực`

Nhìn từ trên cao: theo mục tiêu, ca nào đang chạy, định biên theo vị trí, **ai đã chấm vào, ai thiếu**. Tự làm mới khoảng 30 giây, cạnh đó có panel cảnh báo. Đây là màn hình nên treo ở phòng Hành chính suốt giờ ca.

### 6.3 Điều động nhân sự

`04. Ca trực và Điều động › Điều động nhân sự`

Hai thẻ: **Lệnh điều động** (kèm lịch sử, có bộ lọc chiều đến/đi/cần xác nhận) và **Điều động tăng cường**. Quy tắc quan trọng, chép từ chính trang:

- Người **trong phạm vi của bạn**: lệnh **có hiệu lực ngay**.
- Người **của đơn vị khác**: lệnh thành **nháp chờ bên quản lý họ xác nhận**; người tạo lệnh không tự xác nhận được.
- **Mỗi lệnh chỉ có hiệu lực cho một ca của một ngày** (từ lúc mở khung chấm vào đến lúc khóa công của ca); hết khung đó lệnh tự hết hiệu lực. Điều nhiều ngày thì tạo lệnh cho từng ngày.
- Hủy hoặc từ chối được khi chưa có lượt chấm; lệnh đã có lượt chấm thì không hủy.

Bấm **Lệnh điều động** để tạo lệnh: chọn nhân viên (gõ tên hoặc mã thẻ QR), mục tiêu đến, ngày, ca, lý do (ví dụ *Bù thiếu người*), và có thể ghi người được thay. Có chế độ **tìm người theo khu vực**: chọn mục tiêu, ngày, ca, lý do → miền → chi nhánh → chỉ huy → danh sách nhân viên kèm tình trạng *rảnh / có ca / đã bị điều*; chọn nhiều người rồi điều động một lần.

**Ví dụ.** Sáng thứ 5, Bình ốm. Cổng chính thủng. Dũng (cán bộ nghiệp vụ) mở tab điều động trên điện thoại, chọn *Điều người đến mục tiêu*, gõ tên Dương (bảo vệ của CN1, đang rảnh). Vì Dương thuộc đơn vị khác nên lệnh hiện **Chờ xác nhận**; hành chính CN1 bấm xác nhận, lệnh thành **Đang hiệu lực**. Từ đây Dũng chấm công cho Dương tại PGD Biên Hòa được.

### 6.4 Các màn khác của nhóm này

- **Bàn giao ca trực**: lập biên bản bàn giao giữa ca giao và ca nhận (hai ca phải khác nhau) → **Lưu biên bản**.
- **Quản lý ca thay thế**: theo dõi người trực thay. (Phụ cấp và hạn của ca thay thế còn chờ khách chốt.)
- **Nhân sự dự phòng**: kho người đã duyệt “dự phòng”, rút ra khi cần bù.
- **Tình hình quân số** và **Định biên nhân sự thực tế**: định biên so với đã xếp ca và đã chấm vào, thiếu thì điều người bù, thừa thì cân đối.

**Lỗi thường gặp.** **Điều động xong mà chưa chấm được**: lệnh còn “chờ xác nhận” hoặc không đúng ca/ngày. Nhớ: một lệnh = một ca = một ngày.  
**Lịch trực trống trơn**: định biên chưa chia ca (bước 4).

## *Bước 07 · Chấm công hiện trường* — Trên điện thoại, tại mục tiêu

**Ai làm***Cán bộ NVChỉ huy*

**Ở đâu**Trang chủ `/` của hệ thống, mở bằng trình duyệt điện thoại

Không phải tải app. Mở địa chỉ hệ thống trên điện thoại, đăng nhập là vào **giao diện điểm danh** (trang chủ), thiết kế riêng cho màn hình nhỏ. Cho phép trình duyệt dùng **camera** và **vị trí (GPS)**.

### 7.1 Bốn tab ở thanh dưới

#### Trực ca

Trang chính. Mục tiêu, **ca đang trong khung chấm**, quân số theo từng vị trí gác, ai đã “Chấm vào”, ai “Chưa vào”, đếm ngược ca. Kéo xuống để làm mới. Chỉ báo vị trí: *Đang trong phạm vi*, *Đang ở ngoài phạm vi*, *Mục tiêu chưa có tọa độ*, *Chưa định vị được, hãy bật GPS*.

#### Thao tác

Điều động, lập đơn giải trình, bàn giao ca, xem cảnh báo đang mở. ⚠ Chính xác bố cục tab này cần xác nhận khi chạy thật.

#### Nhân viên

Tìm người trong phạm vi của bạn (tìm không dấu, theo tên, mã, 4 số cuối CCCD, hoặc theo cấp chỉ huy/khu vực), mở thẻ người để chấm hoặc điều động.

#### Tôi

Hồ sơ cá nhân, đơn giải trình của tôi (hủy được đơn đang chờ), đổi mật khẩu, đăng xuất.

### 7.2 Chấm vào và chấm ra

    ┌ PGD Biên Hòa · Ca ngày 07:00–19:00 ───────┐
     Cổng chính      An        ● Chấm vào 06:52
     Quầy giao dịch  Bình      ○ Chưa vào   (⋮ thao tác)
     Vị trí: Đang trong phạm vi · Đang chấm vào
    └────────────────────────────────────────────┘

Bấm vào tên người (hoặc nút quét) để mở bảng chấm. Chọn **Chấm vào** hoặc **Chấm ra**, rồi chọn một trong bốn cách:

| Cách                              | Dùng khi                                     | Bằng chứng lưu                               | Ràng buộc                                                                                                                 |
|-----------------------------------|----------------------------------------------|----------------------------------------------|---------------------------------------------------------------------------------------------------------------------------|
| **Chấm mặt**                      | Mặc định, khi đã đăng ký khuôn mặt           | Ảnh, điểm khớp, GPS                          | Hệ thống đề xuất “Có vẻ là: …”; nếu chưa chắc bạn **chọn đúng người** trong danh sách.                                    |
| **Quét thẻ + ảnh**                | Chưa đăng ký mặt, hoặc nhận diện lỗi         | Mã thẻ + **ảnh chụp bắt buộc**, GPS          | Không chụp ảnh thì không gửi được.                                                                                        |
| **Chọn tay**                      | Ngoại lệ                                     | Lý do, GPS; gắn cờ                           | Lý do tối thiểu 5 ký tự; có **hạn mức mỗi tháng** cho mỗi cán bộ (mặc định theo cấu hình, tài liệu kiểm thử ghi 20 lượt). |
| **Chấm hộ từ xa** (chỉ Cán bộ NV) | Mục tiêu chốt lẻ, bảo vệ không có smartphone | Ghi chú cuộc gọi nhận ca (tối thiểu 5 ký tự) | Chỉ ở mục tiêu đánh dấu chốt lẻ; ở mục tiêu thường bị từ chối. Luôn gắn cờ để hậu kiểm.                                   |

Sau khi bấm **Xác nhận chấm vào** / **Xác nhận chấm ra**, máy chủ kiểm tra: trong khung chấm của ca, nhân viên đang hoạt động, có lịch ca hôm nay, thuộc phạm vi của bạn, không chồng ca ở nơi khác, và (trừ chấm từ xa) GPS trong bán kính.

**Ví dụ.** 06:52 sáng, Dũng đứng ở PGD Biên Hòa. Mở tab Trực ca, thấy “Đang trong phạm vi”. Bảo vệ An đưa mặt vào camera, hệ thống đề xuất “Có vẻ là: An”, Dũng xác nhận → *Chấm vào* 06:52 (giờ máy chủ). 19:05 An ra ca: Dũng chọn *Chấm ra* trong khung 18:00–22:00.

### 7.3 Khi có sự cố

- **Hoàn tác**: chấm nhầm người thì hủy lượt chấm, kèm lý do, **chỉ trước khi ca khóa**. Công ngày tính lại.
- **Mất mạng**: lượt chấm lưu trên máy (“đã lưu trên máy và sẽ tự gửi khi có mạng”), nằm ở hàng đợi; có mạng lại thì tự gửi, hoặc bấm **Đồng bộ ngay**. Lượt bị máy chủ từ chối (ví dụ ca đã khóa) sẽ bị gỡ khỏi hàng đợi và có thông báo. Khi đó dùng đơn giải trình.
- **Ngoài khung chấm**: nút chấm bị khóa, hệ thống báo “Ngoài khung chấm”. Không có cách chấm bù.
- **QR của người không có ca hôm nay**: báo “không có lịch ca”; quét lại cùng người vừa vào: báo “đã chấm vào”.

### 7.4 Cảnh báo thủng vị trí

Một phút sau khi hết khung chấm vào, hệ thống đếm người đã chấm so với định biên của từng vị trí. Thiếu là tạo cảnh báo, hiện ở tab cảnh báo trên điện thoại (có số đỏ), ở web, và ở Bảng trực ca. Cảnh báo **leo thang tự động** nếu không ai nhận:

**Phút 0**Cán bộ phụ trách nhận thông báo (cấp 1)

**Sau 15 phút**Chưa ai nhận → lên Hành chính chi nhánh (cấp 2)

**Sau 30 phút**Vẫn chưa → lên Trưởng phòng Hành chính / Ban lãnh đạo (cấp 3)

**Xử lý**Nhận xử lý → điều người thay → đóng, hoặc đóng/bỏ qua kèm lý do

- **Nhận xử lý**: dừng leo thang; người thứ hai bấm sẽ được báo “đã có người nhận”.
- **Điều người thay**: tạo lệnh điều động tới mục tiêu, cảnh báo đóng kèm liên kết lệnh.
- **Xác nhận đóng** / bỏ qua: bắt buộc ghi lý do; cảnh báo đã đóng không tự mở lại. Nếu đủ người trở lại (ví dụ đơn giải trình được duyệt), cảnh báo **tự đóng**.
- Ca khóa mà thiếu chấm ra cũng sinh cảnh báo “thiếu chấm ra”.

Trên web:

`01. Tổng quan điều hành › Cảnh báo và công việc cần xử lý`

tự làm mới mỗi 30 giây.

### 7.5 Web: Nhật ký chấm công và Duyệt chấm mặt

- **Nhật ký chấm công** (menu 05): xem mọi lượt chấm, hủy lượt chấm nhầm (kèm lý do, trước khi khóa).
- **Duyệt chấm mặt** (menu 05): những lượt nhận diện “gần giống” chờ người có quyền xem ảnh và xác nhận.

**Lỗi thường gặp.** **“Ngoài vùng”**: GPS lệch hoặc chưa bật. Ra chỗ thoáng, bật GPS rồi thử lại; nếu mục tiêu đặt bán kính quá nhỏ hãy nhờ hành chính nới.  
**“Ca đã khóa”**: quá giờ khóa (mặc định 120 phút sau giờ kết thúc). Lập đơn giải trình.  
**Lạm dụng “Chọn tay”**: bị giới hạn và gắn cờ; hậu kiểm sẽ thấy.

**⚠ Cần xác nhận.** Tài liệu thiết kế gốc nói tới app Expo riêng, nhưng từ 11/12/2026 dự án **bỏ app Expo** và dùng web mobile ở trang chủ. Hướng dẫn này theo hướng web. Nhận diện mặt cần dịch vụ nhận diện chạy kèm; kiểm tra trước khi hứa với khách.

## *Bước 08 · Bảng công, giải trình, kỳ công* — Từ lượt chấm đến công đã chốt

**Ai làm***HC chi nhánhTP HCLãnh đạo (duyệt)*

**Menu**05. Quản lý chấm công

### 8.1 Khóa công tự động

Sau giờ kết thúc ca một khoảng (mặc định **120 phút**, đặt theo từng mẫu ca), hệ thống tự khóa công ngày: người không chấm = **Vắng**, thiếu ra = **Thiếu chấm ra**. Không ai phải “bấm chốt công mỗi ngày”; trang Kỳ công nhắc lại: *ngày nào chốt công ngày đó (khóa tự động)*.

### 8.2 Bảng công

`05. Quản lý chấm công › Bảng công chi tiết · Tổng hợp công nhân viên`

Xem theo tháng, theo ngày hoặc khoảng tùy ý (tối đa 63 ngày); lọc đơn vị, tìm tên. Mỗi ô ngày hiện ca, trạng thái và công:

**Đủ công** **Đi muộn** **Thiếu chấm vào** **Thiếu chấm ra** **Vắng** **Nghỉ phép** **Ngày lễ** **Chưa có công**

Cuối hàng có tổng công, phút làm, **phút làm đêm** (22:00–06:00), số lần muộn/vắng/thiếu chấm. **Bấm vào một ô** để mở **nhật ký vết**: ai chấm, bằng cách nào, lượt đã hủy, có ảnh không, đơn giải trình và từng bước duyệt. Đây là công cụ trả lời khi nhân viên thắc mắc “công tôi sao ít”.

**Ví dụ.** Ca đêm của Cường bắt đầu 19:00 thứ 6 và kết thúc 07:00 thứ 7. Công tính vào **thứ 6** (ngày bắt đầu ca), kèm 8 giờ làm đêm. Bảng công thứ 7 không tính lại ca này.

### 8.3 Đơn giải trình, nghỉ phép, đổi ca

`05. Quản lý chấm công › Giải trình chấm công (cũng là Đăng ký nghỉ phép, Đăng ký đổi ca, Điều chỉnh công)`

Bốn mục menu cùng mở một trang với bộ lọc khác nhau. Trang nhắc: *công đã khóa chỉ sửa qua đơn được duyệt đủ cấp; đơn nghỉ phép/đổi ca duyệt xong thì lịch ca tự cập nhật*.

1.  Bấm **Lập đơn** (hoặc “Lập đơn giải trình” trên điện thoại). Chọn nhân sự, ngày, ca, **loại**: *Quên chấm vào*, *Quên chấm ra*, *Chấm nhầm người*, *Điều động*, *Nghỉ phép*, đổi ca, khác. Nhập giờ đề xuất và lý do.
2.  Hệ thống từ chối: giờ đề xuất lệch xa ca, giờ vào sau giờ ra, đơn trùng cùng loại đang chờ, hoặc **ngày công quá 3 ngày** (`REQUEST_MAX_AGE_DAYS`). Ngày đã nằm trong kỳ công chốt chính thức cũng bị từ chối.
3.  **Luồng duyệt mặc định**: Hành chính chi nhánh duyệt cấp 1; đơn lập muộn hơn 3 ngày sau ngày công cần thêm Trưởng phòng Hành chính. Người lập **không tự duyệt**. Từ chối bắt buộc ghi lý do.
4.  Duyệt xong bước cuối: hệ thống sinh **sự kiện điều chỉnh**, công ngày tính lại (ngày vẫn khóa), người lập nhận thông báo. Chi tiết đơn lưu nhật ký từng bước.

**Ví dụ.** An quên chấm ra hôm thứ 2. Thứ 3 anh nhờ Dũng lập đơn “Quên chấm ra”, giờ đề xuất 19:00, lý do “điện thoại hết pin”. Hà duyệt cấp 1 → công thứ 2 của An được tính lại, không còn “Thiếu chấm ra”. Nếu để đến thứ 6 mới lập thì phải qua cả Trưởng phòng.

### 8.4 Kỳ công

`05. Quản lý chấm công › Quản lý kỳ công`

1.  **Tạo kỳ công** (ví dụ 01/12 – 31/12).
2.  **Kiểm tra**: liệt kê ca chưa khóa và đơn đang chờ.
3.  **Chốt nháp**: chỉ làm được khi mọi ca đã khóa. Có thể **mở lại** để sửa.
4.  **Chốt chính thức**: chỉ khi không còn đơn chờ. **Không mở lại được**; đơn mới cho ngày trong kỳ bị từ chối.

Chỉ Trưởng phòng Hành chính (và Quản trị) chốt được; Hành chính chi nhánh thì không.

**Lỗi thường gặp.** **Không chốt nháp được**: còn ca chưa khóa (thường do ca vừa kết thúc, chưa đến giờ khóa); đợi hoặc xem danh sách ở bước Kiểm tra.  
**Không chốt chính thức được**: còn đơn giải trình chờ duyệt; duyệt hoặc từ chối hết rồi chốt.

## *Bước 09 · Tiền* — Nghiệm thu, phải thu, lương, chi phí

**Ai làm***Kế toánTP HCHC chi nhánh (nghiệm thu)Lãnh đạo (xem)*

**Menu**06. Nghiệm thu & đối soát · 07. Tiền lương & chi phí

Công đã khóa chảy về **hai nhánh tiền**: tiền Sao Vàng **thu** của khách (nghiệm thu → phải thu) và tiền **trả** bảo vệ (bảng lương). Đặt cạnh nhau ta có **chi phí, doanh thu, lợi nhuận quản trị theo mục tiêu và hợp đồng**.

### 9.1 Nghiệm thu: thu của khách

`06. Nghiệm thu & đối soát`

Giá trị nghiệm thu **theo giờ**: `đơn giá tháng × giờ thực tế ÷ giờ phải cung cấp`, có thể trừ phạt nếu hợp đồng quy định. Giờ thực tế là giờ **vị trí có người** (không cộng chồng ca) lấy từ công đã khóa. Các mục menu cùng đi qua một trang theo tab: *Công theo hợp đồng*, *Công thực tế cung cấp*, *Đối soát công dịch vụ* rồi *Xác nhận*, *Phê duyệt*, *Khóa kỳ*, *Xuất biên bản*.

Biên bản đi qua các trạng thái: **Chưa lập** → **Nháp** → **Đã duyệt** → **Đã xác nhận** → **Đã chuyển kế toán**. Biên bản in ra, **khách ký giấy**; bạn bấm **Tải bản đã ký** để lưu bản scan (sau đó có **Xem bản đã ký**), rồi chuyển kế toán xuất hóa đơn. Có **Mở lại** khi cần sửa.

**Ví dụ · tháng 12/2026.** Dòng “24/24”: phải 744 giờ, thực tế 744 giờ → 15.000.000 × 744/744 = **15.000.000**.  
Dòng “12 giờ ngày làm việc”: phải 276 giờ, thực tế 256 giờ (thiếu một ngày công do thủng vị trí) → 9.000.000 × 256/276 ≈ **8.347.826**.  
Cộng ≈ **23.347.826 đ** chưa VAT (làm tròn minh họa). Hà lập biên bản, in, khách ký, Hà tải bản scan lên và chuyển kế toán.

### 9.2 Phải thu

`07. Tiền lương & chi phí › Phải thu theo tháng`

1.  **Sinh từ nghiệm thu**: tạo khoản phải thu từ các biên bản đã duyệt/xác nhận; hoặc **Thêm khoản phải thu** thủ công (hợp đồng, kỳ thanh toán, số tiền).
2.  Khi khách trả tiền, mở khoản đó ghi **phiếu thu** (số tiền, ngày). Có thể thu một phần.
3.  Dùng bộ lọc *Quá hạn / Chưa thu / Thu một phần / Đã thu đủ* và tab **Tuổi nợ** để biết nợ lâu nhất. Ba số tổng ở đầu trang: Phải thu, Đã thu, Còn lại.

### 9.3 Lương: từ danh mục đến tiền chuyển

**Phạm vi.** Bảng lương trong hệ thống là **bảng lương ước tính** từ công đã khóa, để kế toán đối chiếu; **chưa có thuế TNCN** và **thưởng thi đua chưa vào bảng lương**. Không phạt thiếu giờ: công khóa thế nào ra lương thế ấy (khách chốt 12/12/2026).

1.  **Danh mục mức lương** (menu 07): **Thêm mức lương** với hình thức (tháng hoặc giờ), mức tiền, **giờ chuẩn/tháng** (mặc định 208), **ca đêm cộng %** (30), **làm thêm %** (150). Rồi tab **Mức lương nhân viên**: gán mức cho từng người, có “Áp dụng từ ngày”, tùy chọn **mức riêng** và cờ **Đóng bảo hiểm**. Đổi mức thì đóng dòng cũ, không sửa đè.
2.  **Lương và phụ cấp**: tab *Phụ cấp nhân viên* → **Thêm phụ cấp** (chức vụ, xăng xe, độc hại…; số tiền mỗi tháng; từ ngày–đến ngày).
3.  **Công tính lương**: bảng giờ công theo tháng từ công đã khóa; mục *Ngày công chưa khóa* cho biết còn gì chưa sẵn sàng. Cột *Công tự chấm* là số ngày cán bộ, nhân viên tự chấm trên điện thoại (trễ vẫn đủ công); kế toán tự tính tiền phần này.
4.  **Bảng lương** (tab *Bảng lương*): tính cho **một chi nhánh, một tháng**; có thể tính lại khi còn nháp (giữ nguyên khoản trừ đã nhập). Nhập **khoản trừ** (tạm ứng, hoàn ứng…) theo từng người. Bấm duyệt (“Duyệt bảng lương?”). **Không duyệt được nếu còn ngày công chưa khóa** trong tháng. Bảng đã duyệt phải **mở lại** mới tính lại.
5.  **Bảng lương kế toán** (3 tab: *Bảng lương*, *Kế hoạch chi*, *Đơn vị chi & kênh chi*): bảng theo mẫu kế toán (CCCD, tài khoản, mục tiêu, giờ, lương chính, phụ cấp, **Khác**, các khoản trừ chi tiết, còn lại, kênh chi). **Tiền chuyển** = còn lại làm tròn đến nghìn. Gán **đơn vị chi** (công ty trong nhóm: CT, CTVN, Kim Hoàn, SVFB…) và **kênh chi** (CK1–CK5, TM). Lọc *Thiếu tài khoản*, *Có cảnh báo*, *Chưa gán đơn vị/kênh*.
6.  **Hồ sơ chi trả**: ngân hàng, số tài khoản (mã hóa, màn hình chỉ thấy 4 số cuối). Nhập hàng loạt từ chính bảng lương Excel của kế toán bằng *Nhập hồ sơ chi trả từ bảng lương Excel*: xem trước rồi mới ghi.
7.  **Xuất dữ liệu tính lương** (menu 07) / **xuất Excel** bảng lương kế toán: có CCCD và số tài khoản đầy đủ nên chỉ người có quyền xuất; mọi lần xuất đều ghi nhật ký.

#### Công thức rút gọn (có kiểm thử trong mã nguồn)

- Đơn giá giờ = lương tháng ÷ giờ chuẩn.
- Giờ vượt giờ chuẩn trả theo “làm thêm %”; giờ làm đêm cộng “ca đêm %”; ngày lễ cộng theo hệ số lễ.
- Bảo hiểm tính trên lương tháng nếu có cờ đóng: người lao động 10,5%, doanh nghiệp 21,5%.
- Thực nhận = tổng thu nhập − BH người lao động − khoản trừ.

**Ví dụ · lương tháng 12 của An (giả định).** Mức lương tháng 7.500.000, giờ chuẩn 208, An làm đủ 208 giờ → lương cơ bản 7.500.000. Phụ cấp xăng xe 300.000 → tổng thu nhập 7.800.000. BH người lao động 10,5% × 7.500.000 = 787.500. Tạm ứng 500.000. **Còn lại = 6.512.500**; **tiền chuyển ≈ 6.513.000** (làm tròn nghìn). Lan (kế toán) gán An vào đơn vị chi CT, kênh CK1. Nếu An thiếu 8 giờ, lương cơ bản giảm theo tỷ lệ giờ, không có khoản phạt riêng.

### 9.4 Chi phí, doanh thu, hiệu quả

- **Chi phí nhân công**: lương, phụ cấp, BH doanh nghiệp (từ bảng lương, cả bảng nháp), trang bị/đồng phục, quản lý, văn phòng, khác. Chi phí quản lý mặc định **1.263.000 đ mỗi bảo vệ có công trong tháng**, chia theo giờ công tại các mục tiêu của người đó; chi phí văn phòng chi nhánh nhập tổng rồi chia theo số bảo vệ. Nhập thêm bằng **Nhập chi phí tháng** theo mục tiêu.
- **Doanh thu theo mục tiêu**: từ biên bản nghiệm thu đã duyệt/xác nhận/chuyển kế toán (chưa VAT). Biên bản nháp hiện riêng (“chưa tính”).
- **Phân tích hiệu quả hợp đồng**: chi phí của mục tiêu chia cho các hợp đồng theo tỷ lệ doanh thu; ra **lợi nhuận quản trị và biên**; hợp đồng lỗ nằm đầu danh sách.

**Lỗi thường gặp.** **Không duyệt được bảng lương**: còn ngày công chưa khóa trong tháng; mở *Công tính lương › Ngày công chưa khóa* để biết ngày nào.  
**Hành chính chi nhánh không thấy lương**: đúng thiết kế (cố ý không cấp quyền).  
**Lương không khớp kế toán**: nhớ hệ thống chưa tính thuế TNCN và các khoản kế toán tự tính; đây là bảng ước tính.  
**Doanh thu = 0**: chưa có biên bản nghiệm thu nào được duyệt.

## *Bước 10 · Đánh giá* — KPI chi nhánh, kiểm soát chất lượng, khen thưởng

**Ai làm***Lãnh đạoTP HC*

**Menu**10. Báo cáo & thống kê › KPI chi nhánh · 08. Kiểm soát chất lượng

### 10.1 Nguồn dữ liệu của KPI: nhóm “Kiểm soát chất lượng”

KPI không tự bịa số; nó hút từ những gì nhân viên ghi nhận hằng ngày: **Kiểm tra mục tiêu** (biên bản đi kiểm tra, chấm điểm, ảnh), **Phản ánh khách hàng**, **Sự cố an ninh**, **Theo dõi khắc phục** (việc cần làm sau kiểm tra/sự cố), **Vi phạm nghiệp vụ**, **Kiểm tra quân số, ca trực**. Nhập đều thì KPI mới đúng; bỏ trống thì chỉ tiêu đó bị loại ra khỏi điểm.

### 10.2 KPI 100 điểm

`10. Báo cáo & thống kê › KPI chi nhánh`

| Chỉ tiêu            | Điểm | Cách tính                                                    |
|---------------------|------|--------------------------------------------------------------|
| Đủ quân số          | 20   | Tỷ lệ suất có người / suất yêu cầu                           |
| Đúng giờ            | 15   | Ngày có mặt đúng giờ / tổng ngày có mặt                      |
| Sự cố an ninh       | 15   | Không sự cố = đủ điểm; mỗi mục tiêu một sự cố = 0 điểm       |
| Phản ánh khách hàng | 15   | Không phản ánh = đủ điểm; mỗi mục tiêu một phản ánh = 0 điểm |
| Kiểm tra mục tiêu   | 15   | Điểm kiểm tra trung bình trên thang 100                      |
| Biên lợi nhuận      | 10   | Từ 15% trở lên đủ điểm, 0% trở xuống 0 điểm                  |
| Chứng chỉ nghiệp vụ | 10   | Tỷ lệ nhân viên có chứng chỉ bảo vệ còn hạn                  |

**Xếp loại:** từ 90 điểm: *Xuất sắc*; từ 80: *Tốt*; từ 65: *Đạt*; dưới 65: *Cần cải thiện*. Hai chốt chặn: (1) chỉ xếp loại khi bộ chỉ tiêu có dữ liệu từ **70%** trở lên, nếu không hiện “Chưa đủ dữ liệu” kèm điểm tạm và độ phủ dữ liệu; (2) **đủ quân số dưới 80%** thì không được xếp trên “Cần cải thiện”, dù các chỉ tiêu khác cao. Ô giải trình cho phép ghi nguyên nhân điểm thấp và biện pháp khắc phục. Phía trên còn có bốn ô nhanh: *Đủ quân số, Đúng giờ, Sự cố, Khiếu nại* và ba ô tiền: *Doanh thu nghiệm thu, Chi phí, Biên lợi nhuận*.

**Trọng số chưa chốt.** Trọng số trên là **đề xuất**, đang chờ khách xác nhận (theo ghi chú trong tài liệu dự án). Đừng công bố điểm KPI cho khách hoặc dùng để xét thưởng trước khi trọng số được chốt.

### 10.3 Thi đua, khen thưởng

`08. Kiểm soát chất lượng › Thi đua, khen thưởng`

Bấm thêm để mở hộp **Ghi nhận khen thưởng**: chọn **mục tiêu**, **nhân viên** (không bắt buộc, có thể khen cả tổ), **danh hiệu, hình thức**, **ngày**, **tiền thưởng** (đồng). Ghi nhận này dùng cho báo cáo và hồ sơ thi đua.

**Lưu ý.** Tiền thưởng ghi ở đây **chưa được đưa vào bảng lương**. Kế toán cần cộng tay vào cột “Khác” (thu nhập cộng thêm) ở Bảng lương kế toán cho đến khi tính năng này được làm.

**Ví dụ.** Cuối tháng, chi nhánh CN2 không sự cố, không phản ánh, kiểm tra trung bình 92/100, đủ quân số 96%, đúng giờ 94%, biên lãi 12%, chứng chỉ đủ 90% → 19,2 + 14,1 + 15 + 15 + 13,8 + 8 + 9 ≈ **94 điểm** (*Xuất sắc*). Ban lãnh đạo ghi nhận khen thưởng cho An: “Bảo vệ xuất sắc tháng 12”, thưởng 500.000 đ; Lan cộng 500.000 vào cột “Khác” của An ở bảng lương kế toán.

## *Phần 11 · Tra cứu* — Nhịp làm việc: mỗi ngày, mỗi tuần, mỗi tháng

#### Mỗi ngày

- *Cán bộ* chấm vào/ra từng ca; xử lý cảnh báo; lập đơn nếu quên chấm.
- *HC chi nhánh* mở Bảng trực ca và Cảnh báo; xác nhận lệnh điều động; duyệt đơn giải trình cấp 1.
- Hệ thống: quét thủng vị trí mỗi phút, tự khóa công sau ca.

#### Mỗi tuần

- *HC chi nhánh* xếp lịch trực tuần sau, xóa các cảnh báo “Thiếu / Xếp thừa”.
- Xem báo cáo vi phạm, phản ánh, sự cố; giao việc ở Theo dõi khắc phục.
- *TP HC* rà đơn giải trình tồn đọng.

#### Mỗi tháng

1.  Kiểm tra mọi ca đã khóa, xử lý đơn chờ.
2.  *TP HC* chốt nháp → chốt chính thức kỳ công.
3.  *Kế toán* tính, duyệt bảng lương; xuất Excel; hồ sơ chi trả.
4.  *HC* lập biên bản nghiệm thu, khách ký, tải bản scan, chuyển kế toán.
5.  Sinh khoản phải thu; theo dõi tuổi nợ.
6.  *Lãnh đạo* xem KPI, hiệu quả hợp đồng.

## *Phần 12 · Tra cứu* — Lỗi thường gặp: triệu chứng → nguyên nhân → cách xử

| Triệu chứng                          | Thường là vì                                                                     | Cách xử lý                                                                 |
|--------------------------------------|----------------------------------------------------------------------------------|----------------------------------------------------------------------------|
| Cán bộ mở app không thấy mục tiêu    | Chưa giao mục tiêu, hoặc “Đến ngày” đã hết, hoặc tài khoản đang “chờ cấp quyền”  | Quản lý tài khoản → giao mục tiêu; kiểm tra bằng “Phạm vi quản lý dữ liệu” |
| Quét QR báo “không có lịch ca”       | Hôm nay chưa xếp lịch cho người đó                                               | Lịch trực: xếp vào ô; hoặc điều động tới mục tiêu                          |
| Báo “ngoài khung chấm”               | Chưa tới giờ mở khung, hoặc đã quá                                               | Chờ tới khung; đã quá thì lập đơn giải trình                               |
| Báo “ngoài vùng”                     | GPS lệch, hoặc bán kính nhỏ                                                      | Bật GPS, ra chỗ thoáng; nới bán kính ở form mục tiêu                       |
| Chấm công báo “ca đã khóa”           | Quá hạn khóa sau ca                                                              | Đơn giải trình, không có cách chấm bù                                      |
| Điều động xong vẫn chưa chấm được    | Lệnh còn nháp, sai ca/ngày, hoặc đã hết khung                                    | Xác nhận lệnh; tạo đúng lệnh cho từng ngày                                 |
| Lịch trực không có ô nào để xếp      | Định biên chưa chia ca                                                           | Định biên nhân sự thực tế: Thêm định biên                                  |
| Hợp đồng hiện “Chưa chia ca”         | Chưa khai định biên cho dòng dịch vụ                                             | Vào tab Định biên của hợp đồng                                             |
| Không xóa được khách / mục tiêu      | Còn dữ liệu liên quan                                                            | Đọc hộp thoại: nó liệt kê chính xác cái gì đang cản                        |
| Không xóa được hợp đồng hết hạn      | Đã có phiếu thu                                                                  | Giữ lại, vì còn sổ sách; thanh lý thay vì xóa                              |
| Không chốt nháp kỳ công              | Còn ca chưa khóa                                                                 | Bước “Kiểm tra” liệt kê ca nào                                             |
| Không chốt chính thức                | Còn đơn giải trình chờ                                                           | Duyệt hoặc từ chối hết                                                     |
| Không duyệt được bảng lương          | Còn ngày công chưa khóa                                                          | Công tính lương › Ngày công chưa khóa                                      |
| Lập đơn bị từ chối                   | Quá 3 ngày, đơn trùng, hoặc giờ đề xuất không hợp lý, hoặc kỳ đã chốt chính thức | Xem thông báo lỗi; nếu kỳ đã chốt, báo cho lãnh đạo xử lý ngoài hệ thống   |
| Thẻ QR của nhân viên không quét được | Thẻ vừa bị đổi mã (thẻ cũ vô hiệu), hoặc nhân viên đã nghỉ                       | In thẻ mới từ Hồ sơ nhân sự                                                |
| Báo cáo không có số của mục tiêu tập | Mục tiêu thử bị loại khỏi báo cáo (cố ý)                                         | Quản trị có thể xem kèm dữ liệu thử                                        |

## *Phần 13 · Trung thực* — Chưa có, chưa chắc, và cần khách xác nhận

#### Chưa có hoặc đang chờ

- **Yêu cầu đặc thù của khách hàng**: menu có nhưng hiện “Sắp có”, chờ khách xác nhận.
- **Thuế TNCN** và **thưởng thi đua tự vào bảng lương**.
- **Nhập mức lương hàng loạt từ Excel**.
- **Thông báo đẩy** lên điện thoại, Zalo/SMS: hiện chỉ có thông báo trong hệ thống, tự làm mới khoảng 45 giây.
- **OTP** khi tự đăng ký.
- **Diễn tập PCCC** chờ khách xác nhận; phụ cấp và hạn ca thay thế chờ khách chốt.
- Trọng số KPI chờ khách xác nhận.

#### Chưa đối chiếu được khi viết tài liệu

- Nhãn của **một số nút ở đầu trang danh sách** (ví dụ nút tạo hợp đồng); đã chép đúng ở hộp thoại nhưng chưa thấy nút bấm thật.
- Đường vào màn **đăng ký khuôn mặt** trên điện thoại, và việc dịch vụ so khớp mặt đã bật chưa.
- Vị trí chính xác của **Cho nghỉ việc** (có vẻ ở hồ sơ nhân sự hoặc trang Nhân sự nghỉ việc).
- Màn **Cấu hình quy tắc nghiệp vụ**: một phần quy tắc có thể mới chỉ minh họa; chỉ luồng duyệt đơn giải trình đã được kiểm chứng là có tác dụng.
- Các **số mặc định** (khóa 120 phút, hạn mức chọn tay 20 lượt, hạn lập đơn 3 ngày) lấy từ tài liệu/ cấu hình; công ty có thể đã đổi.
- Hệ thống đang ở giai đoạn **demo/triển khai thử**; nhiều chức năng vừa xong ngày 12–13/12/2026.

**Cách tốt nhất để lấp chỗ trống này.** Một người mở bản demo, đi theo đúng 10 bước của tài liệu với hợp đồng mẫu, ghi lại chỗ nào khác, rồi sửa tài liệu. Mất khoảng nửa buổi và sau đó tài liệu mới thật sự “đã kiểm chứng”.

## *Phần 14 · Tra cứu* — Bản đồ menu: mười một nhóm

| Nhóm                       | Các mục                                                                                                                                                                                                  | Thuộc bước |
|----------------------------|----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------|------------|
| 01\. Tổng quan điều hành   | Dashboard Ban lãnh đạo · Tình hình quân số · Tình hình ca trực · Cảnh báo và công việc cần xử lý                                                                                                         | 7, 10      |
| 02\. Tổ chức & nhân sự     | Cơ cấu tổ chức · Hồ sơ nhân sự · Hợp đồng lao động · Tiếp nhận nhân sự mới · Biến động nhân sự · Nhân sự nghỉ việc · Nhân sự dự phòng                                                                    | 1, 5       |
| 03\. Khách hàng & hợp đồng | Danh mục khách hàng · Hợp đồng dịch vụ · Danh mục vị trí · Yêu cầu đặc thù (sắp có) · Nhập hợp đồng từ Excel                                                                                             | 2, 3       |
| 04\. Ca trực và Điều động  | Danh mục mẫu ca · Lịch trực · Bảng trực ca thời gian thực · Bàn giao ca trực · Quản lý ca thay thế · Định biên nhân sự thực tế · Điều động nhân sự                                                       | 4, 6       |
| 05\. Quản lý chấm công     | Nhật ký chấm công · Duyệt chấm mặt · Bảng công chi tiết · Đăng ký nghỉ phép · Đăng ký đổi ca · Giải trình chấm công · Điều chỉnh công · Tổng hợp công nhân viên · Quản lý kỳ công                        | 7, 8       |
| 06\. Nghiệm thu & đối soát | Công theo hợp đồng · Công thực tế cung cấp · Đối soát công dịch vụ · Xác nhận · Phê duyệt · Khóa kỳ · Xuất biên bản nghiệm thu                                                                           | 9          |
| 07\. Tiền lương & chi phí  | Danh mục mức lương · Công tính lương · Lương và phụ cấp · Bảng lương kế toán · Chi phí nhân công · Doanh thu theo mục tiêu · Phải thu theo tháng · Phân tích hiệu quả hợp đồng · Xuất dữ liệu tính lương | 9          |
| 08\. Kiểm soát chất lượng  | Kiểm tra mục tiêu · Kiểm tra quân số, ca trực · Vi phạm nghiệp vụ · Phản ánh khách hàng · Sự cố an ninh · Theo dõi khắc phục · Thi đua, khen thưởng                                                      | 10         |
| 09\. Đào tạo & hồ sơ       | Tiêu chuẩn nhân viên bảo vệ · Hồ sơ và chứng chỉ · Kế hoạch đào tạo · Kết quả đào tạo · Huấn luyện PCCC và CNCH · Theo dõi thời hạn chứng chỉ                                                            | 5, 10      |
| 10\. Báo cáo & thống kê    | Báo cáo tổng hợp, quân số, biến động nhân sự, thống kê, chấm công, nghiệm thu, chất lượng dịch vụ, doanh thu và chi phí · KPI chi nhánh · Báo cáo hiệu quả chi nhánh · Báo cáo hợp đồng                  | 10         |
| 11\. Quản trị hệ thống     | Quản lý tài khoản · Vai trò và phân quyền · Phạm vi quản lý dữ liệu · Quản lý ủy quyền · Cấu hình quy tắc · Cấu hình quy trình phê duyệt · Nhập, xuất Excel · Nhật ký hệ thống · Sao lưu · Mục tiêu thử  | 1          |

Menu tự ẩn những mục bạn không có quyền. Trên điện thoại, thanh dưới có bốn lối tắt: **Trực ca**, **Cảnh báo**, **Duyệt đơn**, **Nhân sự** cùng nút **Thêm**.

**BVSV · Hướng dẫn sử dụng** · Soạn ngày 13/12/2026 từ mã nguồn nhánh `main` (commit `d547aed`) và tài liệu `docs/` của dự án. Dữ liệu trong ví dụ hoàn toàn giả. Phát hiện chỗ lệch với giao diện thật, hãy báo để cập nhật: `docs/huong-dan-su-dung.html` và `docs/huong-dan-su-dung.md`.

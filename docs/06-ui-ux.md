# 6. UI/UX

> **Cập nhật 12/12/2026:** web quản trị (`/quan-tri`) chuyển sang **antd, nền trắng + xanh Ant Design `#1677ff`, tương phản rõ, không kính mờ** (thay hướng kính/HUD tone vàng mô tả bên dưới). "App" cho cán bộ là **web mobile-first ở `/`**, không còn app Expo. Các mục tả kính/HUD và tone vàng giữ lại làm lịch sử thiết kế; trang đăng nhập vẫn theo hướng "Ca đêm". Menu quản trị theo Đề án Smart Operations: 12 nhóm (PROGRESS, docs/09 mục D).

## 6.1 Nguyên tắc

1. **Chỉ huy tại cơ sở là người dùng hằng ngày** trên app: mở app là thấy ca hiện tại, chấm trong ≤ 2 chạm, nút to, dùng một tay, chạy tốt ngoài trời và ban đêm.
2. **Quản lý/Hành chính/Lãnh đạo dùng desktop là chính** (bảng lớn, lịch phân ca, duyệt đơn, báo cáo), có bản responsive và app để theo dõi trên điện thoại (bảng trực ca, cảnh báo, duyệt đơn).
3. **Trạng thái luôn thấy được:** đã vào ca / chưa vào / thủng vị trí / chờ đồng bộ / đã khóa.
4. **Phản hồi rõ ràng khi chấm:** âm thanh + rung + thẻ xanh có ảnh & tên; thất bại thì đỏ kèm lý do và cách xử lý.
5. Tiếng Việt tự nhiên, tìm không dấu, giờ `07:58`, ngày `10/12/2026`.

## 6.2 Nhận diện & hệ thống thiết kế

Kế thừa phong cách **kính/HUD** của Sugami (khối kính trong mờ viền sáng, góc gần vuông 3–4px, nhãn HUD chữ mono in hoa, góc KPI có vạch HUD, số liệu font mono), đổi màu nhấn sang **tone vàng** theo logo ngôi sao Sao Vàng.

| Token        | Giá trị gợi ý                                                               | Dùng cho                 |
| ------------ | --------------------------------------------------------------------------- | ------------------------ |
| `accent-500` | `#E8B423` (vàng sao)                                                        | Nút chính, vạch HUD      |
| `accent-600` | `#C9971A`                                                                   | Viền, hover              |
| `accent-700` | `#8F6A0E`                                                                   | Chữ trên nền sáng        |
| `accent-hi`  | `#FFE08A`                                                                   | Ánh sáng nút, phản chiếu |
| `ink`        | `#14110A` (đen logo)                                                        | Nền chế độ tối, tiêu đề  |
| Trạng thái   | xanh lá đủ người · hổ phách sắp tới giờ · đỏ thủng vị trí · xám chưa tới ca |                          |

- **Kính trong (12/2026, chủ dự án chọn bản D3):** chế độ sáng dùng nền gần trắng chỉ một sắc vàng (không pha cam), thẻ/thanh kính mờ trong suốt viền trắng sáng, thanh đầu trang kính phủ vàng, nút chính dạng gel vàng bóng, thanh tab dưới icon to nét đậm, mục đang chọn nằm trong viên vàng. Không dùng vạch trạng thái màu bên cạnh thẻ.
- Chế độ **tối là mặc định cho app** (đèn ca đêm, tiết kiệm pin, hợp chất "HUD"); web mặc định sáng, đổi được.
- Font: Be Vietnam Pro + JetBrains Mono (như Sugami). Biểu tượng: Lucide.
- Logo ngôi sao đặt ở thanh trên web và màn hình đăng nhập app.
- Trang đăng nhập web (hướng "C2 · Ca đêm"): nền tối, ngôi sao vàng viền sáng có vệt sáng chạy quanh viền (tắt khi `prefers-reduced-motion`), form kính tối có góc HUD, thanh dưới hiện giờ máy chủ. Trên điện thoại, sao thu lại bao quanh logo ở nửa trên để form không che.

> **Cập nhật 11/12/2026 (docs/08 D3):** không làm app Expo; màn hình dưới đây làm thành **trang điểm danh web mobile-first ở `/`**, quản trị ở `/quan-tri`. Bố cục và luồng giữ nguyên.

## 6.3 App chỉ huy (mobile)

```
┌──────────────────────────────┐
│ ★ SAO VÀNG        ● Online 4G│
│ MỤC TIÊU  Ngân hàng X – CN Q1 ▾│
│ CA NGÀY 07:00–19:00   còn 0:12│
├──────────────────────────────┤
│ ĐỊNH BIÊN 4   ĐÃ VÀO 3   THIẾU 1│
├──────────────────────────────┤
│ Cổng chính                   │
│  ✓ Nguyễn Văn A   07:52 FACE │
│  ✓ Trần Văn B     07:55 QR   │
│ Bãi xe                       │
│  ✓ Lê Văn C       07:49 FACE │
│  ○ Phạm Văn D     chưa vào   │
├──────────────────────────────┤
│   [ ◉ QUÉT KHUÔN MẶT ]        │
│   [ ▦ QR ]   [ ☰ Chọn tay ]   │
├──────────────────────────────┤
│ Ca  · Cảnh báo(1) · Đơn · Tôi │
└──────────────────────────────┘
```

Màn hình: Đăng nhập · Ca hiện tại · Quét khuôn mặt (khung HUD, tự chụp) · Kết quả chấm · Quét QR · Chọn tay · Chấm hộ từ xa (chốt lẻ) · Cảnh báo · Đơn giải trình · Đăng ký khuôn mặt · Hàng đợi offline · Tài khoản.

## 6.4 Web quản trị (desktop)

Bố cục như Sugami: menu trái chia nhóm, thanh trên có tìm kiếm `Ctrl/⌘ K`, chuông cảnh báo.

- **Vận hành:** Bảng trực ca (realtime) · Cảnh báo · Điều động
- **Chấm công:** Bảng công · Đơn giải trình · Kỳ công · Nhật ký
- **Danh mục:** Nhân sự · Mục tiêu & vị trí · Khách hàng · Mẫu ca · Phân ca
- **Báo cáo:** Theo nhân viên · Theo mục tiêu · Kiểm soát chấm công
- **Hệ thống:** Tài khoản & quyền · Thiết bị · Cấu hình quy tắc

Trên điện thoại, web thu về 4 mục dưới: Trực ca · Cảnh báo · Duyệt đơn · Thêm.

**Trang trực ca của cán bộ (`/`, 12/12/2026):** vàng đen, sáng/tối. Chạm ô người chưa vào là chấm vào ngay (thủ công); chạm người đã vào mở popup để hoàn tác chấm nhầm (sự kiện `void`). Khuôn mặt, QR, từ xa, báo nghỉ, đổi ca nằm trong popup (nút ⋯ ở góc ô). Nút quét tròn giữa thanh tab dưới quét thẻ QR bất kỳ.

## 6.5 Mockup

Mockup HTML tĩnh (dữ liệu giả) ở [`mockup/`](mockup/index.html): app chỉ huy và web quản trị, để đưa khách tham khảo trước khi làm prototype thật (P0-09).

> **Cập nhật 12/12/2026 (ADR 0002):** hướng giao diện đổi sang **Ant Design (antd)**, tông **trắng + xanh tím than**, tương phản sáng/tối rõ, **không kính mờ**, không tone vàng/HUD. Mục 6.2 ở trên chỉ còn là lịch sử. Theme antd ở `apps/web/lib/antd-theme.ts`; màn hợp đồng làm bằng antd trước, màn quản trị cũ chuyển dần, trang điểm danh điện thoại sau cùng.
>
> **Cập nhật 12/12/2026 (chiều):** trang quản trị theo **đúng mặc định antd**: xanh `#1677ff`, màu trung tính của antd, bo góc 6px (nút, ô nhập) / 8px (thẻ), chữ 14px, tiêu đề cột và nhãn chữ thường, không font mono, không vạch HUD. Dùng component antd thật: bảng nằm trong `Card` có tiêu đề + số lượng + ô tìm kiếm (`DataTable`/`TableCard` ở `components/`), thẻ số = `Card` + `Statistic` (`Kpi`, `KpiRow`), bộ lọc = `Segmented` (`Seg`) + `DatePicker` (`DateInput`, `MonthInput`, `RangeInput`), phân trang `Pagination` (`Pager`), hộp thoại `Modal`. Các lớp `.btn`, `.input`, `.pill`, `.th`, `.td` trong `globals.css` vẽ giống antd cho phần chưa chuyển hẳn. Trang đăng nhập và trang điểm danh `/` chưa đổi.

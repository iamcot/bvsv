# Dựng bản demo BVSV trên iMac (không Docker)

Hướng dẫn cho một phiên Claude chạy trên iMac, làm tuần tự từng bước và dừng báo lại khi gặp lỗi không tự xử lý được. iMac đã chạy Sugami nên **dùng chung MySQL và Redis, không cài lại, không đụng dữ liệu Sugami**. Chỉ làm việc trong thư mục `bvsv`, chỉ dừng/khởi động lại các tiến trình `bvsv-*` của pm2.

Quy tắc an toàn: chỉ dùng dữ liệu giả (seed). **Không đưa dữ liệu thật** (file nhân viên, khách hàng, CCCD) lên bản demo này. Không in `.env` hay khóa ra màn hình/chat.

Cổng dùng cho BVSV (tránh đụng Sugami 3000/4000): **web 3100, api 4100**.

## 0. Kiểm tra có sẵn

```bash
node -v            # cần >= 22
pnpm -v            # cần 10.x
pm2 -v
mysql --version    # 8.4.x
redis-cli ping     # PONG
cloudflared --version
lsof -iTCP -sTCP:LISTEN -P | grep -E ':(3100|4100)\b'   # phải trống
```

Thiếu gì thì cài: `brew install node@22 redis cloudflared`; `corepack enable && corepack prepare pnpm@10.28.0 --activate`; `npm i -g pm2`. MySQL phải là 8.4 (Sugami đang dùng, nếu là bản khác thì dừng và báo lại).

## 1. Lấy mã nguồn

```bash
cd ~ && git clone https://github.com/iamcot/bvsv.git && cd bvsv && git checkout main
```

(Đã có thư mục thì `git pull`.)

## 2. Tạo database và user riêng

Đăng nhập MySQL bằng tài khoản quản trị sẵn có (cùng cách Sugami đã dùng), tạo mật khẩu ngẫu nhiên cho user `bvsv` (đừng dùng `bvsv-dev`):

```sql
CREATE DATABASE bvsv CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci;
CREATE USER 'bvsv'@'localhost' IDENTIFIED BY '<mật-khẩu-ngẫu-nhiên>';
GRANT ALL ON bvsv.* TO 'bvsv'@'localhost';
```

Migration có tạo trigger nên nếu `migrate deploy` báo thiếu quyền trigger/`log_bin_trust_function_creators`, chạy bằng tài khoản quản trị: `SET GLOBAL log_bin_trust_function_creators = 1;` (chỉ khi binlog đang bật).

## 3. Tạo `.env`

```bash
cp .env.example .env
node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"   # dán vào APP_ENCRYPTION_KEY
```

Sửa trong `.env`:

```
DATABASE_URL=mysql://bvsv:<mật-khẩu>@localhost:3306/bvsv
REDIS_URL=redis://localhost:6379/5      # DB số 5 để tách khỏi Sugami (kiểm tra Sugami không dùng số 5)
STORAGE_DRIVER=local
STORAGE_DIR=./data/storage
API_PORT=4100
API_INTERNAL_URL=http://localhost:4100
APP_ENCRYPTION_KEY=<khóa vừa sinh>
```

`SHADOW_DATABASE_URL` chỉ cần khi phát triển, demo bỏ trống được. `.env` đã nằm trong `.gitignore`.

Thông báo đẩy (Web Push): sinh khóa **một lần** rồi dán vào `.env` (không in ra chat), sau đó `pm2 restart bvsv-api bvsv-worker`:

```bash
pnpm --filter @bvsv/core exec web-push generate-vapid-keys   # → VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY
# VAPID_SUBJECT=mailto:<email quản trị>
```

Push chỉ chạy qua HTTPS (địa chỉ Tunnel) hoặc `localhost`. iPhone (iOS 16.4+) phải "Thêm vào MH chính" rồi mở từ biểu tượng mới bật được thông báo.

## 4. Cài, migrate, seed, build

```bash
pnpm install --frozen-lockfile
pnpm env:check
pnpm db:generate
pnpm db:deploy      # áp migration vào DB bvsv
pnpm build          # build cả packages/db (cần cho seed) và các app
pnpm db:seed        # dữ liệu giả: vai trò, cây tổ chức công ty/3 miền, tài khoản admin
```

`db:seed` chạy lại nhiều lần vẫn an toàn. Lệnh seed in ra thông tin tài khoản quản trị ban đầu; đổi mật khẩu ngay khi có màn hình đăng nhập và đừng dán mật khẩu vào chat.

## 5. Chạy bằng pm2

```bash
pm2 start ecosystem.config.cjs
pm2 save
pm2 startup     # nếu iMac chưa bật; làm theo lệnh sudo nó in ra (Sugami có thể đã làm rồi)
```

## 6. Kiểm tra

```bash
curl -s localhost:4100/health      # {"ok":true,"service":"api",...}
curl -sI localhost:3100 | head -1  # HTTP/1.1 200 OK
pm2 status                         # bvsv-api, bvsv-worker, bvsv-web đều online
pm2 logs bvsv-api --lines 30 --nostream
```

Redis: `redis-cli -n 5 ping` phải PONG. Nếu worker báo lỗi Redis, kiểm tra `REDIS_URL`.

## 7. Cloudflare Tunnel (demo cho khách xem)

Thêm hostname mới vào tunnel hiện có của Sugami (cùng cách đang làm): ví dụ `bvsv.<tên-miền-của-chủ-dự-án>` trỏ `http://localhost:3100`. Hỏi chủ dự án tên miền muốn dùng; chưa có thì bỏ qua bước này, dùng `localhost:3100` trên iMac. Không mở cổng ra Internet cách nào khác, không đụng cấu hình hostname của Sugami.

## 8. Cập nhật sau này

```bash
bash scripts/update.sh
```

Script tự `git pull`, cài, build, migrate rồi reload pm2 (giống Sugami).

Redis phình to: đếm job cũ bằng `node --env-file=.env apps/worker/scripts/clean-queues.mjs`, thêm `--commit` để dọn (không đụng lịch lặp và job đang chờ). Không dùng `FLUSHDB`: db0 là Sugami, db5 là BVSV.

## 9. Dọn dữ liệu nghiệp vụ để chạy thử lại

```bash
bash scripts/reset-ops-data.sh                # liệt kê bảng + số dòng, sao lưu, gõ XOA để xác nhận
bash scripts/reset-ops-data.sh --assignments  # xóa thêm biên chế nhân sự – mục tiêu
pm2 reload ecosystem.config.cjs
```

Xóa: lượt chấm, công ngày, đơn giải trình và lượt duyệt, kỳ công, lệnh điều động, phân ca, cảnh báo/xin người bù, thông báo. Giữ: tài khoản, vai trò, tổ chức, khách hàng, mục tiêu, vị trí gác, nhân sự, mẫu ca, định biên, ngày lễ, quy tắc khóa, luồng duyệt, cấu hình, nhật ký vết, mẫu khuôn mặt. Bản sao lưu nằm trong `backups/` (không commit), lệnh khôi phục in ra màn hình.

## Báo lại khi xong

Ghi vào chat: phiên bản Node/MySQL/Redis phát hiện được, các cổng đã dùng, `pm2 status`, kết quả hai lệnh curl, và nếu đã làm Tunnel thì địa chỉ truy cập. Không kèm mật khẩu hay khóa.

## Test thủ công

Sau khi cài/cập nhật, thử các tính năng đã có theo [test-checklist.md](test-checklist.md).

## Lỗi "Invalid input: expected string, received undefined" khi đăng nhập

Nguyên nhân thường gặp trên iMac: web BVSV chuyển `/api/*` tới nhầm API của **Sugami** (cổng 4000, đăng nhập bằng `email`), vì địa chỉ API của web bị cố định lúc `pnpm build` theo `API_INTERNAL_URL` và biến này không có lúc build. Từ nay mặc định là `http://localhost:4100` và `next.config.ts` tự nạp `.env` ở thư mục gốc. Kiểm tra: `curl -s localhost:4100/health` phải là service `api` của BVSV; sau khi đổi cấu hình phải **build lại web** rồi `pm2 restart bvsv-web`.

# Cài môi trường dev (không Docker)

MySQL 8.4 và Redis 7 cài **native**; các ứng dụng chạy thẳng bằng Node/pnpm.

## macOS (iMac demo)

```bash
brew install node@22 mysql@8.4 redis
brew services start mysql@8.4
brew services start redis
corepack enable && corepack prepare pnpm@10.28.0 --activate
redis-cli ping   # PONG
```

## Tạo database

```sql
CREATE DATABASE bvsv CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci;
CREATE DATABASE bvsv_shadow CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci;
CREATE USER 'bvsv'@'localhost' IDENTIFIED BY 'bvsv-dev';
GRANT ALL ON bvsv.* TO 'bvsv'@'localhost';
GRANT ALL ON bvsv_shadow.* TO 'bvsv'@'localhost';
```

## Chạy

```bash
git clone https://github.com/iamcot/bvsv.git && cd bvsv
cp .env.example .env      # điền APP_ENCRYPTION_KEY (lệnh gợi ý ngay trong file)
pnpm install
pnpm env:check
pnpm dev                  # web :3000, api :4100, worker
```

Kiểm tra: `curl localhost:4100/health` trả `{"ok":true,"service":"api",...}`.

Trước khi commit: `pnpm format:check && pnpm lint && pnpm typecheck && pnpm test && pnpm build`.

## Face service (từ P0-05)

Python 3.11+ trong venv riêng: `cd services/face && python3 -m venv .venv && . .venv/bin/activate`.

## Chạy thật / demo bằng pm2

Làm theo mẫu của Sugami (`ecosystem.config.cjs`, `scripts/update.sh`); thêm ở P0-13 và P0-11.

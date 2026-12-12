#!/usr/bin/env bash
# Cập nhật bản chạy thật sau khi có code mới: bash scripts/update.sh
set -euo pipefail
cd "$(dirname "$0")/.."

git pull --ff-only
pnpm install --frozen-lockfile
pnpm db:generate
pnpm build
set -a; . ./.env; set +a
# Sao lưu trước khi đổi cấu trúc DB. Lỗi thì dừng; bỏ qua có chủ ý: SKIP_BACKUP=1 bash scripts/update.sh
if [ "${SKIP_BACKUP:-0}" != 1 ]; then bash scripts/backup.sh --tag pre-update; fi
pnpm db:deploy
# Seed chạy lại được: cập nhật quyền của các vai trò dựng sẵn khi code thêm quyền mới.
pnpm db:seed

if pm2 describe bvsv-api >/dev/null 2>&1; then
  # Không reload bvsv-backup: reload sẽ chạy thêm một lượt sao lưu ngoài lịch.
  pm2 reload ecosystem.config.cjs --only bvsv-api,bvsv-worker,bvsv-web
  pm2 describe bvsv-backup >/dev/null 2>&1 || pm2 start ecosystem.config.cjs --only bvsv-backup
else
  pm2 start ecosystem.config.cjs
fi
pm2 save
pm2 status

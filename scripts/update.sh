#!/usr/bin/env bash
# Cập nhật bản chạy thật sau khi có code mới: bash scripts/update.sh
set -euo pipefail
cd "$(dirname "$0")/.."

git pull --ff-only
pnpm install --frozen-lockfile
pnpm db:generate
pnpm build
set -a; . ./.env; set +a
pnpm db:deploy
# Seed chạy lại được: cập nhật quyền của các vai trò dựng sẵn khi code thêm quyền mới.
pnpm db:seed

if pm2 describe bvsv-api >/dev/null 2>&1; then
  pm2 reload ecosystem.config.cjs
else
  pm2 start ecosystem.config.cjs
fi
pm2 save
pm2 status

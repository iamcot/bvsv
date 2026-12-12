#!/usr/bin/env bash
# Chạy dịch vụ face (pm2: `pm2 start services/face/run.sh --name bvsv-face --interpreter bash`). Cổng nội bộ 8100.
cd "$(dirname "$0")"
. .venv/bin/activate
exec uvicorn app:app --host 127.0.0.1 --port "${FACE_PORT:-8100}"

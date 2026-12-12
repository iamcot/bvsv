#!/usr/bin/env bash
# Nạp dữ liệu từ DB hợp đồng cũ vào BVSV, một lệnh cho cả bốn bước. Chạy lại nhiều lần không tạo trùng.
#
#   bash scripts/seed-legacy.sh                      # chạy thử (mặc định): chỉ đọc DB, in số sẽ tạo/đã có
#   bash scripts/seed-legacy.sh --commit             # sao lưu DB (scripts/backup.sh) rồi ghi
#   bash scripts/seed-legacy.sh --script <file.sql>  # mặc định private-data/script_hddv_saovang_old.sql
#   bash scripts/seed-legacy.sh --no-merge           # bỏ bước ghép mục tiêu trùng
#
# Bước:
#   1. legacy-contracts: loại dịch vụ, khách, chi nhánh khách (+ liên hệ còn trống), mục tiêu, hợp đồng, dòng, phụ lục.
#   2. merge-sites: ghép mục tiêu MTxxx (DB cũ) vào mục tiêu từ Excel nhân viên theo tên đã chuẩn hóa; chuyển định
#      biên, lịch ca, dòng hợp đồng... về bản giữ. Danh sách cặp ghi ra private-data/site-merge-pairs.tsv để xem
#      trước. Ghép tay/loại trừ: private-data/site-merge-overrides.json {"pairs":{"mã-giữ":"MTxxx"},"exclude":["mã"]}.
#   3. legacy-costs: khoản chi cũ → chi phí theo mục tiêu-tháng (site_costs), chia theo giá trị dòng hợp đồng.
#   4. legacy-receivables: lịch thanh toán cũ (C_ThanhToan) → lịch phải thu theo tháng (receivables), gắn phụ lục nếu có.
# Dữ liệu thật và danh sách cặp nằm trong private-data/ (đã gitignore). Log: private-data/seed-legacy-<thời gian>.txt
set -euo pipefail
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"

COMMIT=0; MERGE=1
SCRIPT="private-data/script_hddv_saovang_old.sql"
while [ $# -gt 0 ]; do
  case "$1" in
    --commit) COMMIT=1; shift ;;
    --no-merge) MERGE=0; shift ;;
    --script) SCRIPT="${2:-}"; shift 2 ;;
    -h|--help) sed -n '2,18p' "$0"; exit 0 ;;
    *) echo "Tham số không hợp lệ: $1" >&2; exit 2 ;;
  esac
done
[ -f "$SCRIPT" ] || { echo "Không thấy script DB cũ: $SCRIPT" >&2; exit 1; }
[ -f .env ] || { echo "Không thấy .env" >&2; exit 1; }
SCRIPT="$(cd "$(dirname "$SCRIPT")" && pwd)/$(basename "$SCRIPT")"

mkdir -p private-data
LOG="$ROOT/private-data/seed-legacy-$(date +%Y%m%d-%H%M%S)$([ $COMMIT = 1 ] && echo -commit || echo -dryrun).txt"
exec > >(tee "$LOG") 2>&1

# Bản build của importer phải khớp mã nguồn hiện tại.
pnpm --filter @bvsv/importer build >/dev/null

FLAG=()
if [ $COMMIT = 1 ]; then
  FLAG=(--commit)
  echo "== Sao lưu DB trước khi ghi"
  bash scripts/backup.sh --tag pre-seed-legacy
fi

cli() { (cd packages/importer && node --env-file=../../.env dist/cli.js "$@"); }

echo "== 1/4 Hợp đồng và danh mục từ DB cũ"
cli legacy-contracts "$SCRIPT" ${FLAG[@]+"${FLAG[@]}"}

if [ $MERGE = 1 ]; then
  echo "== 2/4 Ghép mục tiêu trùng"
  cli merge-sites --list "$ROOT/private-data/site-merge-pairs.tsv" \
    --overrides "$ROOT/private-data/site-merge-overrides.json" ${FLAG[@]+"${FLAG[@]}"}
else
  echo "== 2/4 Bỏ qua ghép mục tiêu (--no-merge)"
fi

echo "== 3/4 Khoản chi → chi phí mục tiêu"
cli legacy-costs "$SCRIPT" ${FLAG[@]+"${FLAG[@]}"}

echo "== 4/4 Lịch thanh toán → lịch phải thu theo tháng"
cli legacy-receivables "$SCRIPT" ${FLAG[@]+"${FLAG[@]}"}

echo "Log: $LOG"

#!/usr/bin/env bash
# Khôi phục BVSV từ bản sao lưu của scripts/backup.sh.
#
#   bash scripts/restore.sh <tên|đường-dẫn> --test        # KHÔI PHỤC THỬ vào DB phụ <db>_restore_test, so số dòng với DB đang chạy
#   bash scripts/restore.sh <tên|đường-dẫn> --test --drop # như trên, xong xóa DB phụ
#   bash scripts/restore.sh <tên|đường-dẫn> --live [--files] [--yes]
#                                                          # KHÔI PHỤC THẬT đè lên DB đang chạy (có hỏi xác nhận)
# <tên> = bvsv-YYYYMMDD-HHMMSS-<tag> trong $BACKUP_DIR; hoặc đường dẫn tới file .sql.gz (không kiểm mã băm).
# --live: sao lưu DB hiện tại (tag pre-restore) trước, dừng api/worker (pm2), nạp dump, bật lại.
# --files: giải nén thêm ảnh (.files.tar.gz) vào thư mục lưu ảnh.
# Quyền MySQL: --test cần user có CREATE/DROP trên `<db>_restore_test`
#   (vd. GRANT ALL ON `bvsv\_restore\_test`.* TO 'bvsv'@'localhost';).
set -euo pipefail
source "$(dirname "${BASH_SOURCE[0]}")/lib-db.sh"

SRC="${1:-}"; shift || true
MODE=""; DROP=0; FILES=0; YES=0
for a in "$@"; do
  case "$a" in
    --test) MODE=test ;; --live) MODE=live ;; --drop) DROP=1 ;; --files) FILES=1 ;; --yes) YES=1 ;;
    *) echo "Tham số không hợp lệ: $a" >&2; exit 2 ;;
  esac
done
[ -n "$SRC" ] && [ -n "$MODE" ] || { sed -n '2,13p' "$0" | sed 's/^# \{0,1\}//'; exit 2; }

if [ -f "$SRC" ]; then
  DUMP="$SRC"; MANIFEST=""
else
  [[ "$SRC" =~ ^bvsv-[0-9]{8}-[0-9]{6}-[a-z0-9-]+$ ]] || { echo "Tên bản sao lưu không hợp lệ: $SRC" >&2; exit 2; }
  DUMP="$BACKUP_DIR/$SRC.sql.gz"; MANIFEST="$BACKUP_DIR/$SRC.manifest.json"
  [ -f "$DUMP" ] || { echo "Không thấy $DUMP" >&2; exit 1; }
fi

echo "Kiểm tra file sao lưu ..."
gzip -t "$DUMP"
if [ -n "$MANIFEST" ] && [ -f "$MANIFEST" ]; then
  WANT="$(node -e 'console.log(JSON.parse(require("fs").readFileSync(process.argv[1],"utf8")).dbSha256||"")' "$MANIFEST")"
  [ -z "$WANT" ] || [ "$(sha256_of "$DUMP")" = "$WANT" ] || { echo "SAI mã băm SHA-256: file đã bị đổi hoặc hỏng" >&2; exit 1; }
fi
# Bỏ DEFINER=... trong trigger/view: user ứng dụng thường không có quyền SET USER; đối tượng sẽ thuộc user đang nạp.
# Trigger một câu (SIGNAL ...;) được mysqldump bọc thành "...; */;;": client mysql 8.0 báo lỗi cú pháp, bỏ dấu ; thừa.
load_dump() { gzip -dc "$1" | sed -E -e 's/DEFINER=`[^`]*`@`[^`]*`//g' -e 's/; \*\/;;$/ *\/;;/' | mysql_cmd "$2"; }
mysql_cmd() { mysql -h "$DB_HOST" -P "$DB_PORT" -u "$DB_USER" "$@"; }
# Bảng dùng để so sánh nhanh sau khi nạp.
CHECK_TABLES=(org_units users roles employees persons sites customers contracts attendance_events attendance_days audit_logs)
count_of() { mysql_cmd -N "$1" -e "SELECT COUNT(*) FROM \`$2\`" 2>/dev/null || echo "-"; }

if [ "$MODE" = test ]; then
  T="${DB_NAME}_restore_test"
  echo "Khôi phục thử vào DB $T (DB đang chạy $DB_NAME không bị đụng tới) ..."
  mysql_cmd -e "DROP DATABASE IF EXISTS \`$T\`; CREATE DATABASE \`$T\` CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci" 2>/dev/null \
    || mysql_cmd -e "DROP DATABASE IF EXISTS \`$T\`; CREATE DATABASE \`$T\` CHARACTER SET utf8mb4"
  load_dump "$DUMP" "$T"
  printf '\n%-22s %12s %12s\n' "Bảng" "Bản sao lưu" "DB đang chạy"
  BAD=0
  for t in "${CHECK_TABLES[@]}"; do
    a="$(count_of "$T" "$t")"; b="$(count_of "$DB_NAME" "$t")"
    printf '%-22s %12s %12s\n' "$t" "$a" "$b"
    [ "$a" = "-" ] && BAD=1
  done
  [ "$BAD" = 0 ] || { echo "THIẾU bảng trong bản khôi phục" >&2; exit 1; }
  echo; echo "Khôi phục thử THÀNH CÔNG (số dòng có thể khác DB đang chạy vì dữ liệu mới hơn bản sao lưu)."
  if [ "$DROP" = 1 ]; then mysql_cmd -e "DROP DATABASE \`$T\`"; echo "Đã xóa DB phụ $T."; else echo "DB phụ $T được giữ lại để kiểm tra; xóa: --drop."; fi
  exit 0
fi

# --live
echo "CẢNH BÁO: sẽ GHI ĐÈ toàn bộ dữ liệu của DB $DB_NAME bằng bản sao lưu:"
echo "  $DUMP"
if [ "$YES" != 1 ]; then
  read -r -p "Gõ KHOI PHUC để tiếp tục: " ans
  [ "$ans" = "KHOI PHUC" ] || { echo "Đã hủy."; exit 1; }
fi
echo "Sao lưu DB hiện tại trước khi ghi đè ..."
bash "$ROOT/scripts/backup.sh" --tag pre-restore
HAVE_PM2=0; command -v pm2 >/dev/null 2>&1 && pm2 describe bvsv-api >/dev/null 2>&1 && HAVE_PM2=1
[ "$HAVE_PM2" = 1 ] && pm2 stop bvsv-api bvsv-worker >/dev/null
load_dump "$DUMP" "$DB_NAME"
if [ "$FILES" = 1 ]; then
  F="${DUMP%.sql.gz}.files.tar.gz"
  [ -f "$F" ] || { echo "Không thấy $F" >&2; exit 1; }
  gzip -t "$F"; mkdir -p "$FILES_DIR"; tar -xzf "$F" -C "$FILES_DIR"
  echo "Đã giải nén ảnh vào $FILES_DIR"
fi
[ "$HAVE_PM2" = 1 ] && pm2 start bvsv-api bvsv-worker >/dev/null
echo "Đã khôi phục $DB_NAME. Chạy 'bash scripts/update.sh' nếu bản sao lưu cũ hơn code hiện tại (áp migration còn thiếu)."

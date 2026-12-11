#!/usr/bin/env bash
# Dọn dữ liệu nghiệp vụ (chấm công, điều động, phân ca, cảnh báo, đơn, kỳ công) để chạy thử lại từ đầu.
# GIỮ metadata: tài khoản, vai trò, tổ chức, khách hàng, mục tiêu, vị trí gác, nhân sự, mẫu ca, định biên,
# ngày lễ, quy tắc khóa, luồng duyệt, cấu hình, nhật ký vết.
#
#   bash scripts/reset-ops-data.sh                 # hỏi xác nhận
#   bash scripts/reset-ops-data.sh --assignments   # xóa thêm biên chế nhân sự – mục tiêu (assignments)
#   bash scripts/reset-ops-data.sh --yes           # không hỏi (dùng cẩn thận)
#
# Luôn sao lưu toàn bộ DB (mysqldump) vào backups/ trước khi xóa. Chỉ dùng cho demo/thử nghiệm.
set -euo pipefail
cd "$(dirname "$0")/.."

WITH_ASSIGNMENTS=0
ASSUME_YES=0
for a in "$@"; do
  case "$a" in
    --assignments) WITH_ASSIGNMENTS=1 ;;
    --yes) ASSUME_YES=1 ;;
    *) echo "Tham số không hợp lệ: $a" >&2; exit 2 ;;
  esac
done

[ -f .env ] || { echo "Không thấy .env" >&2; exit 1; }
set -a; . ./.env; set +a
: "${DATABASE_URL:?Thiếu DATABASE_URL trong .env}"

# Tách DATABASE_URL (mysql://user:pass@host:port/db) bằng node để xử lý ký tự đặc biệt trong mật khẩu.
eval "$(node -e '
const u = new URL(process.env.DATABASE_URL);
const q = (s) => "\x27" + String(s).replace(/\x27/g, "\x27\\\x27\x27") + "\x27";
console.log("DB_USER=" + q(decodeURIComponent(u.username)));
console.log("export MYSQL_PWD=" + q(decodeURIComponent(u.password)));
console.log("DB_HOST=" + q(u.hostname || "localhost"));
console.log("DB_PORT=" + q(u.port || "3306"));
console.log("DB_NAME=" + q(u.pathname.replace(/^\//, "")));
')"
MYSQL=(mysql -h "$DB_HOST" -P "$DB_PORT" -u "$DB_USER" "$DB_NAME")

# Thứ tự không quan trọng (tắt kiểm tra khóa ngoại khi TRUNCATE). TRUNCATE không kích hoạt trigger
# chống xóa của attendance_events (trigger chỉ chặn UPDATE/DELETE từ ứng dụng).
TABLES=(
  attendance_events    # lượt chấm công
  attendance_days      # công ngày
  correction_requests  # đơn giải trình
  approval_actions     # lượt duyệt đơn
  timesheet_periods    # kỳ công / chốt bảng công
  dispatches           # lệnh điều động
  roster_entries       # phân ca / lịch ca (kể cả báo nghỉ, đổi ca)
  alerts               # cảnh báo, yêu cầu xin người bù
  notifications        # thông báo trong ứng dụng
)
[ "$WITH_ASSIGNMENTS" = 1 ] && TABLES+=(assignments)

echo "DB: $DB_NAME @ $DB_HOST:$DB_PORT"
echo "Các bảng sẽ bị XÓA HẾT dữ liệu:"
for t in "${TABLES[@]}"; do
  n=$("${MYSQL[@]}" -N -e "SELECT COUNT(*) FROM \`$t\`")
  printf '  %-22s %8s dòng\n' "$t" "$n"
done
echo "Giữ nguyên: users, roles, org_units, customers, sites, posts, persons, employees, shift_templates,"
echo "  post_requirements, holidays, lock_rules, approval_flows, settings, audit_logs, access_logs, face_templates"
[ "$WITH_ASSIGNMENTS" = 1 ] || echo "  và assignments (biên chế nhân sự – mục tiêu; thêm --assignments để xóa)."

mkdir -p backups
BK="backups/${DB_NAME}-$(date +%Y%m%d-%H%M%S).sql.gz"
echo "Sao lưu toàn bộ DB vào $BK ..."
mysqldump -h "$DB_HOST" -P "$DB_PORT" -u "$DB_USER" --single-transaction --routines --triggers \
  --no-tablespaces "$DB_NAME" | gzip >"$BK"
[ -s "$BK" ] || { echo "Sao lưu thất bại, dừng." >&2; exit 1; }
echo "Đã sao lưu ($(du -h "$BK" | cut -f1)). Khôi phục: gunzip -c $BK | mysql -u $DB_USER $DB_NAME"

if [ "$ASSUME_YES" != 1 ]; then
  read -r -p "Gõ XOA để xóa dữ liệu nghiệp vụ trong '$DB_NAME': " ans
  [ "$ans" = "XOA" ] || { echo "Đã hủy, không xóa gì."; exit 0; }
fi

SQL="SET FOREIGN_KEY_CHECKS=0;"
for t in "${TABLES[@]}"; do SQL+=" TRUNCATE TABLE \`$t\`;"; done
SQL+=" SET FOREIGN_KEY_CHECKS=1;"
"${MYSQL[@]}" -e "$SQL"

echo "Đã xóa. Còn lại:"
for t in "${TABLES[@]}"; do
  printf '  %-22s %8s dòng\n' "$t" "$("${MYSQL[@]}" -N -e "SELECT COUNT(*) FROM \`$t\`")"
done
echo "Ảnh chấm công cũ trong thư mục lưu file (STORAGE_DIR) không bị xóa; có thể xóa tay nếu cần."
echo "Nên khởi động lại worker/api: pm2 reload ecosystem.config.cjs"

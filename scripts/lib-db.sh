# Dùng chung cho backup.sh / restore.sh: nạp .env, tách DATABASE_URL, hàm tiện ích. Chỉ để `source`.
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"
[ -f .env ] || { echo "Không thấy .env" >&2; exit 1; }
set -a; . ./.env; set +a
: "${DATABASE_URL:?Thiếu DATABASE_URL trong .env}"

# Tách DATABASE_URL bằng node để xử lý ký tự đặc biệt trong mật khẩu. Mật khẩu chuyển qua MYSQL_PWD, không lên dòng lệnh.
eval "$(node -e '
const u = new URL(process.env.DATABASE_URL);
const q = (s) => "\x27" + String(s).replace(/\x27/g, "\x27\\\x27\x27") + "\x27";
console.log("DB_USER=" + q(decodeURIComponent(u.username)));
console.log("export MYSQL_PWD=" + q(decodeURIComponent(u.password)));
console.log("DB_HOST=" + q(u.hostname || "localhost"));
console.log("DB_PORT=" + q(u.port || "3306"));
console.log("DB_NAME=" + q(u.pathname.replace(/^\//, "")));
')"

BACKUP_DIR="${BACKUP_DIR:-$ROOT/data/backups}"
BACKUP_KEEP_DAYS="${BACKUP_KEEP_DAYS:-14}"
# STORAGE_DIR tương đối được tính từ apps/api (nơi API chạy).
case "${STORAGE_DIR:-./data/storage}" in
  /*) FILES_DIR="${STORAGE_DIR:-./data/storage}" ;;
  *) FILES_DIR="$ROOT/apps/api/${STORAGE_DIR:-./data/storage}" ;;
esac

sha256_of() { if command -v sha256sum >/dev/null 2>&1; then sha256sum "$1" | cut -d' ' -f1; else shasum -a 256 "$1" | cut -d' ' -f1; fi; }
size_of() { wc -c < "$1" | tr -d ' '; }

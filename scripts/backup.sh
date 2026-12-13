#!/usr/bin/env bash
# Sao lưu BVSV: mysqldump (nhất quán, không khóa bảng) + ảnh trên đĩa (nếu STORAGE_DRIVER=local).
#
#   bash scripts/backup.sh                  # tag "scheduled"
#   bash scripts/backup.sh --tag pre-update # tag tùy ý [a-z0-9-]
#
# Kết quả trong $BACKUP_DIR (mặc định data/backups):
#   bvsv-YYYYMMDD-HHMMSS-<tag>.sql.gz           bản dump DB
#   bvsv-YYYYMMDD-HHMMSS-<tag>.files.tar.gz     ảnh chấm công/hồ sơ (chỉ khi driver local)
#   bvsv-YYYYMMDD-HHMMSS-<tag>.manifest.json    kết quả (ok/failed), kích thước, SHA-256; màn "Sao lưu dữ liệu" đọc file này
# Biến tùy chọn trong .env: BACKUP_DIR, BACKUP_KEEP_DAYS (14), BACKUP_MIRROR_DIR (chép thêm sang đĩa/NAS khác).
# Biến BACKUP_S3_* (tùy chọn): đẩy bản sao lưu lên S3-compatible, xem docs/ops/sao-luu-s3.md.
# Dùng s3 cho ảnh thì ảnh nằm ở bucket: bật versioning/replication ở nhà cung cấp, script chỉ lưu DB.
set -euo pipefail
source "$(dirname "${BASH_SOURCE[0]}")/lib-db.sh"

TAG=scheduled
while [ $# -gt 0 ]; do
  case "$1" in
    --tag) TAG="${2:-}"; shift 2 ;;
    *) echo "Tham số không hợp lệ: $1" >&2; exit 2 ;;
  esac
done
[[ "$TAG" =~ ^[a-z0-9-]{1,32}$ ]] || { echo "Tag chỉ gồm a-z 0-9 và dấu gạch ngang (tối đa 32)" >&2; exit 2; }

mkdir -p "$BACKUP_DIR"
LOCK="$BACKUP_DIR/.lock"
if ! mkdir "$LOCK" 2>/dev/null; then
  OLD="$(cat "$LOCK/pid" 2>/dev/null || true)"
  if [ -n "$OLD" ] && kill -0 "$OLD" 2>/dev/null; then echo "Đang có lượt sao lưu khác chạy (pid $OLD)" >&2; exit 3; fi
  rm -rf "$LOCK"; mkdir "$LOCK"
fi
echo $$ > "$LOCK/pid"

NAME="bvsv-$(date +%Y%m%d-%H%M%S)-$TAG"
STARTED="$(date -u +%Y-%m-%dT%H:%M:%S.000Z)"
START_S="$(date +%s)"
DB_FILE=""; FILES_FILE=""; MIRRORED=false; ERROR=""

write_manifest() {
  local status="$1"
  export M_NAME="$NAME" M_TAG="$TAG" M_STATUS="$status" M_STARTED="$STARTED" M_ERROR="$ERROR" M_MIRRORED="$MIRRORED"
  export M_DURATION="$(( $(date +%s) - START_S ))" M_FINISHED="$(date -u +%Y-%m-%dT%H:%M:%S.000Z)"
  export M_DB="$DB_FILE" M_FILES="$FILES_FILE" M_DIR="$BACKUP_DIR"
  export M_DB_SHA="" M_DB_SIZE="" M_FILES_SHA="" M_FILES_SIZE=""
  [ -n "$DB_FILE" ] && { M_DB_SHA="$(sha256_of "$BACKUP_DIR/$DB_FILE")"; M_DB_SIZE="$(size_of "$BACKUP_DIR/$DB_FILE")"; }
  [ -n "$FILES_FILE" ] && { M_FILES_SHA="$(sha256_of "$BACKUP_DIR/$FILES_FILE")"; M_FILES_SIZE="$(size_of "$BACKUP_DIR/$FILES_FILE")"; }
  node -e '
const e = process.env, n = (v) => (v === "" ? null : Number(v)), s = (v) => (v === "" ? null : v);
require("fs").writeFileSync(e.M_DIR + "/" + e.M_NAME + ".manifest.json", JSON.stringify({
  name: e.M_NAME, tag: e.M_TAG, status: e.M_STATUS, startedAt: e.M_STARTED, finishedAt: e.M_FINISHED,
  durationSec: Number(e.M_DURATION), dbFile: s(e.M_DB), dbBytes: n(e.M_DB_SIZE), dbSha256: s(e.M_DB_SHA),
  filesFile: s(e.M_FILES), filesBytes: n(e.M_FILES_SIZE), filesSha256: s(e.M_FILES_SHA),
  mirrored: e.M_MIRRORED === "true", error: s(e.M_ERROR),
}, null, 2) + "\n");
'
}

finish() {
  local code=$?
  rm -rf "$LOCK"
  if [ $code -ne 0 ]; then
    [ -n "$ERROR" ] || ERROR="Lỗi không rõ (mã $code)"
    rm -f "$BACKUP_DIR/$NAME".sql.gz.tmp "$BACKUP_DIR/$NAME".files.tar.gz.tmp
    write_manifest failed || true
    echo "SAO LƯU THẤT BẠI: $ERROR" >&2
  fi
}
trap finish EXIT

command -v mysqldump >/dev/null 2>&1 || { ERROR="Chưa cài mysqldump"; exit 1; }
DUMP_OPTS=(--single-transaction --routines --triggers --events --no-tablespaces --default-character-set=utf8mb4)
mysqldump --help 2>/dev/null | grep -q -- '--set-gtid-purged' && DUMP_OPTS+=(--set-gtid-purged=OFF)

echo "Dump $DB_NAME @ $DB_HOST:$DB_PORT ..."
ERROR="mysqldump lỗi"
mysqldump -h "$DB_HOST" -P "$DB_PORT" -u "$DB_USER" "${DUMP_OPTS[@]}" "$DB_NAME" | gzip -c > "$BACKUP_DIR/$NAME.sql.gz.tmp"
mv "$BACKUP_DIR/$NAME.sql.gz.tmp" "$BACKUP_DIR/$NAME.sql.gz"
DB_FILE="$NAME.sql.gz"
gzip -t "$BACKUP_DIR/$DB_FILE" || { ERROR="File dump hỏng sau khi nén"; exit 1; }

if [ "${STORAGE_DRIVER:-local}" = local ] && [ -d "$FILES_DIR" ]; then
  echo "Nén ảnh từ $FILES_DIR ..."
  ERROR="Nén thư mục ảnh lỗi"
  tar -czf "$BACKUP_DIR/$NAME.files.tar.gz.tmp" -C "$FILES_DIR" .
  mv "$BACKUP_DIR/$NAME.files.tar.gz.tmp" "$BACKUP_DIR/$NAME.files.tar.gz"
  FILES_FILE="$NAME.files.tar.gz"
fi

# Dọn bản cũ hơn BACKUP_KEEP_DAYS, nhưng luôn giữ 3 bản mới nhất ($1 = thư mục).
prune() {
  local dir="$1" i=0 m base
  for m in $(ls -1 "$dir"/bvsv-*.manifest.json 2>/dev/null | sort -r); do
    i=$((i + 1)); [ "$i" -le 3 ] && continue
    if [ -n "$(find "$m" -mtime +"$BACKUP_KEEP_DAYS" 2>/dev/null)" ]; then
      base="${m%.manifest.json}"; rm -f "$base".sql.gz "$base".files.tar.gz "$m"
    fi
  done
}

ERROR=""
write_manifest ok
if [ -n "${BACKUP_MIRROR_DIR:-}" ]; then
  # Chép sang đĩa khác lỗi thì bản chính vẫn hợp lệ: ghi cảnh báo trong manifest, không đánh thất bại.
  if mkdir -p "$BACKUP_MIRROR_DIR" && cp "$BACKUP_DIR/$NAME".* "$BACKUP_MIRROR_DIR"/; then
    MIRRORED=true
    write_manifest ok
    cp "$BACKUP_DIR/$NAME.manifest.json" "$BACKUP_MIRROR_DIR"/
    prune "$BACKUP_MIRROR_DIR"
  else
    ERROR="Đã sao lưu nhưng chép sang BACKUP_MIRROR_DIR lỗi"
    write_manifest ok
  fi
fi
prune "$BACKUP_DIR"
# Đẩy lên S3 (nếu BACKUP_S3_ENABLED=1). Lỗi chỉ ghi vào manifest/log, bản cục bộ vẫn hợp lệ.
node "$ROOT/scripts/backup-upload.mjs" "$NAME" || echo "Cảnh báo: bước đẩy S3 thoát bất thường" >&2
echo "OK: $BACKUP_DIR/$NAME ($(size_of "$BACKUP_DIR/$DB_FILE") byte DB${FILES_FILE:+, có ảnh})"

#!/usr/bin/env bash
# Đổi mã mục tiêu (sites.code) sang dạng MT<số>: mã đã là MT<số> giữ nguyên, chỉ đổi mã khác dạng đó.
# Mã mới đánh liên tiếp từ (số MT lớn nhất hiện có + 1), xếp theo đơn vị quản lý (CN8/CN9...) rồi nhóm chi nhánh
# của khách (group_name) rồi tên, nên mục tiêu cùng chi nhánh có số liền nhau.
#
#   bash scripts/renumber-site-codes.sh            # dry-run: ghi bảng cũ -> mới vào private-data/, không đổi DB
#   bash scripts/renumber-site-codes.sh --commit   # sao lưu DB (scripts/backup.sh) rồi đổi mã trong 1 transaction
#
# Các bảng khác tham chiếu mục tiêu bằng id, không dùng mã, nên đổi mã không ảnh hưởng dữ liệu liên quan.
# Lưu ý: seed-legacy.sh/importer khớp mục tiêu theo mã cũ; chạy lại chúng sau khi đổi mã sẽ tạo mục tiêu trùng.
set -euo pipefail
source "$(dirname "${BASH_SOURCE[0]}")/lib-db.sh"

COMMIT=0
[ "${1:-}" = "--commit" ] && COMMIT=1
M=(mysql --default-character-set=utf8mb4 -h"$DB_HOST" -P"$DB_PORT" -u"$DB_USER" "$DB_NAME")
OUT="$ROOT/private-data/renumber-site-codes-$(date +%Y%m%d-%H%M%S)$([ $COMMIT = 1 ] && echo -commit || echo -dryrun).tsv"
mkdir -p "$ROOT/private-data"

BUILD='
DROP TEMPORARY TABLE IF EXISTS site_code_map;
CREATE TEMPORARY TABLE site_code_map (id CHAR(36) PRIMARY KEY, old_code VARCHAR(32), new_code VARCHAR(32), grp VARCHAR(191), org VARCHAR(32));
SET @base = (SELECT COALESCE(MAX(CAST(SUBSTRING(code,3) AS UNSIGNED)),0) FROM sites WHERE code REGEXP "^MT[0-9]+$");
INSERT INTO site_code_map
SELECT x.id, x.code, CONCAT("MT", CAST(@base + ROW_NUMBER() OVER (ORDER BY x.org, x.grp IS NULL, x.grp, x.name, x.code) AS UNSIGNED)), x.grp, x.org
FROM (SELECT s.id, s.code, s.name, s.group_name AS grp, o.code AS org
      FROM sites s JOIN org_units o ON o.id = s.org_unit_id
      WHERE s.code NOT REGEXP "^MT[0-9]+$") x;
'
CHECK='
SELECT IF(COUNT(*)=0,"OK: không trùng mã","LỖI: trùng mã") AS kiem_tra FROM site_code_map m JOIN sites s ON s.code = m.new_code;
'

{ echo "$BUILD"; echo "$CHECK";
  echo "SELECT old_code, new_code, org, COALESCE(grp,\"\") grp, (SELECT name FROM sites WHERE id=m.id) name FROM site_code_map m ORDER BY CAST(SUBSTRING(new_code,3) AS UNSIGNED);"; } | "${M[@]}" > "$OUT"
echo "Bảng cũ -> mới: $OUT"
grep -c . "$OUT" | xargs echo "Số dòng (gồm 2 dòng tiêu đề):"
head -2 "$OUT"

if [ $COMMIT = 0 ]; then echo "Dry-run: chưa đổi gì. Chạy lại với --commit sau khi duyệt."; exit 0; fi

grep -q "^OK" "$OUT" || { echo "Trùng mã, dừng." >&2; exit 1; }
bash scripts/backup.sh --tag pre-renumber-sites
{ echo "START TRANSACTION;"; echo "$BUILD";
  echo "UPDATE sites s JOIN site_code_map m ON m.id = s.id SET s.code = m.new_code;"
  echo "SELECT COUNT(*) AS da_doi FROM site_code_map;"
  echo "COMMIT;"; } | "${M[@]}"
echo "Xong. Khôi phục mã cũ: dùng cột old_code trong $OUT."

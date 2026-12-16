#!/usr/bin/env bash
# Đổi mã mục tiêu (sites.code) sang luật [mã ngắn đơn vị]-[mã ngắn nhóm khách 3 chữ cái]-[số chi nhánh khách 3 số]-[số thứ tự 2 số],
# ví dụ CN08-VTB-027-01. Mã đã đúng luật (đúng tiền tố của mục tiêu đó) giữ nguyên; số thứ tự mới tiếp sau số lớn nhất
# trong cùng tiền tố; mã cũ đã theo tiền tố giữ thứ tự số cũ, còn lại xếp theo nhóm chi nhánh khách rồi tên.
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
CREATE TEMPORARY TABLE site_code_map (id CHAR(36) PRIMARY KEY, old_code VARCHAR(32), new_code VARCHAR(32), prefix VARCHAR(32));
INSERT INTO site_code_map
WITH sp AS (
  SELECT s.id, s.code AS old_code, s.name, s.group_name,
         CONCAT(COALESCE(o.short_code, o.code), "-", COALESCE(g.short_code, "KHL"), "-",
                IF(c.code REGEXP "-[0-9]{3}$", RIGHT(c.code, 3), "001")) AS prefix
  FROM sites s
  JOIN org_units o ON o.id = s.org_unit_id
  JOIN customers c ON c.id = s.customer_id
  LEFT JOIN customer_groups g ON g.id = c.group_id
), ok AS (
  SELECT * FROM sp
  WHERE CHAR_LENGTH(old_code) = CHAR_LENGTH(prefix) + 3 AND LEFT(old_code, CHAR_LENGTH(prefix) + 1) = CONCAT(prefix, "-")
    AND old_code REGEXP "-[0-9]{2}$"
), base AS (
  SELECT prefix, MAX(CAST(RIGHT(old_code, 2) AS UNSIGNED)) AS b FROM ok GROUP BY prefix
)
SELECT t.id, t.old_code,
       CONCAT(t.prefix, "-", LPAD(COALESCE(b.b, 0) + ROW_NUMBER() OVER (PARTITION BY t.prefix ORDER BY NOT (LEFT(t.old_code, CHAR_LENGTH(t.prefix) + 1) = CONCAT(t.prefix, "-") AND SUBSTRING(t.old_code, CHAR_LENGTH(t.prefix) + 2) REGEXP "^[0-9]+$"), IF(LEFT(t.old_code, CHAR_LENGTH(t.prefix) + 1) = CONCAT(t.prefix, "-") AND SUBSTRING(t.old_code, CHAR_LENGTH(t.prefix) + 2) REGEXP "^[0-9]+$", CAST(SUBSTRING(t.old_code, CHAR_LENGTH(t.prefix) + 2) AS UNSIGNED), 0), t.group_name IS NULL, t.group_name, t.name, t.old_code), 2, "0")),
       t.prefix
FROM sp t LEFT JOIN base b ON b.prefix = t.prefix
WHERE t.id NOT IN (SELECT id FROM ok);
'
CHECK='
SELECT IF(COUNT(*)=0,"OK: không trùng mã","LỖI: trùng mã") AS kiem_tra
FROM site_code_map m JOIN sites s ON s.code = m.new_code AND s.id <> m.id;
SELECT IF(COUNT(*)=COUNT(DISTINCT new_code),"OK: mã mới không lặp","LỖI: mã mới lặp") FROM site_code_map;
'

{ echo "$BUILD"; echo "$CHECK";
  echo "SELECT IF(MAX(CAST(RIGHT(new_code,2) AS UNSIGNED))>=99,\"CẢNH BÁO: có tiền tố vượt 99 mục tiêu\",\"OK: không tiền tố nào vượt 99\") FROM site_code_map;"; echo "SELECT old_code, new_code, prefix, (SELECT name FROM sites WHERE id=m.id) name FROM site_code_map m ORDER BY new_code;"; } | "${M[@]}" > "$OUT"
echo "Bảng cũ -> mới: $OUT"
head -7 "$OUT"
awk -F'\t' 'NR>7{n[$3]++} END{for(k in n) print n[k], k}' "$OUT" | sort -k2 | head -80

if [ $COMMIT = 0 ]; then echo "Dry-run: chưa đổi gì. Chạy lại với --commit sau khi duyệt."; exit 0; fi

grep -q "^LỖI" "$OUT" && { echo "Trùng mã, dừng." >&2; exit 1; }
bash scripts/backup.sh --tag pre-renumber-sites
{ echo "START TRANSACTION;"; echo "$BUILD";
  echo "UPDATE sites s JOIN site_code_map m ON m.id = s.id SET s.code = m.new_code;"
  echo "SELECT COUNT(*) AS da_doi FROM site_code_map;"
  echo "COMMIT;"; } | "${M[@]}"
echo "Xong. Khôi phục mã cũ: dùng cột old_code trong $OUT."

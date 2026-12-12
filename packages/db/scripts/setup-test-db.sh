#!/usr/bin/env bash
# Dựng DB thử trên MariaDB cục bộ (chỉ để chạy test tích hợp; môi trường thật dùng MySQL 8.4 + prisma migrate deploy).
# Dùng: scripts/setup-test-db.sh [tên_db]   (cần client `mariadb`/`mysql` kết nối được bằng socket/root)
set -euo pipefail
DB="${1:-bvsv_test}"
CLI="$(command -v mariadb || command -v mysql)"
"$CLI" -e "DROP DATABASE IF EXISTS \`$DB\`; CREATE DATABASE \`$DB\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;"
for f in "$(dirname "$0")"/../prisma/migrations/*/migration.sql; do
  sed 's/utf8mb4_0900_ai_ci/utf8mb4_unicode_ci/g' "$f" | perl -0pe 's/(CREATE TRIGGER[^;]*?\nIF .*?END IF;)/DELIMITER \$\$\n$1\$\$\nDELIMITER ;/gs' | "$CLI" "$DB"
done
echo "DB $DB ready (collation utf8mb4_unicode_ci, chỉ để thử)"

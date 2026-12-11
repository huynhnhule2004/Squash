#!/bin/sh
# Khôi phục một bản backup vào DB đích.  CẢNH BÁO: xoá dữ liệu hiện có của DB đích.
# Dùng: deploy/scripts/restore.sh <file.dump> <postgres-url-đích>
# Ví dụ thử khôi phục vào DB tạm (skill release — "Backup → khôi phục thử"):
#   deploy/scripts/restore.sh backups/squash-20261108-000000.dump postgresql://squash:...@localhost:5433/squash_restore
set -eu
[ $# -eq 2 ] || { echo "Dùng: $0 <file.dump> <postgres-url-đích>" >&2; exit 2; }
pg_restore --clean --if-exists --no-owner --dbname="$2" "$1"
# không in mật khẩu trong URL ra log
echo "[restore] OK $1 → $(printf '%s' "$2" | sed -E 's#(://[^:/@]*):[^@]*@#\1:***@#')"

#!/bin/sh
# Chạy trong container "backup": pg_dump mỗi 24h vào /backups, giữ $KEEP bản mới nhất.
set -eu
KEEP="${KEEP:-14}"
mkdir -p /backups
while true; do
  ts=$(date -u +%Y%m%d-%H%M%S)
  file="/backups/squash-$ts.dump"
  if pg_dump --format=custom --no-owner --file="$file.tmp"; then
    mv "$file.tmp" "$file"
    echo "[backup] OK $file"
  else
    rm -f "$file.tmp"
    echo "[backup] LỖI pg_dump" >&2
  fi
  ls -1t /backups/squash-*.dump 2>/dev/null | tail -n +$((KEEP + 1)) | xargs -r rm -f
  sleep 86400
done

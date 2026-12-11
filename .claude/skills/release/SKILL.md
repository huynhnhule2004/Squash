---
name: release
description: Đưa Squash lên staging/production — kiểm tra trước deploy, prisma migrate deploy, biến môi trường, smoke test sau deploy, cổng UAT do người thật duyệt (docs/UAT.md), backup/khôi phục và rollback. Dùng ở GĐ6, khi deploy bản mới, hoặc khi người dùng hỏi "đưa lên được chưa".
---

# Phát hành

Nơi deploy theo D9 trong `docs/DECISIONS.md`. **D9 còn `Mở` → dừng, hỏi người dùng trước** (skill `spec-update`), vì nó quyết định chỗ lưu ảnh, cách upload, file tạm import.

## Hai môi trường
| | Staging | Production |
|---|---|---|
| Mục đích | UAT, thử migration | Dùng thật |
| DB | Riêng, có thể xoá | Riêng, **có backup hằng ngày** |
| Storage | Bucket/thư mục riêng | Bucket/thư mục riêng |
| Google OAuth | Redirect URI domain staging | Redirect URI domain thật |
| Ai deploy | AI được phép khi người dùng yêu cầu | **Chỉ khi người dùng xác nhận rõ ràng từng lần** |

## Trước deploy (bắt buộc, trên đúng commit sẽ deploy)
```bash
git status                       # sạch, không file chưa commit
npm ci
npm run typecheck && npm run lint && npm run i18n:check
npm test
npx playwright test
npm run build
npx prisma migrate status        # biết migration nào sẽ chạy
```
Có migration xoá/đổi cột → đọc lại SQL, báo người dùng trước (có thể mất dữ liệu).

## Biến môi trường cần có
`DATABASE_URL`, `AUTH_SECRET` (khác dev, `npx auth secret`), `AUTH_URL` (domain thật), `AUTH_TRUST_HOST`, `AUTH_GOOGLE_ID`, `AUTH_GOOGLE_SECRET`, `AUTH_PASSWORD_ENABLED`, `STORAGE_DRIVER=s3`, `S3_ENDPOINT`, `S3_BUCKET`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY`, `S3_REGION`. Đối chiếu với `.env.example`; thiếu biến → app phải báo lỗi rõ lúc khởi động (validate env bằng zod ở `src/lib/env.ts`), không chạy sai âm thầm.
AI **không** tự đọc/ghi bí mật production — người dùng nhập vào nền tảng deploy.

## Deploy
1. `npx prisma migrate deploy` lên DB đích (không bao giờ `migrate dev` / `db push` trên staging/prod).
2. Deploy app theo nền tảng D9 (ghi lệnh cụ thể vào phần "Nền tảng" dưới khi D9 chốt).
3. Ghi commit hash + thời gian vào nhật ký PROGRESS.md.

## Smoke test sau deploy (AI tự chạy bằng Playwright MCP trên URL thật)
- `/login` trả 200, nút Google hiện.
- Đăng nhập tài khoản kiểm thử → tạo dự án tạm → log 1 bug có ảnh → ảnh xem được (storage thật hoạt động) → tìm thấy bug → export xlsx tải được → xoá dự án tạm (archive).
- Không lỗi đỏ trong console; `/api/files/:id` của người khác → 404.
Lỗi bất kỳ → rollback, báo người dùng.

## Cổng UAT (người thật)
- Chỉ sau khi staging qua smoke test: báo người dùng URL staging + đưa `docs/UAT.md`.
- Lỗi UAT người dùng báo về → sửa theo skill `feature`/`testing` (thêm test tái hiện lỗi trước khi sửa) → deploy staging lại → ghi vòng mới vào bảng ký duyệt UAT.
- **Production chỉ khi bảng ký duyệt trong `docs/UAT.md` có dòng "Đạt" của người dùng.** AI không tự điền dòng này.

## Backup & khôi phục
- Production: backup DB tự động hằng ngày (tính năng của nhà cung cấp Postgres, hoặc `pg_dump` theo cron nếu VPS) + giữ ≥ 7 bản. Storage: bật versioning hoặc sao lưu bucket.
- Trước UAT: thử khôi phục 1 bản backup vào DB tạm, mở app trỏ vào đó, thấy dữ liệu — ghi kết quả vào PROGRESS.md.

## Rollback
- App: deploy lại commit trước.
- DB: migration của Prisma không có down → mọi migration phải **tương thích ngược** với bản app trước (thêm cột nullable trước, xoá cột ở bản sau). Không được thì backup ngay trước deploy và khôi phục khi rollback.

## Nền tảng (điền khi D9 chốt)
- _Vercel + Neon/Supabase + R2_: upload qua presigned URL, file import vào storage, không dùng đĩa; `prisma migrate deploy` trong build command.
- _VPS / server công ty (Docker)_: `Dockerfile` multi-stage (`output: 'standalone'`), `docker-compose.prod.yml` (app + Postgres + MinIO hoặc R2), reverse proxy HTTPS (Caddy), `pg_dump` cron.

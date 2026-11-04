---
name: db-change
description: Thay đổi Prisma schema, tạo migration (kể cả SQL thô cho unaccent/pg_trgm/GIN index), cập nhật seed của Squash một cách an toàn. Dùng khi thêm/sửa model, cột, index, enum hoặc dữ liệu seed.
---

# Đổi database

## Nguyên tắc
- Trường tuỳ biến của template **không** thành cột — nằm trong `Issue.values` (JSONB). Chỉ thêm cột cho trường hệ thống hoặc dữ liệu phục vụ truy vấn (vd `importBatchId` – D1).
- Migration đã commit là bất biến. Muốn sửa → tạo migration mới.
- Không bao giờ `prisma db push` (lệch lịch sử migration). Không `migrate reset` khi chưa hỏi người dùng nếu DB có dữ liệu thật.

## Quy trình
1. Sửa `prisma/schema.prisma`:
   - Mọi khoá ngoại có `@relation` hai chiều; con của Project / Issue dùng `onDelete: Cascade`.
   - `User` bị tham chiếu bởi reporter/author/actor: **không** cascade (dùng `Restrict`), `assigneeId` dùng `SetNull`.
   - Đặt tên relation khi một model trỏ tới User nhiều lần (`@relation("IssueReporter")`, `@relation("IssueAssignee")`).
   - Index cho mọi cột lọc thường xuyên: `@@index([projectId, statusId])`, `@@index([projectId, createdAt])`, `@@index([projectId, assigneeId])`, `@@index([projectId, reporterId])`.
2. Tạo migration:
   ```bash
   npx prisma migrate dev --name <ten_ngan_snake_case>
   ```
3. Thứ Prisma không biểu diễn được (extension, GIN, trigram) → tạo migration trống rồi viết SQL:
   ```bash
   npx prisma migrate dev --create-only --name search_indexes
   ```
   Nội dung mẫu:
   ```sql
   CREATE EXTENSION IF NOT EXISTS unaccent;
   CREATE EXTENSION IF NOT EXISTS pg_trgm;
   CREATE INDEX IF NOT EXISTS "Issue_searchText_trgm_idx" ON "Issue" USING GIN ("searchText" gin_trgm_ops);
   CREATE INDEX IF NOT EXISTS "Issue_values_gin_idx" ON "Issue" USING GIN ("values" jsonb_path_ops);
   ```
   Rồi `npx prisma migrate dev` để áp.
4. `npx prisma generate` (migrate dev đã làm, nhưng chạy lại nếu typecheck báo thiếu kiểu).
5. Cập nhật `prisma/seed.ts` nếu model mới cần dữ liệu demo. Seed phải **idempotent** (`upsert`), chạy lại không lỗi.
6. Kiểm tra:
   ```bash
   npx prisma migrate status
   npx prisma db seed
   npm run typecheck
   ```

## Kiểu JSON
- `values`, `options`, `mapping`, `Activity.data` là `Json` → luôn parse bằng zod khi đọc ra (không ép kiểu `as`). Đặt schema đọc trong `src/lib/validators/json.ts`.

## Seed
- `prisma/seed.ts`: user `demo@squash.local` / `demo1234` (có `passwordHash`, `locale: 'vi'`), 1 dự án "OVF" từ template A, vài bug mẫu có tiếng Việt có dấu (vd "Tràn chữ ở nút Đăng ký").
- `prisma/seed-perf.ts` (GĐ4): 10.000 bug, chạy bằng `npm run seed:perf`, dùng `createMany` theo lô 1.000, `searchText` tính bằng `normalizeVi()`.

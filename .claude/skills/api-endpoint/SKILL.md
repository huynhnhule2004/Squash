---
name: api-endpoint
description: Tạo hoặc sửa Route Handler dưới src/app/api của Squash theo đúng mẫu (session, zod, gọi service, mã lỗi chuẩn, 404 cho non-member). Dùng khi thêm bất kỳ endpoint nào trong bảng API ở SPEC §6.
---

# Thêm API endpoint

## Đối chiếu SPEC trước
Mở SPEC §6, chép đúng: method, path, quyền, input, output. Nếu cần lệch (vd thêm query `batch` theo D1) → phải có trong DECISIONS.md.

## Mẫu route handler
`src/app/api/projects/[key]/issues/route.ts`:
```ts
import { handler } from '@/lib/api'
import { listIssuesQuery, createIssueInput } from '@/lib/validators/issues'
import * as issues from '@/lib/services/issues'

export const GET = handler(async ({ user, params, searchParams }) => {
  const query = listIssuesQuery.parse(searchParams)        // ZodError → 400 tự động
  return issues.list(user, params.key, query)
})

export const POST = handler(async ({ user, params, json }) => {
  const input = createIssueInput.parse(await json())
  return issues.create(user, params.key, input)            // trả object → 200 JSON
}, { status: 201 })
```

## `src/lib/api.ts` (tạo ở GĐ1 nếu chưa có) phải làm
- Lấy session; không có → 401 `{ error: { code: 'UNAUTHENTICATED', message } }` (trừ khi `{ public: true }`).
- Next 15+: `params` là Promise → `await` trước khi đưa vào handler.
- `searchParams` → object; key lặp (`status=a&status=b`) thành mảng; `f[severity]=High` → `{ f: { severity: ['High'] } }`.
- Bắt lỗi:
  - `ZodError` → 400 `{ error: { code: 'VALIDATION', message, fields: { path: message } } }` — `message`/`fields` dịch theo locale request (D25)
  - `AppError` → status + code của nó
  - Prisma `P2002` (unique) → 409 `CONFLICT`; `P2025` → 404
  - Còn lại → 500, log lỗi server, message chung (không lộ stack).
- Trả file (export, `/api/files/:id`): handler cho phép trả `Response` thô.

## Quyền
- Quyền kiểm tra **trong service**, không trong route (để Server Action dùng lại được).
- Không phải thành viên → 404 (không phải 403). Thành viên nhưng không đủ vai trò → 403.
- Project archive (D10): mọi thao tác ghi → 409 `PROJECT_ARCHIVED`.

## Upload / file
- `POST /api/uploads`: `request.formData()`, kiểm tra mime theo whitelist (png/jpeg/gif/webp/mp4) **và** magic bytes, size ≤ 20MB, cần `projectKey` (D2). Lưu qua `lib/storage`.
- `GET /api/files/:id`: kiểm tra user là thành viên `attachment.projectId`; header `Content-Type`, `Content-Disposition: inline; filename*=UTF-8''...`, `Cache-Control: private`.

## Test bắt buộc cho mỗi endpoint
Integration test gọi service (nhanh hơn gọi HTTP) cho: ca đúng, non-member → NotFound, member làm việc của Owner → Forbidden (nếu áp dụng), input sai → ZodError. Xem skill `testing`.

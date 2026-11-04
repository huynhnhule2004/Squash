---
name: testing
description: Viết và chạy test cho Squash — Vitest unit (lib thuần), Vitest integration với Postgres thật (services, quyền), Playwright E2E (luồng chính). Dùng khi thêm test, sửa test hỏng, hoặc dựng hạ tầng test ở GĐ1.
---

# Test

## Ba tầng
| Tầng | Thư mục | Dùng cho | DB |
|---|---|---|---|
| Unit | `tests/unit/` | `lib/fields`, `lib/search`, `lib/excel/suggest`, helper thuần | Không |
| Integration | `tests/integration/` | `lib/services/*` — nghiệp vụ, quyền, transaction, searchText | Postgres thật, DB riêng `squash_test` |
| E2E | `tests/e2e/` | Luồng "Xong khi" + luồng GĐ6 (tạo dự án → log bug → tìm → export) | DB test, app chạy `next build && next start` hoặc dev |

**Không mock Prisma** — integration chạy với Postgres thật để bắt lỗi SQL/JSONB/transaction.

## Hạ tầng (dựng ở GĐ1)
- `vitest.config.ts`: 2 project `unit` (environment node) và `integration` (`globalSetup` chạy `prisma migrate deploy` lên `DATABASE_URL_TEST`, `fileParallelism: false`).
- `tests/integration/helpers.ts`:
  - `resetDb()` — `TRUNCATE ... RESTART IDENTITY CASCADE` mọi bảng (lấy danh sách từ `pg_tables`, trừ `_prisma_migrations`), gọi ở `beforeEach`.
  - Factory: `makeUser()`, `makeProject(owner, { template: 'web-qa' })`, `makeIssue(actor, project, values)`, `addMember(project, user, role)`.
- `package.json` scripts:
  ```json
  "test": "vitest run --project unit --project integration",
  "test:unit": "vitest run --project unit",
  "test:int": "vitest run --project integration",
  "test:e2e": "playwright test",
  "typecheck": "tsc --noEmit"
  ```
- `playwright.config.ts`: `webServer` chạy app với `.env.test`, `baseURL` localhost:3000, project chromium, `trace: 'retain-on-failure'`. Fixture `loggedInPage` đăng nhập qua UI một lần rồi lưu `storageState`.

## Viết test service — mẫu
```ts
describe('issues.create', () => {
  beforeEach(resetDb)

  it('tăng số thứ tự OVF-1, OVF-2', async () => {
    const owner = await makeUser()
    const p = await makeProject(owner, { key: 'OVF', template: 'web-qa' })
    const a = await issues.create(owner, 'OVF', validInput(p))
    const b = await issues.create(owner, 'OVF', validInput(p))
    expect([a.number, b.number]).toEqual([1, 2])
  })

  it('người ngoài dự án nhận NotFound', async () => {
    const owner = await makeUser(); const stranger = await makeUser()
    await makeProject(owner, { key: 'OVF' })
    await expect(issues.create(stranger, 'OVF', {...})).rejects.toMatchObject({ code: 'NOT_FOUND' })
  })
})
```
Ca bắt buộc cho mỗi service ghi dữ liệu: đúng · non-member → NOT_FOUND · thiếu vai trò → FORBIDDEN · input sai/required thiếu · Activity được ghi · `searchText` được cập nhật (nếu chạm Issue).

## Concurrency
Tạo bug song song: `Promise.all` 20 lần `issues.create` → số thứ tự 1..20 không trùng, không thủng.

## E2E
- Selector theo vai trò / nhãn (`getByRole('button', { name: 'Log bug' })`), không theo class. Mặc định chạy `vi`; thêm 1 lượt luồng chính với cookie `NEXT_LOCALE=en`.
- Đăng nhập Google không E2E được — E2E dùng user mật khẩu (skill `auth`).
- Dán ảnh clipboard: dùng `page.evaluate` tạo `DataTransfer` + `ClipboardEvent('paste')` với một `File` PNG nhỏ.
- Mỗi test tự tạo dữ liệu (user/dự án mới qua API hoặc helper), không phụ thuộc thứ tự.

## Khi test hỏng
1. Đọc lỗi thật, chạy lại riêng test đó (`npx vitest run path -t "tên"`).
2. Sửa code nếu code sai. Chỉ sửa test nếu test sai so với SPEC — ghi lý do trong commit.
3. Không `skip` / `only` khi commit. Không nới assertion cho xanh.

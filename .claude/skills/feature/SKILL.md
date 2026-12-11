---
name: feature
description: Làm một lát cắt tính năng xuyên lớp của Squash theo đúng thứ tự schema → service → API → UI → test, đúng kiến trúc lib/services. Dùng cho bất kỳ tính năng nào trong SPEC §4 (vd "mời thành viên", "comment", "đổi trạng thái hàng loạt").
---

# Làm một lát cắt tính năng

## 0. Xác định phạm vi
- Trích đúng gạch đầu dòng SPEC §4.x + dòng API §6 + route §5 + quyết định DECISIONS liên quan. Viết ra 3–8 tiêu chí chấp nhận cụ thể (kiểm tra được).
- Ai được làm (Owner / Member / người tạo)? Ghi rõ — đây là thứ hay sai nhất.

## 0b. Tra tài liệu
Dùng MCP `context7` cho mọi API thư viện chưa chắc (đặc biệt Auth.js v5, Next.js App Router mới, next-intl, Prisma). Không đoán chữ ký hàm.

## 1. Dữ liệu
Cần đổi schema? → skill `db-change`. Không đổi thì bỏ qua.

## 2. Service (`src/lib/services/<domain>.ts`)
- Chữ ký: `async function doThing(actor: SessionUser, input: DoThingInput): Promise<Result>`.
- Dòng đầu: kiểm tra quyền qua `requireMember(actor, projectKey)` / `requireOwner(...)` (trả project). Không phải thành viên → `AppError.notFound()`.
- Input đã được zod parse ở route, nhưng service vẫn nhận kiểu đã parse (`z.infer`), không nhận `unknown`.
- Ghi nhiều bảng → `prisma.$transaction`. Tạo bug: tăng `issueCounter` trong transaction (`update ... { issueCounter: { increment: 1 } }` rồi dùng giá trị trả về).
- Thay đổi trên Issue → ghi `Activity` tương ứng (CREATED / FIELD_CHANGED / STATUS_CHANGED / ASSIGNED / COMMENTED / IMPORTED) và cập nhật `searchText` (skill `search-vi`).
- Lỗi nghiệp vụ → `AppError` với code rõ (`VALIDATION`, `CONFLICT`, `FORBIDDEN`, `NOT_FOUND`), `messageKey` i18n (skill `i18n`, D25) — không viết câu thông báo thẳng.

## 3. API
Skill `api-endpoint`. Path / method / quyền phải khớp bảng SPEC §6.

## 4. UI
Skill `ui-screen`.

## 5. Test
Skill `testing`. Tối thiểu:
- Unit cho hàm thuần mới (lib/fields, normalize, gợi ý map…).
- Integration cho service: 1 ca đúng + 1 ca sai quyền (non-member → NotFound) + ca biên từ tiêu chí chấp nhận.
- E2E chỉ khi lát cắt là luồng chính của "Xong khi".

## 6. Tự kiểm
```bash
npm run typecheck && npm run lint && npm test
```
Rồi mở trình duyệt kiểm tra tiêu chí chấp nhận (skill `verify`, phần trình duyệt). Báo tiêu chí nào đạt / chưa.

## Checklist trước khi coi là xong
- [ ] Không có logic nghiệp vụ trong `app/`.
- [ ] Mọi endpoint mới có kiểm tra quyền ở server + test non-member.
- [ ] Mọi chuỗi hiển thị qua next-intl, có key ở cả vi.json và en.json; có trạng thái loading / lỗi / trống.
- [ ] Không `switch (field.type)` ngoài registry.
- [ ] Không `any`, không `@ts-ignore` (trừ khi có comment lý do).

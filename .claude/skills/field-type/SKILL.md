---
name: field-type
description: Làm việc với hệ thống trường tuỳ biến của Squash — field registry, zod động từ template, key slug, lưu/đọc Issue.values, hiển thị/nhập/lọc/export/import theo FieldType. Dùng khi thêm/sửa FieldType, sửa build-schema, hoặc bất kỳ code nào cần xử lý giá trị trường tuỳ biến.
---

# Field registry

Mọi hành vi theo kiểu trường nằm ở `src/lib/fields/registry.ts` (server + shared) và `src/components/fields/` (UI). Xem interface `FieldTypeDef` trong `docs/ARCHITECTURE.md`. **Cấm** `switch (field.type)` ở chỗ khác.

## Quy tắc giá trị (SPEC §3)
| Type | Kiểu trong `values` | Rỗng |
|---|---|---|
| TEXT, TEXTAREA, URL | `string` (URL phải `http(s)://`) | key vắng mặt |
| NUMBER | `number` | vắng |
| DATE | `"YYYY-MM-DD"` (không đổi múi giờ) | vắng |
| CHECKBOX | `boolean` | `false` |
| SELECT | `string` = `option.value` | vắng |
| MULTISELECT | `string[]` | `[]` / vắng |
| USER | `userId` (phải là thành viên dự án) | vắng |
| IMAGES | `attachmentId[]` (thuộc đúng dự án) | `[]` / vắng |

Chuỗi rỗng `""` được chuẩn hoá thành "vắng" trước khi lưu, để `required` hoạt động đúng.

## Zod động — `src/lib/fields/build-schema.ts`
```ts
buildValuesSchema(fields: TemplateField[], ctx: { memberIds: string[]; mode: 'create' | 'patch' })
```
- Chỉ dùng trường `archivedAt == null`.
- `mode: 'patch'` → mọi key optional, nhưng nếu có mặt và trường required thì không được rỗng.
- Dùng chung client (react-hook-form `zodResolver`) và server. Client không có `memberIds` đầy đủ thì truyền danh sách thành viên đã tải.
- Message lỗi là **key i18n** (D25): `errors.required`, `errors.invalidUrl`, `errors.notInOptions` — dịch ở tầng hiển thị, cùng schema dùng được cả client và server.
- Key lạ (không thuộc template) → loại bỏ (strip), không lỗi. Key của trường đã archive giữ nguyên giá trị cũ khi PATCH.

## Key — `src/lib/fields/key.ts`
- `labelToKey("Mức độ (Severity)") → "muc_do_severity"`: `normalizeVi` → thay ký tự không phải `[a-z0-9]` bằng `_` → gộp `_` → cắt 2 đầu → nếu bắt đầu bằng số thì thêm `f_`.
- Chống trùng trong dự án: thêm `_2`, `_3`…
- Key đặt một lần khi tạo, **không bao giờ đổi**. Key dành riêng (không được dùng): `title`, `status`, `assignee`, `reporter`, `created_at`, `id`, `number`.

## Ràng buộc khi sửa trường (service `fields.ts`)
- Đổi `type`: chỉ khi không có Issue nào có `values ? key` (`SELECT 1 FROM "Issue" WHERE "projectId"=$1 AND "values" ? $2 LIMIT 1`). Có → 409.
- Xoá option SELECT/MULTISELECT đang được dùng → 409 kèm số bug dùng; UI hỏi gộp sang option khác → endpoint nhận `{ mergeOptions: { [oldValue]: newValue } }`, cập nhật `values` trong transaction + ghi Activity.
- Archive = set `archivedAt`; trang chi tiết vẫn hiện giá trị (nhãn "đã lưu trữ").

## Activity khi đổi giá trị
`FIELD_CHANGED` với `data: { field: key, label, from, to }` — câu "đổi X từ A → B" dựng lúc render theo locale; `from/to` là **text hiển thị** của giá trị (`formatText`, vd tên option "Low", tên user) để lịch sử đọc được kể cả khi option bị đổi sau này. Một PATCH đổi 3 trường → 3 Activity.

## Thêm một FieldType mới
1. Thêm vào enum Prisma (skill `db-change`).
2. Thêm def vào registry + input/display/cell ở `components/fields/`.
3. Thêm vào builder (key `fieldTypes.<type>` trong vi.json + en.json).
4. Test unit: zod (hợp lệ / sai / rỗng + required), `formatText`, `fromRaw`, `toSearchText`.

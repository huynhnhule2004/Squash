---
name: i18n
description: Song ngữ Tiếng Việt / English cho giao diện Squash bằng next-intl (không locale trên URL) — thêm/sửa chuỗi trong messages/vi.json + en.json, dịch lỗi zod/API theo mã, định dạng ngày/số theo locale, đổi ngôn ngữ. Dùng mỗi khi thêm hoặc sửa bất kỳ chuỗi nào người dùng nhìn thấy.
---

# Song ngữ vi / en

Quyết định gốc: D21, D24, D25, D26 trong `docs/DECISIONS.md`.

## Cấu trúc
```
messages/
  vi.json        # nguồn chính — viết trước
  en.json        # phải có ĐÚNG cùng bộ key với vi.json
src/i18n/
  config.ts      # locales = ['vi','en'] as const, defaultLocale = 'vi'
  request.ts     # getRequestConfig: chọn locale theo thứ tự D21, nạp messages
  locale.ts      # getUserLocale() / setUserLocale(locale) — server action, ghi cookie + User.locale
```
- `next.config.ts` bọc `createNextIntlPlugin('./src/i18n/request.ts')`.
- **Không** dùng routing theo `[locale]` — route giữ nguyên như SPEC §5.
- Root layout: `<html lang={locale}>`, `NextIntlClientProvider` (chỉ truyền namespace client cần nếu bundle lớn).

## Key
- Nhóm theo màn hình / domain: `common.*`, `auth.*`, `nav.*`, `projects.*`, `members.*`, `template.*`, `statuses.*`, `issues.*`, `list.*`, `search.*`, `import.*`, `export.*`, `errors.*`, `fieldTypes.*`, `activity.*`, `empty.*`.
- Key tiếng Anh, camelCase, mô tả ý nghĩa: `issues.saveAndNew`, không phải `issues.button3`.
- Biến dùng ICU: `"importDone": "Đã nhập {created} bug, bỏ qua {skipped} dòng"` / `"Imported {created} bugs, skipped {skipped} rows"`. Số nhiều tiếng Anh dùng `{count, plural, one {# bug} other {# bugs}}`.
- Từ "bug" giữ nguyên ở cả hai ngôn ngữ. "Log bug" giữ nguyên ở bản vi (người dùng quen dùng).

## Dùng trong code
- Server Component: `const t = await getTranslations('issues')`.
- Client Component: `const t = useTranslations('issues')`.
- Định dạng: `useFormatter()` / `getFormatter()` — `format.dateTime(d, { dateStyle: 'medium' })`, `format.relativeTime(d)`. **Không** hard-code `dd/MM/yyyy` hay `date-fns` locale.
- **Cấm** chuỗi giao diện viết thẳng trong JSX/TS (kể cả `placeholder`, `aria-label`, `title`, toast, `confirm`). Ngoại lệ: tên riêng "Squash", phím tắt "Ctrl+K".

## Không dịch (D24)
Tên dự án, label trường, option, tên trạng thái, nội dung bug, comment — là dữ liệu, hiển thị nguyên văn.
Template mẫu `src/lib/templates/*.json`: nhãn dạng `{ "vi": "...", "en": "..." }`; service tạo dự án chọn theo locale người tạo rồi lưu chuỗi thường vào DB.

## Lỗi (D25)
- Zod: cấu hình error map trả **key i18n** làm message (`errors.required`, `errors.invalidUrl`, `errors.notInOptions`, `errors.minLength` + params). Client: `t(error.message, params)`. Cùng schema chạy được ở server.
- `AppError(code, messageKey, params)`; `lib/api.ts` dịch `messageKey` theo locale của request khi trả JSON `{ error: { code, message, fields } }` — `fields` cũng đã dịch.
- Activity (lịch sử) lưu dữ liệu thô (`type`, `field`, `from`, `to`); câu hiển thị ("đổi Priority từ Low → High" / "changed Priority from Low → High") dựng lúc render bằng key `activity.*`.

## Đổi ngôn ngữ
- `LocaleSwitcher` (Tiếng Việt / English) ở menu tài khoản và góc trang /login, /register.
- Gọi server action `setUserLocale` → ghi cookie `NEXT_LOCALE` (1 năm) + `User.locale` nếu đã đăng nhập → `router.refresh()`.

## Kiểm tra
- Test unit `tests/unit/i18n-keys.test.ts`: `vi.json` và `en.json` có cùng tập key (đệ quy), không giá trị rỗng, biến ICU giống nhau giữa hai bản.
- Script `npm run i18n:check` (cùng logic) — chạy trong `verify`.
- Grep chuỗi tiếng Việt / tiếng Anh viết thẳng trong `src/app` và `src/components` (dấu tiếng Việt trong JSX là dấu hiệu sót): `rg -n "[àáạảãâầấậẩẫăằắặẳẵèéẹẻẽêềếệểễìíịỉĩòóọỏõôồốộổỗơờớợởỡùúụủũưừứựửữỳýỵỷỹđ]" src/app src/components --glob '*.tsx'`.
- E2E: chạy luồng chính một lần với `en` (đặt cookie `NEXT_LOCALE=en`) để chắc không có key thiếu hiển thị dạng `issues.xxx`.

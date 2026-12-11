---
name: ui-screen
description: Xây màn hình hoặc component UI của Squash bằng Next.js App Router + shadcn/ui + Tailwind — song ngữ vi/en (next-intl), dark mode, trạng thái loading/lỗi/trống, form react-hook-form + zod, bảng TanStack, kéo thả dnd-kit. Dùng khi làm bất kỳ route nào trong SPEC §5 hoặc component trong src/components.
---

# Làm màn hình UI

## Trước khi code
- Đọc dòng tương ứng trong SPEC §5 (route, ai vào, nội dung chính) + tính năng §4.x.
- Liệt kê: dữ liệu cần tải, hành động người dùng, trạng thái trống/loading/lỗi, ai thấy nút gì (Owner vs Member).

## Server vs Client component
- `page.tsx` là **Server Component**: lấy session, gọi service trực tiếp (không fetch `/api` của chính mình), `notFound()` nếu service ném NotFound.
- Phần tương tác (form, bảng, kéo thả, palette) là Client Component (`'use client'`) nhận dữ liệu ban đầu qua props; ghi dữ liệu qua Server Action hoặc `fetch('/api/...')`, sau đó `router.refresh()`.
- Next 15+: `params` / `searchParams` của page là Promise → `await`.
- Danh sách bug: filter nằm trên URL (`useSearchParams` + `router.replace`), server đọc `searchParams` để tải trang đầu — copy URL sang tab khác ra cùng kết quả.

## shadcn/ui
- Tra component bằng MCP `shadcn` (xem ví dụ, props) trước khi dùng.
- Thêm component: `npx shadcn@latest add button input dialog sheet dropdown-menu select popover command table badge tabs tooltip sonner form calendar checkbox textarea label separator skeleton avatar scroll-area alert-dialog`. Chỉ thêm khi cần.
- Không sửa file trong `components/ui/` trừ khi bắt buộc; bọc lại ở component riêng.
- Toast: `sonner`. Xác nhận xoá: `AlertDialog`. Panel chi tiết bên phải: `Sheet`. Command palette Ctrl+K: `CommandDialog`.

## Dark mode
- `next-themes` với `attribute="class"`, toggle trong menu tài khoản.
- Chỉ dùng token màu của shadcn (`bg-background`, `text-muted-foreground`, `border`…), không hard-code `bg-white`/`text-black`.
- Màu option/trạng thái do người dùng chọn: hiển thị dạng badge có nền nhạt + chấm màu, đảm bảo đọc được ở cả hai theme (helper `badgeStyle(color)` tính màu chữ theo độ sáng).

## Form
- `react-hook-form` + `zodResolver(buildValuesSchema(...))` — cùng schema với server (skill `field-type`).
- Lỗi server 400 `fields` → `setError` từng trường. Lỗi chung → toast.
- Trường bắt buộc có `*`. Lỗi hiện ngay dưới trường.
- Ctrl+Enter = submit (khi focus trong form). "Lưu & tạo tiếp" reset form nhưng giữ giá trị trường `rememberValue`.

## Bảng (TanStack Table)
- Server-side pagination (50/trang), sort, filter — `manualPagination`, `manualSorting`, `manualFiltering`.
- Cột: ID, Tiêu đề, Trạng thái, Người được giao + các trường `showInList` theo `order`. Ô dùng `components/fields` registry (`cells[type]`).
- Ẩn/hiện, thứ tự, độ rộng cột lưu `localStorage` key `squash:cols:<projectKey>` (bọc try/catch).
- Sửa inline: Trạng thái / Người được giao / SELECT — cập nhật lạc quan, lỗi thì hoàn tác + toast.

## Văn bản (skill `i18n`)
- Không viết chuỗi thẳng trong JSX — `useTranslations` / `getTranslations`, thêm key vào **cả** `messages/vi.json` và `messages/en.json`.
- Giọng ngắn gọn. vi: "Log bug", "Lưu", "Lưu & tạo tiếp", "Huỷ", "Đang mở", "Giao cho tôi", "Tôi tạo", "Xoá bộ lọc". en: "Log bug", "Save", "Save & new", "Cancel", "Open", "Assigned to me", "Reported by me", "Clear filters".
- Ngày / thời gian tương đối qua `useFormatter()` theo locale (D26), không hard-code định dạng.
- Bố cục phải chịu được chuỗi dài hơn ~30% khi đổi ngôn ngữ (không cố định độ rộng nút theo chữ).

## Trạng thái bắt buộc
- Loading: `loading.tsx` hoặc `Skeleton`.
- Lỗi: `error.tsx` có nút thử lại.
- Trống: chưa có dự án (nút Tạo + Import), dự án chưa có bug (Log bug + Import Excel), lọc không ra kết quả (Xoá bộ lọc).

## Kiểm tra
- Mở trên trình duyệt (skill `verify` / `dev-env`) ở 1366×768, cả light và dark, cả `vi` và `en`. Chụp màn hình nếu cần xem bố cục.
- Bàn phím: Tab đi được qua form, Esc đóng dialog/sheet, Ctrl+K mở palette.

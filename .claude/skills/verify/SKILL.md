---
name: verify
description: Kiểm tra thật các ý "Xong khi" của một giai đoạn (hoặc tiêu chí của một tính năng) trong Squash — chạy typecheck/lint/test, chạy app, thao tác trên trình duyệt bằng Playwright MCP, thu bằng chứng, báo đạt/chưa đạt trung thực. Dùng trước khi tick PROGRESS.md hoặc khi người dùng hỏi "xong chưa", "chạy được chưa".
---

# Kiểm tra "Xong khi"

## Nguyên tắc
- Chỉ có 3 kết quả: **Đạt** (có bằng chứng chạy thật), **Chưa đạt** (kèm lỗi/khác biệt cụ thể), **Chưa kiểm được** (kèm lý do, vd thiếu fixture, không có Excel).
- "Code trông đúng" không phải bằng chứng.

## Bước 1 — Kiểm tra tĩnh + test
```bash
npm run typecheck
npm run lint
npm test
npm run i18n:check     # từ GĐ1
```
Ghi số test pass/fail. Fail → dừng, sửa (hoặc báo), không kiểm tiếp phần trình duyệt.

## Bước 2 — Chạy app
Theo skill `dev-env`: DB healthy, migrate, seed, dev server chạy nền, `/login` trả 200.

## Bước 3 — Từng ý "Xong khi"
Với mỗi ý trong SPEC §8 của giai đoạn (bản copy ở `docs/PROGRESS.md`):
1. Viết kịch bản kiểm tra: dữ liệu đầu vào, thao tác, kết quả kỳ vọng **đo được** (số lượng, chuỗi, mã HTTP).
2. Ưu tiên kiểm bằng test tự động có sẵn (E2E/integration). Nếu chưa có test cho ý đó và ý đó là luồng chính → viết E2E (skill `testing`).
3. Kiểm thêm trên trình duyệt bằng MCP `squash-browser` (Playwright) cho ý có UI: navigate → thao tác → `browser_snapshot` đọc kết quả. Ý về quyền: đăng nhập user khác (context riêng) và kiểm tra 404.
4. Ý về hiệu năng: chạy script đo, ghi p50/p95. Với trang (danh sách bug 50 dòng, tìm Ctrl+K): MCP `chrome-devtools` ghi performance trace, ghi LCP / thời gian request `/api/search`.
5. Console + network: `chrome-devtools` — không có lỗi đỏ, không request 4xx/5xx bất thường, không request lặp vô hạn.

Gợi ý kịch bản sẵn:
| GĐ | Ý | Cách kiểm |
|---|---|---|
| 1 | đăng ký/đăng nhập/đăng xuất | E2E: đăng ký user mới → thấy trang chủ → đăng xuất → `/` chuyển về `/login` |
| 1 | Google | Integration test callback/event với profile giả; thủ công trên trình duyệt nếu `.env` có `AUTH_GOOGLE_ID` — không có thì "Chưa kiểm được" |
| 1 | vi/en | Đổi ngôn ngữ ở trang login + menu → chữ đổi, F5 vẫn giữ; `i18n:check` xanh |
| 2 | template A đủ 14 trường | Integration: `fields.list` sau tạo dự án = 14, đúng label/type/required như SPEC §7A |
| 2 | user 3 không thấy | Đăng nhập user 3, `GET /p/OVF` → trang 404; `GET /api/projects/OVF/template` → 404 |
| 3 | OVF-1..3 có ảnh dán | E2E dán clipboard 3 lần, đọc mã trong danh sách |
| 3 | lịch sử "Low → High" | Sửa Priority trên trang chi tiết, đọc text phần lịch sử |
| 4 | "tran chu" / "OVF-2" | Seed bug "Tràn chữ…", gõ vào ô tìm + Ctrl+K, đọc kết quả |
| 4 | URL lọc | Áp 2 bộ lọc, copy `page.url()`, mở context mới cùng user, so danh sách mã |
| 4 | < 300ms | `npm run seed:perf` + `scripts/bench-search.ts` |
| 5 | đúng số bug fixture | Integration test import + so với `docs/fixtures/README.md` |
| 6 | README 10 phút | Subagent đọc README làm theo từ clone sạch (worktree), ghi bước vướng |

## Bước 4 — Báo cáo
Bảng: Ý · Kết quả · Bằng chứng (tên test / thao tác / số đo) · Ghi chú. Chép tóm tắt vào nhật ký `docs/PROGRESS.md`. Không tick ý nào không phải "Đạt".

## Dọn
Đóng trình duyệt Playwright, dừng dev server mà phiên đã mở.

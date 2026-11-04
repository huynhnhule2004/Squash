# Squash – Tiến độ

Cập nhật bởi skill `phase` sau mỗi phiên. Một ý chỉ được tick `[x]` khi đã **tự kiểm tra thật** (test chạy xanh hoặc kiểm tra trên trình duyệt) — ghi cách kiểm tra ở cột bằng chứng trong nhật ký.

Trạng thái: ⬜ chưa làm · 🟡 đang làm · ✅ xong

## Giai đoạn

### ⬜ GĐ1 — Nền tảng
- [ ] Next.js + TS + Tailwind + shadcn/ui khởi tạo, `npm run dev` chạy
- [ ] `docker compose up -d` lên Postgres 16
- [ ] Prisma schema đầy đủ (SPEC §3 + D1, D2, D3), migration có `unaccent`, `pg_trgm`, index GIN trigram `searchText`, GIN `values`
- [ ] Auth.js: đăng ký, đăng nhập, đăng xuất bằng email + mật khẩu; mọi trang trừ /login, /register yêu cầu đăng nhập
- [ ] Đăng nhập Google (D22): tạo user mới; email trùng user mật khẩu → gộp; invite tự join — _cần người dùng cấu hình Google OAuth, xem skill `auth`_
- [ ] Song ngữ vi/en (D21): next-intl, đổi ngôn ngữ ở menu + trang login, `npm run i18n:check` xanh
- [ ] Layout sidebar + topbar, dark mode toggle
- [ ] Seed 1 user demo
- [ ] Vitest + Playwright cài và có 1 test mẫu chạy xanh

### ⬜ GĐ2 — Dự án, thành viên, template
- [ ] Tạo dự án từ template A thấy đủ 14 trường
- [ ] Thêm / sửa / sắp xếp / archive trường được
- [ ] User thứ hai được mời thì thấy dự án; user thứ ba không thấy (404)
- [ ] Quản lý trạng thái (thêm/sửa/sắp xếp/mặc định, chặn xoá khi còn bug → 409)
- [ ] Xuất / nhập template JSON; tạo dự án từ template dự án khác

### ⬜ GĐ3 — Log bug + chi tiết
- [ ] Log 3 bug liên tiếp có ảnh dán từ clipboard; mã ra OVF-1..3
- [ ] Đổi Priority thì lịch sử ghi "Low → High"
- [ ] Thiếu trường bắt buộc báo lỗi ở cả client và server
- [ ] "Lưu & tạo tiếp" giữ các trường `rememberValue`; Ctrl+Enter lưu
- [ ] Comment, sửa tại chỗ, xoá mềm (Owner hoặc người tạo)

### ⬜ GĐ4 — Danh sách + tìm kiếm
- [ ] Gõ "tran chu" ra bug có "tràn chữ"
- [ ] Gõ "OVF-2" ra đúng bug
- [ ] Copy URL lọc sang tab khác ra cùng kết quả
- [ ] Seed 10.000 bug vẫn tìm dưới 300ms
- [ ] Sửa inline, đổi trạng thái hàng loạt, panel chi tiết, Ctrl+K

### ⬜ GĐ5 — Import / Export Excel
- [ ] Import OVFriends (nhiều sheet) và QA Feedback ra đúng số bug, không dòng trống
- [ ] "Fixed (Đã sửa)" map được vào Fixed
- [ ] Export mở bằng Excel không lỗi font tiếng Việt
- [ ] Import lại file vừa export ra cùng dữ liệu (theo D7)
- [ ] Lưu / dùng lại preset map cột

### ⬜ GĐ6 — Hoàn thiện + deploy
- [ ] Trạng thái trống, loading, lỗi ở mọi màn hình (cả vi và en)
- [ ] Playwright xanh: tạo dự án → log bug → tìm → export
- [ ] README: người mới dựng local trong 10 phút
- [ ] Bản deploy dùng thật được cho 1 dự án

## Phiên bản thư viện chính

_(Điền ở GĐ1)_

## Nhật ký phiên

| Ngày | Giai đoạn | Đã làm | Bằng chứng kiểm tra | Còn tồn |
|---|---|---|---|---|
| 2026-11-04 | — | Dựng khung tài liệu, skills, agents, hooks cho AI | — | Thiếu 2 file Excel fixture trong `docs/fixtures/` |
| 2026-11-04 | — | Thêm song ngữ vi/en (D21, D24–D26), đăng nhập Google (D22, D23); skill `i18n`, `auth` | — | Người dùng cần tạo OAuth client Google trước khi kiểm ý Google ở GĐ1 |

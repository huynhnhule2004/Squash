# Squash – Kiểm thử nghiệm thu (UAT)

AI tự test được phần lớn (unit, integration, E2E, subagent `qa-tester`, `security-reviewer`), nhưng **không thay được người dùng thật**. File này là checklist để **người** chạy trên bản staging trước khi dùng thật. Không qua UAT → không dùng thật.

## Ai test

| Vai trò | Ai | Làm gì |
|---|---|---|
| Chủ sản phẩm | Bạn (người đặt SPEC) | Duyệt cuối: đúng nhu cầu chưa, ký "Đạt UAT" ở cuối file |
| Tester thật | 1–2 người trong team đang log bug bằng Excel/Word hiện nay | Dùng Squash cho **một dự án thật trong ~1 tuần** thay cho file cũ |
| Dev nhận bug | 1 dev | Đọc bug, ghi Dev note, đổi trạng thái — kiểm luồng bàn giao QA → Dev |
| AI | Claude Code | Sửa lỗi UAT báo về; chạy lại test tự động trước mỗi bản staging mới |

## Vì sao AI không tự làm được phần này

| Việc | Lý do AI không kiểm được |
|---|---|
| Đăng nhập Google thật | Cần tài khoản Google người thật + màn đồng ý OAuth |
| Mở file export bằng **Microsoft Excel** | Phiên AI không có Excel; chỉ kiểm được cấu trúc file |
| Import file Excel thật của team (ngoài 2 fixture) | AI chỉ có fixture; file thật có thể khác mẫu |
| Dán ảnh chụp màn hình thật (Snipping Tool, Gyazo) | E2E chỉ giả lập sự kiện paste |
| Trình duyệt khác Chromium (Safari, Firefox, Edge cũ), mobile thật | E2E chỉ chạy Chromium |
| "Có dễ dùng hơn Excel không?", chữ tiếng Anh có tự nhiên không | Cảm nhận của người dùng |
| Nhiều người dùng cùng lúc thật | Chỉ giả lập được |

## Chuẩn bị (AI làm, skill `release`)
- [ ] Bản **staging** (cùng hạ tầng với production theo D9, DB riêng) đã deploy, có URL.
- [ ] Toàn bộ test tự động xanh trên đúng commit đó; ghi commit hash vào đây: `________`
- [ ] Đã cấu hình Google OAuth cho domain staging.
- [ ] Tạo sẵn tài khoản cho tester (hoặc gửi link đăng ký) — **không** dùng dữ liệu demo.

## Checklist cho tester

Ghi lỗi tìm được **vào chính Squash trên staging** (dự án `UAT`, template "Bug report chuẩn") — vừa test vừa dùng thật.

### 1. Vào hệ thống
- [ ] Đăng nhập bằng Google trên máy của mình
- [ ] Đăng ký / đăng nhập bằng email + mật khẩu
- [ ] Đổi Tiếng Việt ↔ English; đóng trình duyệt mở lại vẫn giữ
- [ ] Owner mời một người bằng email → người đó đăng nhập là thấy dự án

### 2. Dựng dự án như thật
- [ ] Tạo dự án từ template gần với cách team đang làm, chỉnh trường cho khớp file cũ
- [ ] **Import file Excel thật đang dùng** (không phải fixture) → số bug khớp, Status/Priority đúng, ảnh nhúng có mặt
- [ ] Mở vài bug đã import, so với file gốc từng ô

### 3. Dùng hằng ngày (≥ 3 ngày làm việc thật)
- [ ] Log bug có ảnh dán bằng Ctrl+V từ công cụ chụp màn hình thường dùng
- [ ] "Lưu & tạo tiếp" khi log nhiều bug cùng màn hình
- [ ] Dev đọc bug, ghi Dev note, đổi trạng thái; tester retest, đóng / reopen
- [ ] Lọc "Đang mở", "Giao cho tôi"; gửi link bộ lọc cho người khác mở được
- [ ] Tìm bug bằng tiếng Việt không dấu, bằng mã bug, bằng Ctrl+K
- [ ] Dùng trên trình duyệt mình hay dùng (ghi tên + phiên bản): `________`

### 4. Xuất ra
- [ ] Export xlsx → **mở bằng Microsoft Excel**: tiếng Việt đúng, có lọc, freeze, màu
- [ ] Export csv → mở bằng Excel không lỗi font
- [ ] Gửi file export cho người ngoài (khách / PM) xem được

### 5. Cảm nhận (trả lời ngắn)
- Nhanh hơn hay chậm hơn cách cũ khi log 10 bug? `________`
- Thiếu gì khiến bạn vẫn phải mở Excel/Word? `________`
- Chữ / nút nào khó hiểu (vi hoặc en)? `________`

## Tiêu chí đạt UAT
- Không còn bug mức **Chặn** hoặc **Nặng** đang mở trong dự án `UAT`.
- Mục 1–4 đều tick, hoặc mục chưa tick có lý do được chủ sản phẩm chấp nhận.
- Ít nhất 1 tester dùng trọn ≥ 3 ngày làm việc mà không phải quay lại file cũ.
- Đã thử backup → khôi phục DB staging thành công một lần (skill `release`).

**Mức lỗi:** Chặn = không làm tiếp được / mất dữ liệu · Nặng = sai dữ liệu, sai quyền, có cách vòng nhưng khó · Nhẹ = giao diện, chữ, tiện lợi.

## Ký duyệt
| Vòng | Ngày | Commit | Người duyệt | Kết quả | Ghi chú |
|---|---|---|---|---|---|
| 1 | | | | | |

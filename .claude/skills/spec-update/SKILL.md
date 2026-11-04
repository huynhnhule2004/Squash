---
name: spec-update
description: Ghi quyết định mới hoặc làm rõ đặc tả Squash vào docs/DECISIONS.md (và ARCHITECTURE.md nếu đổi cấu trúc) — khi SPEC thiếu, mâu thuẫn, người dùng trả lời câu hỏi mở, hoặc AI phải tự chọn mặc định. Dùng mỗi khi có điều chưa được SPEC nói rõ.
---

# Cập nhật đặc tả

`docs/SPEC.md` là bản gốc của người dùng — **không sửa nội dung SPEC** trừ khi người dùng yêu cầu rõ. Mọi bổ sung / làm rõ / thay đổi đi vào `docs/DECISIONS.md`, file này thắng SPEC khi mâu thuẫn.

## Khi nào tự quyết, khi nào hỏi
**Tự chọn (`Mặc định`)** nếu tất cả đúng:
- Dễ đảo ngược (đổi sau không mất dữ liệu, không phải viết lại nhiều).
- Không đổi phạm vi sản phẩm, không đổi điều người dùng nhìn thấy theo cách đáng kể.
- Có lựa chọn hiển nhiên hợp lý.

**Hỏi người dùng (AskUserQuestion)** nếu có một trong:
- Ảnh hưởng hạ tầng / chi phí / bảo mật (deploy, lưu ảnh, auth).
- Thêm hoặc bỏ tính năng, đổi vai trò/quyền.
- Đổi data model theo cách khó migrate sau này.
- Hai đọc SPEC đều hợp lý và dẫn tới UI khác hẳn nhau.
Câu hỏi phải tự đứng được (nêu bối cảnh), có lựa chọn đề xuất đặt đầu kèm "(Khuyên dùng)".

## Ghi quyết định
Thêm một dòng vào bảng `docs/DECISIONS.md`:
- `#`: số tiếp theo (D21, D22…), không đánh lại số cũ.
- `Quyết định`: cụ thể tới mức code theo được (tên cột, mã lỗi, hành vi UI).
- `Trạng thái`: `Đã chốt` (người dùng trả lời) / `Mặc định` (AI chọn) / `Mở`.
- `Cần trước`: giai đoạn sớm nhất bị ảnh hưởng.

Khi người dùng trả lời một dòng `Mở` hoặc đổi `Mặc định` → sửa dòng đó thành `Đã chốt`, cập nhật nội dung; nếu code đã làm theo mặc định cũ thì thêm việc cần sửa vào "Còn tồn" của PROGRESS.md.

Nếu quyết định đổi cấu trúc thư mục / lớp / registry → cập nhật `docs/ARCHITECTURE.md` cùng lúc.

## Báo lại
Cuối phiên, liệt kê các quyết định `Mặc định` mới thêm để người dùng duyệt.

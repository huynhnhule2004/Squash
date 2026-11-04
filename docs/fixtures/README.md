# Fixtures

File mẫu thật dùng cho test import (GĐ5). **Bất biến** — hook chặn AI sửa/ghi đè file trong thư mục này.

Cần bỏ vào:

| File | Nguồn | Dùng để kiểm tra |
|---|---|---|
| `Issue_report_OVFriends.xlsx` | Template A (Web QA) | Nhiều sheet, mỗi sheet một màn hình; ảnh nhúng; link Gyazo |
| `QA_Feedback_SinhHoc_TiengAnh.xlsx` | Template B (QA + Dev handoff) | Giá trị kiểu "Fixed (Đã sửa)"; cột file code + commit |

Sau khi bỏ file vào, ghi **số bug kỳ vọng** sau import (đếm tay) vào bảng dưới để test so sánh:

| File | Sheet | Số bug kỳ vọng | Ghi chú |
|---|---|---|---|
| | | | |

Nếu chứa dữ liệu nhạy cảm (tài khoản test, URL nội bộ), cân nhắc thay bằng bản đã làm sạch trước khi commit.

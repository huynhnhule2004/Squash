---
name: excel-io
description: Import/Export Excel và CSV cho Squash bằng exceljs — wizard 4 bước (parse, map cột, map giá trị, preview/commit), gợi ý map cột tiếng Việt, ảnh nhúng, preset, export xlsx/csv có màu và tách sheet. Dùng khi làm GĐ5 hoặc sửa bất cứ thứ gì trong lib/excel, services/import, services/export.
---

# Import / Export Excel

Đọc trước: SPEC §4.7, §6 (các route import/export), DECISIONS D1, D3, D7, D8. Fixture: `docs/fixtures/` (bất biến — đọc README trong đó để biết số bug kỳ vọng).

## Khám phá fixture trước khi code
Viết script tạm (đặt ngoài `docs/fixtures/`, vd `scripts/inspect-xlsx.ts`) in ra cho mỗi file: tên sheet, dòng tiêu đề, số dòng có dữ liệu, các giá trị khác nhau của cột Status/Priority/Severity, số ảnh nhúng và vị trí (`worksheet.getImages()` → `range.tl.nativeRow`). Ghi phát hiện quan trọng (vd "header ở dòng 3", "ô gộp") vào PROGRESS.md.

## Đọc file — `src/lib/excel/read.ts`
- `.xlsx`: `new ExcelJS.Workbook().xlsx.load(buffer)`. `.csv`: tự đọc (BOM, `,` hoặc `;`, ngoặc kép) hoặc `workbook.csv.read` — test với file có tiếng Việt.
- Giá trị ô: xử lý `richText` (nối `.text`), `hyperlink` (`{ text, hyperlink }` → lấy `hyperlink` nếu cột map vào URL, ngược lại `text`), `formula` (`result`), `Date`, ô gộp (lấy giá trị ô gốc).
- Dòng trống hoàn toàn (mọi ô rỗng sau trim) → bỏ.
- Ngày: chấp nhận `Date`, `dd/MM/yyyy`, `d/M/yyyy`, `yyyy-MM-dd`, số serial Excel → chuẩn hoá `YYYY-MM-DD`; không hiểu được → lỗi dòng.

## Gợi ý map cột — `src/lib/excel/suggest.ts`
- `normHeader(h)`: bỏ phần trong ngoặc *nhưng* giữ lại làm ứng viên phụ ("Mức độ (Severity)" → ứng viên `["muc do", "severity"]`), `normalizeVi`, bỏ ký tự không chữ số.
- So với `field.label` và `field.key` đã normalize; cũng so với trường hệ thống ở **cả hai thứ tiếng** (D26 — lấy từ `messages/vi.json` + `en.json` để file export ở ngôn ngữ nào cũng import lại được): Tiêu đề/Title/Summary/Mô tả lỗi → `title`; Status/Trạng thái → `status`; Assignee/Người được giao/Người xử lý/PIC → `assignee`.
- Khớp chính xác ưu tiên, sau đó khớp chứa. Không khớp → `__skip` với gợi ý "Tạo trường mới".
- Test unit có bảng ca: header thật từ 2 fixture → field kỳ vọng.

## Map giá trị
- Cột → SELECT/MULTISELECT/Trạng thái: liệt kê giá trị khác nhau (trim). Gợi ý tự động cùng luật ngoặc: "Fixed (Đã sửa)" → option "Fixed". MULTISELECT tách theo `,` `;` xuống dòng.
- Cột → USER: khớp `normalizeVi(name)` hoặc email với thành viên; không khớp → để trống + ghi tên gốc vào Comment của bug ("Người được giao gốc: …").

## Commit — `services/import.ts`
1. Parse lại file từ `ImportFile` (D3), áp mapping, validate từng dòng bằng `buildValuesSchema`.
2. Upload ảnh nhúng của các dòng hợp lệ lên storage **trước** (D8); nhớ danh sách key.
3. `prisma.$transaction(async tx => { … }, { timeout: 120_000 })`: tạo trường/option mới nếu wizard yêu cầu → tăng `issueCounter` một lần bằng N → `createMany` Issue (có `importBatchId`, `searchText`) → Attachment → Activity IMPORTED (`data: { batchId, sheet, row }`) → Comment cho USER không khớp.
4. Lỗi → xoá storage key đã ghi, ném lại.
5. Trả `{ batchId, created, skipped }`. UI hiện "Đã nhập N bug, bỏ qua M dòng" + link `/p/KEY?batch=<id>`.
6. Lưu preset nếu người dùng đặt tên (`ImportPreset.mapping` theo SPEC §3).

## Export — `services/export.ts` + `src/lib/excel/write.ts`
- Dùng **cùng** bộ lọc với danh sách (tái dùng hàm build where của `issues.list`), không phân trang.
- Cột: ID (`KEY-n`), Tiêu đề, Trạng thái, Người được giao, Người tạo, Ngày tạo, rồi trường theo `order` (kể cả `showInList=false`, trừ trường archive).
- xlsx: header đậm, `views: [{ state: 'frozen', ySplit: 1 }]`, `autoFilter`, `wrapText`, độ rộng theo độ dài nội dung (giới hạn 10–60), ô SELECT tô `fill` theo màu option (chữ đọc được). IMAGES → các URL tuyệt đối `/api/files/:id` cách nhau bởi xuống dòng.
- `splitBy=fieldKey`: mỗi giá trị option một sheet (tên sheet ≤ 31 ký tự, bỏ `\/?*[]:`, chống trùng), bug không có giá trị → sheet "(Trống)".
- csv: UTF-8 **có BOM** (`﻿`), CRLF, ngoặc kép đúng chuẩn RFC 4180.
- Tên file: `KEY-yyyyMMdd-HHmm.xlsx`, header `Content-Disposition` có `filename*=UTF-8''`.

## Kiểm tra (Xong khi GĐ5)
- Integration test: import từng fixture → số bug đúng như `docs/fixtures/README.md`, giá trị Priority/Status đúng ở vài dòng mẫu, không có bug rỗng.
- Round-trip test (D7): tạo dữ liệu → export xlsx → import vào dự án mới cùng template → so sánh tập trường theo D7.
- Thủ công: mở file export bằng Excel (hoặc ít nhất LibreOffice) — tiếng Việt đúng, có filter, freeze, màu. Nếu không mở được Excel trong phiên, ghi rõ "chưa kiểm bằng Excel thật" trong PROGRESS.md.

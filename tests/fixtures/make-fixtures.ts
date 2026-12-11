// Tạo file Excel GIẢ LẬP theo mô tả SPEC §1/§7 — dùng khi chưa có file thật trong docs/fixtures/.
// Không thay thế được file thật: khi người dùng bỏ file thật vào docs/fixtures, test import sẽ chạy thêm trên file đó.
import ExcelJS from 'exceljs'

export const PNG_1PX = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64',
)

/** OVFriends giả lập: 2 sheet (mỗi sheet một màn hình), header ở dòng 3, ô gộp tiêu đề, dòng trống, ảnh nhúng, link Gyazo. */
export async function ovfriendsLike(): Promise<{ buffer: Buffer; expected: { total: number; perSheet: Record<string, number> } }> {
  const wb = new ExcelJS.Workbook()
  const headers = ['Bug ID', 'Mô tả lỗi', 'Steps to reproduce', 'Test data', 'Expected result', 'Actual result', 'Evidence', 'Test environment', 'Priority', 'Type', 'Status', 'Test date', 'Dev note', 'PR']
  const sheets: Record<string, (string | Date | { text: string; hyperlink: string } | null)[][]> = {
    Register: [
      ['R-01', 'Tràn chữ ở nút Đăng ký', 'B1: mở /register\nB2: thu nhỏ', 'user@test.vn / 123456', 'Chữ gọn trong nút', 'Chữ tràn', { text: 'gyazo', hyperlink: 'https://gyazo.com/abc123' }, 'Chrome 130', 'High', 'Bug', 'New', new Date(Date.UTC(2026, 2, 15)), null, null],
      ['R-02', 'Không báo lỗi khi email sai', 'Nhập "abc"', null, 'Báo lỗi', 'Không báo', null, 'Chrome 130', 'Medium', 'Bug', 'Fixed (Đã sửa)', '16/03/2026', 'Đã thêm validate', 'https://github.com/x/y/pull/12'],
      [null, null, null, null, null, null, null, null, null, null, null, null, null, null],
      ['R-03', 'Nút đăng ký bị mờ', 'Mở trang', null, 'Nút rõ', 'Nút mờ', null, 'Safari', 'low', 'Improvement', 'Closed', '2026-03-17', null, null],
    ],
    'Trang chủ': [
      ['H-01', 'Banner lệch trên mobile', 'Mở trang chủ trên iPhone', null, 'Banner giữa', 'Banner lệch trái', null, 'Safari iOS', 'Critical', 'Bug', 'Reopen', null, null, null],
      ['H-02', 'Thiếu mục Liên hệ', 'Xem menu', null, 'Có Liên hệ', 'Không có', null, 'Chrome', 'Low', 'CR (Change request)', 'Open', null, null, null],
    ],
  }
  for (const [name, rows] of Object.entries(sheets)) {
    const ws = wb.addWorksheet(name)
    ws.addRow([`Issue report — ${name}`])
    ws.mergeCells(1, 1, 1, 6)
    ws.addRow([])
    ws.addRow(headers)
    for (const r of rows) ws.addRow(r)
    if (name === 'Register') {
      const img = wb.addImage({ buffer: PNG_1PX as unknown as ExcelJS.Buffer, extension: 'png' })
      // ảnh ở cột Evidence (G), dòng của R-01 (dòng Excel 4 → nativeRow 3)
      ws.addImage(img, { tl: { col: 6, row: 3 }, ext: { width: 20, height: 20 } })
    }
  }
  return { buffer: Buffer.from(await wb.xlsx.writeBuffer()), expected: { total: 5, perSheet: { Register: 3, 'Trang chủ': 2 } } }
}

/** QA Feedback giả lập: 1 sheet, cột "Mức độ (Severity)", "Trạng thái" kiểu "Fixed (Đã sửa)", cột file code + commit. */
export async function qaFeedbackLike(): Promise<{ buffer: Buffer; expected: { total: number } }> {
  const wb = new ExcelJS.Workbook()
  const ws = wb.addWorksheet('Feedback')
  ws.addRow(['STT', 'Phân hệ', 'Module / Vị trí', 'Tài liệu nguồn', 'Mô tả lỗi', 'Kết quả mong đợi', 'Kết quả thực tế', 'Mức độ (Severity)', 'Trạng thái', 'Phản hồi của Dev', 'File code đã cập nhật', 'Nhánh Git / Commit', 'Người xử lý'])
  ws.addRow([1, 'Sinh học 3D', 'Bài 3 / Tế bào', 'SGK trang 12', 'Mô hình tế bào xoay ngược', 'Xoay đúng chiều', 'Xoay ngược', 'High', 'Fixed (Đã sửa)', 'Đã sửa trục', 'src/cell.ts', 'fix/cell-rotate', 'Nguyễn Văn Dev'])
  ws.addRow([2, 'Tiếng Anh (CODE WIZ)', 'Unit 1 / Listening', null, 'Âm thanh bị rè', 'Âm rõ', 'Rè', 'Medium', 'In Progress (Đang sửa)', null, null, null, 'Người Lạ'])
  ws.addRow([null, null, null, null, null, null, null, null, null, null, null, null, null])
  ws.addRow([3, 'Sinh học 3D', 'Bài 5', null, 'Sai chú thích ty thể', 'Đúng chú thích', 'Sai', 'Low', 'New', null, null, null, null])
  ws.addRow([4, 'Tiếng Anh (CODE WIZ)', 'Unit 2', null, 'Thiếu phụ đề', 'Có phụ đề', 'Không có', 'Critical', 'Verified (Đã kiểm)', null, null, 'abc1234', null])
  return { buffer: Buffer.from(await wb.xlsx.writeBuffer()), expected: { total: 4 } }
}

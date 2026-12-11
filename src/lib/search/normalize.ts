/**
 * D5 — chuẩn hoá tiếng Việt DUY NHẤT của Squash, dùng cho cả searchText lúc ghi lẫn từ khoá lúc tìm.
 * NFD → bỏ dấu kết hợp → đ/Đ → d → lowercase → gộp khoảng trắng.
 */
export function normalizeVi(input: string | null | undefined): string {
  if (!input) return ''
  return input
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[đĐ]/g, 'd')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim()
}

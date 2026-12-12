// D57 — quy đổi pha + tiến độ của việc nền thành % cho thanh tiến trình (hàm thuần, dùng ở client).

export type JobProgressLike = {
  type: 'IMPORT' | 'EXPORT'
  status: 'QUEUED' | 'RUNNING' | 'DONE' | 'FAILED' | 'CANCELED'
  phase: string | null
  progress: number
  total: number
  /** export Word (có pha đọc ảnh) */
  withImages?: boolean
}

/** Khoảng % của từng pha: [bắt đầu, kết thúc]. Pha ghi / đọc chiếm gần hết thanh. */
const RANGES: Record<string, [number, number]> = {
  reading: [0, 5],
  preparing: [5, 10],
  writing: [10, 100],
  collecting: [0, 85],
  building: [85, 99],
  // export Word: lấy dữ liệu 0–30 → đọc ảnh 30–85 → dựng file 85–99 (xem jobPercent)
  images: [30, 85],
}

/** % 0–100 (số nguyên). DONE = 100; chờ / chưa có pha = 0. */
export function jobPercent(j: JobProgressLike): number {
  if (j.status === 'DONE') return 100
  if (j.status === 'QUEUED' || !j.phase) return 0
  // Export Word có thêm pha ảnh → lấy dữ liệu chỉ chiếm 0–30%
  const r = j.phase === 'collecting' && j.type === 'EXPORT' && j.withImages ? ([0, 30] as [number, number]) : RANGES[j.phase]
  if (!r) return 0
  const frac = j.total > 0 ? Math.min(1, Math.max(0, j.progress / j.total)) : 0
  return Math.floor(r[0] + (r[1] - r[0]) * frac)
}

/** Pha không đếm được từng dòng (đọc file, chuẩn bị, dựng file) → thanh chạy "không xác định". */
export function isIndeterminate(j: JobProgressLike): boolean {
  if (j.status !== 'RUNNING') return false
  return j.phase === 'reading' || j.phase === 'preparing' || !j.phase || (j.phase === 'building' && !(j.total > 0 && j.progress > 0))
}

export const isActive = (j: { status: string }) => j.status === 'QUEUED' || j.status === 'RUNNING'

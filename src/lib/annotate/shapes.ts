// D49 — mô hình chú thích ảnh: các hình vẽ trên toạ độ ẢNH (không phải toạ độ màn hình), dựng lại được.
// Thuần (không DOM) để unit test; phần vẽ lên canvas ở render.ts.

export type Point = { x: number; y: number }
export type Rect = { x: number; y: number; w: number; h: number }

export type Tool = 'crop' | 'ellipse' | 'rect' | 'arrow' | 'text' | 'pen' | 'blur'

export type Shape =
  | { kind: 'ellipse' | 'rect' | 'arrow'; from: Point; to: Point; color: string; width: number }
  | { kind: 'pen'; points: Point[]; color: string; width: number }
  | { kind: 'text'; at: Point; text: string; color: string; size: number }
  | { kind: 'blur'; rect: Rect; block: number }

/** Một bước trong lịch sử: thêm hình, hoặc cắt (đổi khung ảnh — toạ độ hình cũ dịch theo). */
export type Step = { type: 'shape'; shape: Shape } | { type: 'crop'; rect: Rect }

export const COLORS = ['#ef4444', '#f59e0b', '#22c55e', '#3b82f6', '#111827'] as const
/** Tên để dịch nhãn màu (annotate.colors.*) — cùng thứ tự COLORS. */
export const COLOR_NAMES = ['red', 'yellow', 'green', 'blue', 'black'] as const

/** 3 độ dày theo kích thước ảnh: ảnh 4K vẫn thấy nét, ảnh nhỏ không bị nét quá thô. */
export function strokeWidths(imgW: number, imgH: number): [number, number, number] {
  const base = Math.max(2, Math.round(Math.max(imgW, imgH) / 400))
  return [base, base * 2, base * 3]
}

export function normRect(a: Point, b: Point): Rect {
  return { x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), w: Math.abs(a.x - b.x), h: Math.abs(a.y - b.y) }
}

/** Giới hạn hình chữ nhật trong khung [0,0,w,h], làm tròn số nguyên. */
export function clampRect(r: Rect, w: number, h: number): Rect {
  const x = Math.max(0, Math.min(w, Math.round(r.x)))
  const y = Math.max(0, Math.min(h, Math.round(r.y)))
  const x2 = Math.max(0, Math.min(w, Math.round(r.x + r.w)))
  const y2 = Math.max(0, Math.min(h, Math.round(r.y + r.h)))
  return { x, y, w: Math.max(0, x2 - x), h: Math.max(0, y2 - y) }
}

/** Kéo quá ngắn (bấm nhầm) thì bỏ — tránh hình 0px làm bẩn lịch sử hoàn tác. */
export function isMeaningful(shape: Shape, minPx = 4): boolean {
  switch (shape.kind) {
    case 'pen':
      return shape.points.length >= 2
    case 'text':
      return shape.text.trim().length > 0
    case 'blur':
      return shape.rect.w >= minPx && shape.rect.h >= minPx
    default:
      return Math.hypot(shape.to.x - shape.from.x, shape.to.y - shape.from.y) >= minPx
  }
}

/**
 * Lịch sử tuyến tính có con trỏ: hoàn tác lùi con trỏ, làm lại tiến; thêm bước mới sau khi hoàn tác
 * thì bỏ nhánh "làm lại" cũ (như mọi trình sửa ảnh).
 */
export type History = { steps: Step[]; cursor: number }

export const emptyHistory = (): History => ({ steps: [], cursor: 0 })
export const push = (h: History, s: Step): History => ({ steps: [...h.steps.slice(0, h.cursor), s], cursor: h.cursor + 1 })
export const undo = (h: History): History => ({ ...h, cursor: Math.max(0, h.cursor - 1) })
export const redo = (h: History): History => ({ ...h, cursor: Math.min(h.steps.length, h.cursor + 1) })
export const active = (h: History): Step[] => h.steps.slice(0, h.cursor)
export const canUndo = (h: History) => h.cursor > 0
export const canRedo = (h: History) => h.cursor < h.steps.length

/**
 * Khung ảnh hiện tại sau các lần cắt (toạ độ ẢNH GỐC) + danh sách hình cần vẽ ở toạ độ khung đó.
 * Cắt lồng nhau: mỗi lần cắt tính theo khung trước; hình vẽ trước khi cắt được dịch theo.
 */
export function resolve(steps: Step[], imgW: number, imgH: number): { frame: Rect; shapes: Shape[] } {
  let frame: Rect = { x: 0, y: 0, w: imgW, h: imgH }
  let shapes: Shape[] = []
  for (const s of steps) {
    if (s.type === 'shape') {
      shapes.push(s.shape)
      continue
    }
    const c = clampRect(s.rect, frame.w, frame.h)
    if (c.w < 1 || c.h < 1) continue
    shapes = shapes.map((sh) => translate(sh, -c.x, -c.y))
    frame = { x: frame.x + c.x, y: frame.y + c.y, w: c.w, h: c.h }
  }
  return { frame, shapes }
}

export function translate(s: Shape, dx: number, dy: number): Shape {
  const mv = (p: Point) => ({ x: p.x + dx, y: p.y + dy })
  switch (s.kind) {
    case 'pen':
      return { ...s, points: s.points.map(mv) }
    case 'text':
      return { ...s, at: mv(s.at) }
    case 'blur':
      return { ...s, rect: { ...s.rect, x: s.rect.x + dx, y: s.rect.y + dy } }
    default:
      return { ...s, from: mv(s.from), to: mv(s.to) }
  }
}

/** Hai cạnh đầu mũi tên tại `to`, dài theo độ dày nét. */
export function arrowHead(from: Point, to: Point, width: number): [Point, Point] {
  const len = Math.max(12, width * 4)
  const ang = Math.atan2(to.y - from.y, to.x - from.x)
  const spread = Math.PI / 7
  return [
    { x: to.x - len * Math.cos(ang - spread), y: to.y - len * Math.sin(ang - spread) },
    { x: to.x - len * Math.cos(ang + spread), y: to.y - len * Math.sin(ang + spread) },
  ]
}

/** Kích thước ô pixel hoá: đủ to để không đọc lại được chữ dù ảnh lớn. */
export function blurBlock(imgW: number, imgH: number): number {
  return Math.max(8, Math.round(Math.max(imgW, imgH) / 120))
}

/**
 * Pixel hoá vùng trên buffer RGBA (ImageData.data) — trung bình màu từng ô `block`×`block`.
 * Thuần để test được không cần canvas. Ghi đè trực tiếp `data`.
 */
export function pixelate(data: Uint8ClampedArray, width: number, height: number, rect: Rect, block: number) {
  const r = clampRect(rect, width, height)
  for (let by = r.y; by < r.y + r.h; by += block) {
    for (let bx = r.x; bx < r.x + r.w; bx += block) {
      const ex = Math.min(bx + block, r.x + r.w)
      const ey = Math.min(by + block, r.y + r.h)
      let sr = 0
      let sg = 0
      let sb = 0
      let sa = 0
      let n = 0
      for (let y = by; y < ey; y++) {
        for (let x = bx; x < ex; x++) {
          const i = (y * width + x) * 4
          sr += data[i]
          sg += data[i + 1]
          sb += data[i + 2]
          sa += data[i + 3]
          n++
        }
      }
      if (!n) continue
      const cr = sr / n
      const cg = sg / n
      const cb = sb / n
      const ca = sa / n
      for (let y = by; y < ey; y++) {
        for (let x = bx; x < ex; x++) {
          const i = (y * width + x) * 4
          data[i] = cr
          data[i + 1] = cg
          data[i + 2] = cb
          data[i + 3] = ca
        }
      }
    }
  }
}

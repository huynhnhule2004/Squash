// D54 — khung cắt kiểu Zalo: khung hiện sẵn cả ảnh, kéo góc / cạnh để co giãn, kéo bên trong để di chuyển,
// khoá tỉ lệ tuỳ chọn. Thuần (không DOM) để unit test; toạ độ là toạ độ khung ảnh hiện tại.
import type { Point, Rect } from './shapes'

export type Handle = 'move' | 'n' | 's' | 'e' | 'w' | 'nw' | 'ne' | 'sw' | 'se'

/** Tỉ lệ khung cắt: null = tự do; 'original' = theo tỉ lệ khung ảnh hiện tại. */
export type Aspect = null | 'original' | number

export const ASPECTS: { id: string; value: Aspect }[] = [
  { id: 'free', value: null },
  { id: 'original', value: 'original' },
  { id: 'r11', value: 1 },
  { id: 'r43', value: 4 / 3 },
  { id: 'r34', value: 3 / 4 },
  { id: 'r169', value: 16 / 9 },
]

export const HANDLE_CURSOR: Record<Handle, string> = {
  move: 'move',
  n: 'ns-resize',
  s: 'ns-resize',
  e: 'ew-resize',
  w: 'ew-resize',
  nw: 'nwse-resize',
  se: 'nwse-resize',
  ne: 'nesw-resize',
  sw: 'nesw-resize',
}

export function aspectRatio(a: Aspect, boundsW: number, boundsH: number): number | null {
  if (a === null) return null
  if (a === 'original') return boundsH > 0 ? boundsW / boundsH : null
  return a
}

/** Khung lớn nhất có tỉ lệ `ratio`, nằm giữa vùng w×h (ratio null → cả vùng). */
export function fitAspect(w: number, h: number, ratio: number | null): Rect {
  if (!ratio) return { x: 0, y: 0, w, h }
  let cw = w
  let ch = w / ratio
  if (ch > h) {
    ch = h
    cw = h * ratio
  }
  return { x: (w - cw) / 2, y: (h - ch) / 2, w: cw, h: ch }
}

/**
 * Tay nắm dưới con trỏ. `tol` = bán kính bắt (đơn vị toạ độ ảnh, đã quy đổi từ px màn hình).
 * Góc ưu tiên hơn cạnh; trong khung → move; ngoài → null.
 */
export function hitHandle(r: Rect, p: Point, tol: number): Handle | null {
  const nearL = Math.abs(p.x - r.x) <= tol
  const nearR = Math.abs(p.x - (r.x + r.w)) <= tol
  const nearT = Math.abs(p.y - r.y) <= tol
  const nearB = Math.abs(p.y - (r.y + r.h)) <= tol
  const inX = p.x >= r.x - tol && p.x <= r.x + r.w + tol
  const inY = p.y >= r.y - tol && p.y <= r.y + r.h + tol
  if (nearT && nearL) return 'nw'
  if (nearT && nearR) return 'ne'
  if (nearB && nearL) return 'sw'
  if (nearB && nearR) return 'se'
  if (nearT && inX) return 'n'
  if (nearB && inX) return 's'
  if (nearL && inY) return 'w'
  if (nearR && inY) return 'e'
  if (p.x > r.x && p.x < r.x + r.w && p.y > r.y && p.y < r.y + r.h) return 'move'
  return null
}

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v))

/**
 * Kéo tay nắm `h` của khung `start` tới con trỏ `p` (move: theo độ lệch `p - grab`).
 * Luôn nằm trong [0,0,W,H], không nhỏ hơn `min`, giữ tỉ lệ `ratio` nếu có.
 */
export function dragCrop(
  start: Rect,
  h: Handle,
  p: Point,
  grab: Point,
  W: number,
  H: number,
  ratio: number | null,
  min = 8,
): Rect {
  if (h === 'move') {
    return {
      x: clamp(start.x + p.x - grab.x, 0, W - start.w),
      y: clamp(start.y + p.y - grab.y, 0, H - start.h),
      w: start.w,
      h: start.h,
    }
  }
  const px = clamp(p.x, 0, W)
  const py = clamp(p.y, 0, H)
  let x1 = start.x
  let y1 = start.y
  let x2 = start.x + start.w
  let y2 = start.y + start.h

  if (!ratio) {
    if (h.includes('w')) x1 = Math.min(px, x2 - min)
    if (h.includes('e')) x2 = Math.max(px, x1 + min)
    if (h.includes('n')) y1 = Math.min(py, y2 - min)
    if (h.includes('s')) y2 = Math.max(py, y1 + min)
    return { x: x1, y: y1, w: x2 - x1, h: y2 - y1 }
  }

  if (h.length === 2) {
    // góc: neo góc đối diện, lấy cạnh lớn hơn theo tỉ lệ, rồi co cho vừa vùng ảnh
    const ax = h.includes('w') ? x2 : x1
    const ay = h.includes('n') ? y2 : y1
    const maxW = h.includes('w') ? ax : W - ax
    const maxH = h.includes('n') ? ay : H - ay
    let w = Math.max(Math.abs(px - ax), Math.abs(py - ay) * ratio, min)
    w = Math.min(w, maxW, maxH * ratio)
    const hh = w / ratio
    return { x: h.includes('w') ? ax - w : ax, y: h.includes('n') ? ay - hh : ay, w, h: hh }
  }
  if (h === 'e' || h === 'w') {
    // cạnh dọc: đổi rộng, cao theo tỉ lệ, giữ tâm dọc
    const ax = h === 'w' ? x2 : x1
    const cy = start.y + start.h / 2
    const maxW = h === 'w' ? ax : W - ax
    const maxH = 2 * Math.min(cy, H - cy)
    let w = Math.max(Math.abs(px - ax), min)
    w = Math.min(w, maxW, maxH * ratio)
    const hh = w / ratio
    return { x: h === 'w' ? ax - w : ax, y: cy - hh / 2, w, h: hh }
  }
  // cạnh ngang: đổi cao, rộng theo tỉ lệ, giữ tâm ngang
  const ay = h === 'n' ? y2 : y1
  const cx = start.x + start.w / 2
  const maxH = h === 'n' ? ay : H - ay
  const maxW = 2 * Math.min(cx, W - cx)
  let hh = Math.max(Math.abs(py - ay), min)
  hh = Math.min(hh, maxH, maxW / ratio)
  const w = hh * ratio
  return { x: cx - w / 2, y: h === 'n' ? ay - hh : ay, w, h: hh }
}

/** Khung cắt trùng cả ảnh (không cắt gì) → bỏ qua khi bấm Áp dụng. */
export function isFullFrame(r: Rect, W: number, H: number, eps = 1): boolean {
  return r.x <= eps && r.y <= eps && Math.abs(r.w - W) <= eps * 2 && Math.abs(r.h - H) <= eps * 2
}

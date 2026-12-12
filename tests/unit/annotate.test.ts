import { describe, expect, it } from 'vitest'
import {
  active,
  arrowHead,
  blurBlock,
  canRedo,
  canUndo,
  clampRect,
  emptyHistory,
  isMeaningful,
  normRect,
  pixelate,
  push,
  redo,
  resolve,
  strokeWidths,
  undo,
  type Shape,
  type Step,
} from '@/lib/annotate/shapes'

const ellipse = (x1: number, y1: number, x2: number, y2: number): Shape => ({
  kind: 'ellipse',
  from: { x: x1, y: y1 },
  to: { x: x2, y: y2 },
  color: '#ef4444',
  width: 4,
})

describe('history (D49)', () => {
  it('hoàn tác / làm lại; thêm bước sau hoàn tác thì bỏ nhánh làm lại', () => {
    let h = emptyHistory()
    expect(canUndo(h)).toBe(false)
    h = push(h, { type: 'shape', shape: ellipse(0, 0, 10, 10) })
    h = push(h, { type: 'shape', shape: ellipse(5, 5, 20, 20) })
    expect(active(h)).toHaveLength(2)
    h = undo(h)
    expect(active(h)).toHaveLength(1)
    expect(canRedo(h)).toBe(true)
    h = redo(h)
    expect(active(h)).toHaveLength(2)
    h = undo(undo(undo(h))) // không lùi quá 0
    expect(h.cursor).toBe(0)
    h = redo(h)
    h = push(h, { type: 'crop', rect: { x: 0, y: 0, w: 5, h: 5 } })
    expect(h.steps).toHaveLength(2)
    expect(canRedo(h)).toBe(false)
  })
})

describe('resolve — cắt ảnh', () => {
  it('không cắt → khung = ảnh', () => {
    expect(resolve([], 800, 600).frame).toEqual({ x: 0, y: 0, w: 800, h: 600 })
  })
  it('cắt dịch toạ độ hình vẽ trước đó; cắt lồng nhau cộng dồn; hình vẽ sau cắt giữ nguyên', () => {
    const steps: Step[] = [
      { type: 'shape', shape: ellipse(100, 100, 200, 200) },
      { type: 'crop', rect: { x: 50, y: 40, w: 400, h: 300 } },
      { type: 'crop', rect: { x: 10, y: 10, w: 100, h: 100 } },
      { type: 'shape', shape: ellipse(1, 1, 5, 5) },
    ]
    const r = resolve(steps, 800, 600)
    expect(r.frame).toEqual({ x: 60, y: 50, w: 100, h: 100 })
    expect(r.shapes[0]).toMatchObject({ from: { x: 40, y: 50 }, to: { x: 140, y: 150 } })
    expect(r.shapes[1]).toMatchObject({ from: { x: 1, y: 1 } })
  })
  it('vùng cắt vượt khung bị giới hạn; vùng rỗng bị bỏ qua', () => {
    expect(resolve([{ type: 'crop', rect: { x: 700, y: 500, w: 500, h: 500 } }], 800, 600).frame).toEqual({ x: 700, y: 500, w: 100, h: 100 })
    expect(resolve([{ type: 'crop', rect: { x: 10, y: 10, w: 0, h: 50 } }], 800, 600).frame.w).toBe(800)
  })
})

describe('hình học', () => {
  it('normRect / clampRect', () => {
    expect(normRect({ x: 10, y: 20 }, { x: 2, y: 5 })).toEqual({ x: 2, y: 5, w: 8, h: 15 })
    expect(clampRect({ x: -5, y: -5, w: 20, h: 20 }, 10, 10)).toEqual({ x: 0, y: 0, w: 10, h: 10 })
  })
  it('isMeaningful bỏ cú bấm nhầm', () => {
    expect(isMeaningful(ellipse(0, 0, 1, 1))).toBe(false)
    expect(isMeaningful(ellipse(0, 0, 30, 30))).toBe(true)
    expect(isMeaningful({ kind: 'text', at: { x: 0, y: 0 }, text: '  ', color: '#000', size: 16 })).toBe(false)
    expect(isMeaningful({ kind: 'pen', points: [{ x: 0, y: 0 }], color: '#000', width: 2 })).toBe(false)
    expect(isMeaningful({ kind: 'blur', rect: { x: 0, y: 0, w: 2, h: 50 }, block: 8 })).toBe(false)
  })
  it('độ dày + ô che mờ theo kích thước ảnh (4K to hơn ảnh nhỏ)', () => {
    expect(strokeWidths(400, 300)[0]).toBe(2)
    expect(strokeWidths(3840, 2160)[0]).toBeGreaterThan(strokeWidths(1280, 720)[0])
    expect(blurBlock(3840, 2160)).toBeGreaterThan(blurBlock(800, 600))
    expect(blurBlock(100, 100)).toBe(8)
  })
  it('đầu mũi tên nằm phía sau điểm cuối', () => {
    const [a, b] = arrowHead({ x: 0, y: 0 }, { x: 100, y: 0 }, 4)
    expect(a.x).toBeLessThan(100)
    expect(b.x).toBeLessThan(100)
    expect(Math.sign(a.y)).toBe(-Math.sign(b.y))
  })
})

describe('pixelate — che mờ không đọc lại được', () => {
  it('mỗi ô thành một màu trung bình; ngoài vùng giữ nguyên', () => {
    const w = 8
    const h = 4
    const data = new Uint8ClampedArray(w * h * 4)
    // nửa trái trắng, nửa phải đen; mỗi pixel khác nhau 1 chút để chắc chắn bị san phẳng
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        const i = (y * w + x) * 4
        const v = x < 4 ? 250 - x : x
        data.set([v, v, v, 255], i)
      }
    const before = data.slice()
    pixelate(data, w, h, { x: 0, y: 0, w: 4, h: 4 }, 4)
    const block = new Set<number>()
    for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) block.add(data[(y * w + x) * 4])
    expect(block.size).toBe(1)
    expect(Math.abs([...block][0] - 248.5)).toBeLessThanOrEqual(1)
    // nửa phải không đổi
    for (let y = 0; y < h; y++) for (let x = 4; x < w; x++) expect(data[(y * w + x) * 4]).toBe(before[(y * w + x) * 4])
  })
})

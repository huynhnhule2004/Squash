import { describe, expect, it } from 'vitest'
import { aspectRatio, dragCrop, fitAspect, hitHandle, isFullFrame } from '@/lib/annotate/crop'

const R = { x: 100, y: 100, w: 400, h: 200 }

describe('D54 khung cắt kiểu Zalo', () => {
  it('fitAspect: tự do = cả ảnh; 1:1 nằm giữa', () => {
    expect(fitAspect(1200, 700, null)).toEqual({ x: 0, y: 0, w: 1200, h: 700 })
    expect(fitAspect(1200, 700, 1)).toEqual({ x: 250, y: 0, w: 700, h: 700 })
    expect(aspectRatio('original', 1200, 600)).toBe(2)
  })

  it('hitHandle: góc > cạnh > trong khung > ngoài', () => {
    expect(hitHandle(R, { x: 102, y: 98 }, 10)).toBe('nw')
    expect(hitHandle(R, { x: 500, y: 300 }, 10)).toBe('se')
    expect(hitHandle(R, { x: 300, y: 105 }, 10)).toBe('n')
    expect(hitHandle(R, { x: 495, y: 200 }, 10)).toBe('e')
    expect(hitHandle(R, { x: 300, y: 200 }, 10)).toBe('move')
    expect(hitHandle(R, { x: 50, y: 50 }, 10)).toBeNull()
  })

  it('move: giữ kích thước, không ra ngoài ảnh', () => {
    expect(dragCrop(R, 'move', { x: 2000, y: 2000 }, { x: 300, y: 200 }, 1000, 600, null)).toEqual({ x: 600, y: 400, w: 400, h: 200 })
  })

  it('tự do: kéo góc / cạnh, không lật, không nhỏ hơn min', () => {
    expect(dragCrop(R, 'se', { x: 700, y: 450 }, R, 1000, 600, null)).toEqual({ x: 100, y: 100, w: 600, h: 350 })
    expect(dragCrop(R, 'w', { x: 900, y: 0 }, R, 1000, 600, null)).toEqual({ x: 492, y: 100, w: 8, h: 200 })
    expect(dragCrop(R, 'n', { x: 0, y: -50 }, R, 1000, 600, null)).toEqual({ x: 100, y: 0, w: 400, h: 300 })
  })

  it('khoá tỉ lệ: góc + cạnh giữ đúng tỉ lệ và nằm trong ảnh', () => {
    const sq = { x: 100, y: 100, w: 200, h: 200 }
    const a = dragCrop(sq, 'se', { x: 900, y: 350 }, sq, 1000, 600, 1)
    expect(a.w).toBeCloseTo(a.h)
    expect(a.y + a.h).toBeLessThanOrEqual(600)
    const b = dragCrop(sq, 'e', { x: 400, y: 0 }, sq, 1000, 600, 1)
    expect(b).toEqual({ x: 100, y: 50, w: 300, h: 300 })
    const c = dragCrop(sq, 'n', { x: 0, y: -999 }, sq, 1000, 600, 2)
    expect(c.w / c.h).toBeCloseTo(2)
    expect(c.y).toBeGreaterThanOrEqual(0)
    expect(c.x).toBeGreaterThanOrEqual(0)
  })

  it('isFullFrame', () => {
    expect(isFullFrame({ x: 0, y: 0, w: 1200, h: 700 }, 1200, 700)).toBe(true)
    expect(isFullFrame({ x: 40, y: 0, w: 1160, h: 700 }, 1200, 700)).toBe(false)
  })
})

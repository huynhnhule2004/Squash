import { describe, expect, it } from 'vitest'
import { badgeVars, hexToOklch, parseHex } from '@/lib/color-badge'

// D56 — tương phản chữ/nền của badge màu tuỳ ý (WCAG), tính lại độc lập để kiểm công thức của bản design.
function oklchToSrgb(L: number, C: number, H: number): [number, number, number] {
  const a = C * Math.cos((H * Math.PI) / 180)
  const b = C * Math.sin((H * Math.PI) / 180)
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3
  const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3
  const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3
  const lin = [
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
  ]
  return lin.map((v) => Math.min(1, Math.max(0, v))) as [number, number, number]
}
const lum = ([r, g, b]: number[]) => 0.2126 * r + 0.7152 * g + 0.0722 * b
const contrast = (x: number, y: number) => (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05)
const toLin = (v: number) => (v / 255 <= 0.04045 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4)
const parseOklch = (s: string) =>
  s
    .match(/oklch\(([\d.]+) ([\d.]+) ([\d.]+)/)!
    .slice(1)
    .map(Number) as [number, number, number]

/** Nền badge (hex + alpha, hoặc oklch(… / a)) phủ lên nền trang. */
function bgOver(css: string, page: number[]) {
  let c: number[]
  let a: number
  if (css.startsWith('#')) {
    c = parseHex(css.slice(0, 7)).map(toLin)
    a = parseInt(css.slice(7, 9), 16) / 255
  } else {
    c = oklchToSrgb(...parseOklch(css))
    a = Number(css.match(/\/ ([\d.]+)\)/)![1])
  }
  return c.map((v, i) => v * a + page[i] * (1 - a))
}

describe('badgeVars (D56)', () => {
  it('mã sai → xám, hex 3 ký tự được mở rộng', () => {
    expect(parseHex('zzz')).toEqual([0x6b, 0x72, 0x80])
    expect(parseHex('#f00')).toEqual([255, 0, 0])
    expect(hexToOklch('#ffffff').l).toBeCloseTo(1, 3)
  })

  it('đủ 8 biến cho sáng / tối', () => {
    expect(Object.keys(badgeVars('#3b82f6')).sort()).toEqual([
      '--b-bd',
      '--b-bd-d',
      '--b-bg',
      '--b-bg-d',
      '--b-dot',
      '--b-dot-d',
      '--b-fg',
      '--b-fg-d',
    ])
  })

  it('4.096 màu: chữ / nền ≥ 4.5:1 trên nền trang sáng và tối (cả trắng, vàng chanh)', () => {
    const pageLight = oklchToSrgb(0.99, 0.002, 75)
    const pageDark = oklchToSrgb(0.165, 0.006, 60)
    let minL = 99
    let minD = 99
    for (let r = 0; r <= 255; r += 17)
      for (let g = 0; g <= 255; g += 17)
        for (let b = 0; b <= 255; b += 17) {
          const hex = '#' + [r, g, b].map((x) => x.toString(16).padStart(2, '0')).join('')
          const v = badgeVars(hex)
          minL = Math.min(minL, contrast(lum(oklchToSrgb(...parseOklch(v['--b-fg']))), lum(bgOver(v['--b-bg'], pageLight))))
          minD = Math.min(minD, contrast(lum(oklchToSrgb(...parseOklch(v['--b-fg-d']))), lum(bgOver(v['--b-bg-d'], pageDark))))
        }
    console.info(`badge contrast min: light ${minL.toFixed(2)}, dark ${minD.toFixed(2)}`)
    expect(minL).toBeGreaterThanOrEqual(4.5)
    expect(minD).toBeGreaterThanOrEqual(4.5)
  })
})

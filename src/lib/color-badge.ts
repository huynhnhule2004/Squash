// D56 — màu badge cho màu người dùng tự chọn (hex bất kỳ), đọc được trên nền sáng lẫn tối.
// Giữ HUE (chroma có giới hạn), tự đặt ĐỘ SÁNG chữ: sáng oklch(0.45 …) / tối oklch(0.85 …);
// nền = hex 12% alpha / (tối) màu gốc kẹp L ≤ 0.6, 18% alpha, viền 25% / 30% (màu quá sáng / quá tối dùng viền đậm / sáng hơn);
// chấm = màu gốc, L kẹp [0.30, 0.80] / [0.60, 0.95]. Công thức từ bản design (đã kiểm 4.096 màu: ≥ 5.4:1 / 7.2:1).

function srgbToLinear(v: number) {
  v /= 255
  return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4)
}

export function parseHex(hex: string): [number, number, number] {
  let h = String(hex || '')
    .trim()
    .replace('#', '')
  if (h.length === 3)
    h = h
      .split('')
      .map((x) => x + x)
      .join('')
  if (!/^[0-9a-f]{6}$/i.test(h)) h = '6b7280' // mã sai → xám
  return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16)) as [number, number, number]
}

export function hexToOklch(hex: string) {
  const [r, g, b] = parseHex(hex).map(srgbToLinear)
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b)
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b)
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b)
  const L = 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s
  const A = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s
  const B = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s
  const C = Math.sqrt(A * A + B * B)
  let H = (Math.atan2(B, A) * 180) / Math.PI
  if (H < 0) H += 360
  return { l: L, c: C, h: C < 1e-4 ? 0 : H }
}

const r3 = (n: number) => Math.round(n * 1000) / 1000
const clamp = (n: number, a: number, b: number) => Math.min(b, Math.max(a, n))
const alpha = (a: number) =>
  Math.round(a * 255)
    .toString(16)
    .padStart(2, '0')

export function badgeVars(hex: string): Record<string, string> {
  const [r, g, b] = parseHex(hex)
  const base = '#' + [r, g, b].map((x) => x.toString(16).padStart(2, '0')).join('')
  const { l, c, h } = hexToOklch(base)
  return {
    '--b-fg': `oklch(0.45 ${r3(Math.min(c, 0.15))} ${r3(h)})`,
    '--b-bg': base + alpha(0.12),
    '--b-bd': l > 0.85 ? `oklch(0.8 ${r3(c)} ${r3(h)} / 0.6)` : base + alpha(0.25), // màu rất sáng: viền đậm hơn
    '--b-dot': `oklch(${r3(clamp(l, 0.3, 0.8))} ${r3(c)} ${r3(h)})`,
    '--b-fg-d': `oklch(0.85 ${r3(Math.min(c, 0.12))} ${r3(h)})`,
    // tối: màu gốc quá sáng (trắng, vàng chanh…) làm nền badge sáng lên, chữ 0.85 chìm (chỉ ~2.8:1) → kẹp L của nền ≤ 0.6
    '--b-bg-d': `oklch(${r3(Math.min(l, 0.6))} ${r3(c)} ${r3(h)} / 0.18)`,
    '--b-bd-d': l < 0.35 ? `oklch(0.6 ${r3(c)} ${r3(h)} / 0.45)` : base + alpha(0.3), // màu rất tối: viền sáng hơn
    '--b-dot-d': `oklch(${r3(clamp(l, 0.6, 0.95))} ${r3(c)} ${r3(h)})`,
  }
}

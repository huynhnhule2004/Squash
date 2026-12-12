// D49 — vẽ ảnh + chú thích lên canvas (client). Dùng chung cho xem trước và xuất file.
import { arrowHead, pixelate, resolve, type Shape, type Step } from './shapes'

/**
 * Vẽ toàn bộ lên `ctx` ở toạ độ ảnh: canvas phải có kích thước = khung sau cắt.
 * Che mờ áp lên phần đã vẽ trước nó (ảnh + hình trước) — đúng thứ tự người dùng thao tác.
 */
export function renderTo(ctx: CanvasRenderingContext2D, img: CanvasImageSource, imgW: number, imgH: number, steps: Step[], extra?: Shape) {
  const { frame, shapes } = resolve(steps, imgW, imgH)
  const all = extra ? [...shapes, extra] : shapes
  ctx.save()
  ctx.clearRect(0, 0, frame.w, frame.h)
  ctx.drawImage(img, frame.x, frame.y, frame.w, frame.h, 0, 0, frame.w, frame.h)
  for (const s of all) drawShape(ctx, s, frame.w, frame.h)
  ctx.restore()
  return frame
}

export function drawShape(ctx: CanvasRenderingContext2D, s: Shape, w: number, h: number) {
  if (s.kind === 'blur') {
    const x = Math.max(0, Math.floor(s.rect.x))
    const y = Math.max(0, Math.floor(s.rect.y))
    const rw = Math.min(w - x, Math.ceil(s.rect.w))
    const rh = Math.min(h - y, Math.ceil(s.rect.h))
    if (rw < 1 || rh < 1) return
    const data = ctx.getImageData(x, y, rw, rh)
    pixelate(data.data, rw, rh, { x: 0, y: 0, w: rw, h: rh }, s.block)
    ctx.putImageData(data, x, y)
    return
  }
  ctx.save()
  ctx.lineJoin = 'round'
  ctx.lineCap = 'round'
  if (s.kind === 'text') {
    ctx.fillStyle = s.color
    ctx.font = `600 ${s.size}px ui-sans-serif, system-ui, sans-serif`
    ctx.textBaseline = 'top'
    // viền trắng mỏng để chữ đọc được trên mọi nền ảnh
    ctx.lineWidth = Math.max(2, s.size / 8)
    ctx.strokeStyle = 'rgba(255,255,255,0.9)'
    const lines = s.text.split('\n')
    lines.forEach((line, i) => {
      ctx.strokeText(line, s.at.x, s.at.y + i * s.size * 1.2)
      ctx.fillText(line, s.at.x, s.at.y + i * s.size * 1.2)
    })
    ctx.restore()
    return
  }
  ctx.strokeStyle = s.color
  ctx.lineWidth = s.width
  ctx.beginPath()
  if (s.kind === 'pen') {
    s.points.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)))
    ctx.stroke()
  } else if (s.kind === 'rect') {
    ctx.strokeRect(Math.min(s.from.x, s.to.x), Math.min(s.from.y, s.to.y), Math.abs(s.to.x - s.from.x), Math.abs(s.to.y - s.from.y))
  } else if (s.kind === 'ellipse') {
    const cx = (s.from.x + s.to.x) / 2
    const cy = (s.from.y + s.to.y) / 2
    ctx.ellipse(cx, cy, Math.abs(s.to.x - s.from.x) / 2, Math.abs(s.to.y - s.from.y) / 2, 0, 0, Math.PI * 2)
    ctx.stroke()
  } else if (s.kind === 'arrow') {
    ctx.moveTo(s.from.x, s.from.y)
    ctx.lineTo(s.to.x, s.to.y)
    const [a, b] = arrowHead(s.from, s.to, s.width)
    ctx.moveTo(a.x, a.y)
    ctx.lineTo(s.to.x, s.to.y)
    ctx.lineTo(b.x, b.y)
    ctx.stroke()
  }
  ctx.restore()
}

/** Xuất file: PNG, quá giới hạn thì JPEG 0.9 (ảnh chụp màn hình 4K PNG có thể > 20MB). */
export async function exportImage(canvas: HTMLCanvasElement, maxBytes: number): Promise<Blob> {
  const toBlob = (type: string, q?: number) =>
    new Promise<Blob>((res, rej) => canvas.toBlob((b) => (b ? res(b) : rej(new Error('toBlob failed'))), type, q))
  const png = await toBlob('image/png')
  if (png.size <= maxBytes) return png
  return toBlob('image/jpeg', 0.9)
}

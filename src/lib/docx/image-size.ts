// Đọc kích thước ảnh (px) từ header file — để đặt khung ảnh trong .docx đúng tỉ lệ (D58). Không cần thư viện.

export type ImageSize = { width: number; height: number }

export function imageSize(buf: Buffer): ImageSize | null {
  // PNG: IHDR ở byte 16–23
  if (buf.length >= 24 && buf[0] === 0x89 && buf.subarray(1, 4).toString('ascii') === 'PNG') {
    return ok(buf.readUInt32BE(16), buf.readUInt32BE(20))
  }
  // GIF: byte 6–9 little-endian
  if (buf.length >= 10 && buf.subarray(0, 3).toString('ascii') === 'GIF') {
    return ok(buf.readUInt16LE(6), buf.readUInt16LE(8))
  }
  // WEBP: RIFF....WEBP + VP8 / VP8L / VP8X
  if (buf.length >= 30 && buf.subarray(0, 4).toString('ascii') === 'RIFF' && buf.subarray(8, 12).toString('ascii') === 'WEBP') {
    const chunk = buf.subarray(12, 16).toString('ascii')
    if (chunk === 'VP8 ') return ok(buf.readUInt16LE(26) & 0x3fff, buf.readUInt16LE(28) & 0x3fff)
    if (chunk === 'VP8L') {
      const b = buf.readUInt32LE(21)
      return ok((b & 0x3fff) + 1, ((b >> 14) & 0x3fff) + 1)
    }
    if (chunk === 'VP8X') return ok(1 + buf.readUIntLE(24, 3), 1 + buf.readUIntLE(27, 3))
    return null
  }
  // JPEG: tìm marker SOFn
  if (buf.length >= 4 && buf[0] === 0xff && buf[1] === 0xd8) {
    let i = 2
    while (i + 9 < buf.length) {
      if (buf[i] !== 0xff) {
        i++
        continue
      }
      const marker = buf[i + 1]
      if (marker === 0xd8 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) {
        i += 2
        continue
      }
      const len = buf.readUInt16BE(i + 2)
      const isSof = marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc
      if (isSof) return ok(buf.readUInt16BE(i + 7), buf.readUInt16BE(i + 5))
      i += 2 + len
    }
  }
  return null
}

function ok(width: number, height: number): ImageSize | null {
  return width > 0 && height > 0 && width < 100_000 && height < 100_000 ? { width, height } : null
}

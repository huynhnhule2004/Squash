import { describe, expect, it } from 'vitest'
import { imageSize } from '@/lib/docx/image-size'
import { readDocx } from '@/lib/docx/read'
import { fitEmu, writeDocx } from '@/lib/docx/write'
import { PNG } from '../fixtures/docx'

// D58 — export Word: ghi đúng định dạng mà bộ import Word đọc lại được.

function png(w: number, h: number) {
  const b = Buffer.from(PNG)
  b.writeUInt32BE(w, 16)
  b.writeUInt32BE(h, 20)
  return b
}

describe('imageSize', () => {
  it('đọc PNG / GIF / JPEG; dữ liệu lạ → null', () => {
    expect(imageSize(png(1920, 1080))).toEqual({ width: 1920, height: 1080 })
    const gif = Buffer.from('GIF89a\x40\x01\xf0\x00', 'latin1')
    expect(imageSize(gif)).toEqual({ width: 320, height: 240 })
    // JPEG tối thiểu: SOI, APP0 (len 4), SOF0 (h=200, w=300)
    const jpg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x04, 0x00, 0x00, 0xff, 0xc0, 0x00, 0x11, 0x08, 0x00, 0xc8, 0x01, 0x2c, 0x03, 0, 0, 0, 0])
    expect(imageSize(jpg)).toEqual({ width: 300, height: 200 })
    expect(imageSize(Buffer.from('xin chào'))).toBeNull()
  })

  it('khung ảnh giữ tỉ lệ, không vượt bề rộng trang', () => {
    const big = fitEmu(png(3840, 2160))
    expect(big.cx).toBe(5_943_600)
    expect(Math.abs(big.cx / big.cy - 16 / 9)).toBeLessThan(0.01)
    const small = fitEmu(png(100, 50))
    expect(small).toEqual({ cx: 952_500, cy: 476_250 })
  })
})

describe('writeDocx → readDocx (vòng tròn)', () => {
  it('đọc lại đủ bug, đúng tiêu đề, trường nhiều dòng, ký tự đặc biệt và ảnh của từng bug', async () => {
    const buf = await writeDocx({
      title: 'Dự án <OVF> & bạn bè',
      subtitle: '3 bug · xuất ngày 12/12/2026',
      note: 'Có 1 ảnh không nhúng',
      bugs: [
        {
          title: 'Tràn chữ ở nút "Đăng ký"',
          fields: [
            { label: 'ID', value: 'OVF-1' },
            { label: 'Trạng thái', value: 'New' },
            { label: 'Các bước', value: '1. Mở trang /register\n2. Bấm nút: Đăng ký' },
            { label: 'Ghi chú', value: '' },
          ],
          imageFields: [{ label: 'Evidence', images: [{ data: png(800, 600), mime: 'image/png' }, { data: png(10, 10), mime: 'image/png' }], links: [] }],
        },
        {
          title: 'Lỗi 500 khi gửi form',
          fields: [
            { label: 'ID', value: 'OVF-2' },
            { label: 'Trạng thái', value: 'Fixed' },
          ],
          imageFields: [{ label: 'Evidence', images: [], links: [] }],
        },
        {
          title: 'Ảnh đại diện bị méo',
          fields: [
            { label: 'ID', value: 'OVF-3' },
            { label: 'Ghi chú', value: 'a < b && c > d' },
          ],
          imageFields: [{ label: 'Evidence', images: [{ data: png(50, 50), mime: 'image/png' }], links: ['http://x/api/files/abc'] }],
        },
      ],
    })
    const [sheet] = await readDocx(buf)
    const [headers, ...rows] = sheet.rows
    expect(rows).toHaveLength(3)
    const col = (h: string) => headers.indexOf(h)
    expect(rows.map((r) => r[col('Tiêu đề')])).toEqual(['Tràn chữ ở nút "Đăng ký"', 'Lỗi 500 khi gửi form', 'Ảnh đại diện bị méo'])
    expect(rows.map((r) => r[col('ID')])).toEqual(['OVF-1', 'OVF-2', 'OVF-3'])
    expect(rows[0][col('Các bước')]).toBe('1. Mở trang /register\n2. Bấm nút: Đăng ký')
    expect(rows[2][col('Ghi chú')]).toBe('a < b && c > d')
    // ảnh gắn đúng bug: bug 1 có 2 ảnh, bug 3 có 1 ảnh
    const imgRows = sheet.images.map((i) => i.row)
    expect(imgRows.filter((r) => r === 1)).toHaveLength(2)
    expect(imgRows.filter((r) => r === 3)).toHaveLength(1)
    expect(sheet.images).toHaveLength(3)
  })
})

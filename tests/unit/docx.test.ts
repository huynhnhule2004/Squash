import { describe, expect, it } from 'vitest'
import { fieldLine, groupBlocks, parseDocumentXml, readDocx } from '@/lib/docx/read'
import { ImportLimitError } from '@/lib/excel/limits'
import { IMPORT_LIMITS } from '@/lib/excel/limits'
import { PNG, buildDocx, ovstemSample } from '../fixtures/docx'

describe('fieldLine (D51)', () => {
  it('nhận "- Field: value", bỏ bước / URL / câu dài', () => {
    expect(fieldLine('- Data (URL): https://a.com/x')).toEqual({ label: 'Data (URL)', value: 'https://a.com/x' })
    expect(fieldLine('• Severity：High')).toEqual({ label: 'Severity', value: 'High' })
    expect(fieldLine('Expected result:')).toEqual({ label: 'Expected result', value: '' })
    expect(fieldLine('Bước 2: Đổi ngôn ngữ')).toBeNull()
    expect(fieldLine('1. Mở trang')).toBeNull()
    expect(fieldLine('https://a.com')).toBeNull()
    expect(fieldLine('Khi bấm vào nút này thì hệ thống báo lỗi: 500')).toBeNull()
  })
})

describe('readDocx (D51)', () => {
  it('file mẫu ovstem: đúng 3 bug, đúng trường, ảnh theo bug, bỏ lời mở đầu + logo', async () => {
    const [sheet] = await readDocx(await buildDocx(ovstemSample()))
    const [headers, ...rows] = sheet.rows
    expect(headers).toEqual([
      'Tiêu đề', 'Module', 'Steps', 'Expected result', 'Actual result', 'Severity', 'Environment', 'Data (URL)', 'Test date', 'Evidence', 'Round', 'Status note',
    ])
    expect(rows).toHaveLength(3)
    const col = (r: number, h: string) => rows[r][headers.indexOf(h)]
    expect(col(0, 'Tiêu đề')).toBe('Tràn chữ ở nút Đăng ký')
    expect(col(0, 'Steps')).toBe('1. Mở trang /register\nBước 2: Đổi ngôn ngữ sang Tiếng Việt')
    expect(col(0, 'Data (URL)')).toBe('https://staging.example.com/register')
    expect(col(1, 'Severity')).toBe('Critical') // danh sách tự động của Word (không có "-")
    expect(col(1, 'Status note')).toBe('Lưu ý: chỉ lỗi khi đính kèm file')
    expect(col(2, 'Environment')).toBeNull()
    // ảnh: bug 1 → 1, bug 2 → 2, bug 3 → 0; logo phần mở đầu bị bỏ
    const byRow = sheet.images.reduce<Record<number, number>>((a, i) => ({ ...a, [i.row]: (a[i.row] ?? 0) + 1 }), {})
    expect(byRow).toEqual({ 1: 1, 2: 2 })
    expect(sheet.images[0].mime).toBe('image/png')
  })

  it('không có heading: ranh giới = trường lặp lại; không cột tiêu đề', async () => {
    const [sheet] = await readDocx(
      await buildDocx([
        { p: '- Module: A' },
        { p: '- Actual result: x' },
        { p: '- Module: B' },
        { p: '- Actual result: y' },
      ]),
    )
    expect(sheet.rows).toEqual([['Module', 'Actual result'], ['A', 'x'], ['B', 'y']])
  })

  it('bảng 2 cột: mỗi bảng một bug', async () => {
    const [sheet] = await readDocx(
      await buildDocx([
        { table: [['Module', 'Đăng nhập'], ['Severity:', 'High'], ['Steps', 'B1\nB2']] },
        { p: '' },
        { table: [['Module', 'Giỏ hàng'], ['Severity', 'Low']] },
        { img: PNG },
      ]),
    )
    expect(sheet.rows).toEqual([['Module', 'Severity', 'Steps'], ['Đăng nhập', 'High', 'B1\nB2'], ['Giỏ hàng', 'Low', null]])
    expect(sheet.images.map((i) => i.row)).toEqual([2])
  })

  it('ký tự đặc biệt XML + tab', () => {
    const nodes = parseDocumentXml('<w:document><w:body><w:p><w:r><w:t>A &amp; B &lt;x&gt;</w:t><w:tab/><w:t>C</w:t></w:r></w:p><w:p/></w:body></w:document>')
    expect(nodes).toEqual([{ kind: 'p', text: 'A & B <x>\tC', heading: false, list: false, images: [] }])
    expect(groupBlocks(nodes).blocks).toEqual([])
  })

  it('giới hạn D36: quá nhiều ảnh / không phải docx', async () => {
    const buf = await buildDocx([{ p: '- Module: A' }, { img: PNG }, { img: PNG }, { img: PNG }])
    await expect(readDocx(buf, { ...IMPORT_LIMITS, maxImages: 2 })).rejects.toBeInstanceOf(ImportLimitError)
    await expect(readDocx(Buffer.from('PK not really'))).rejects.toBeTruthy()
  })
})

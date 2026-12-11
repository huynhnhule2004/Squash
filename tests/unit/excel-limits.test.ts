import ExcelJS from 'exceljs'
import { describe, expect, it } from 'vitest'
import { ImportLimitError, assertZipWithinLimits } from '@/lib/excel/limits'
import { readXlsx } from '@/lib/excel/read'
import { writeCsv } from '@/lib/excel/write'

describe('chống file import độc (security review #3)', () => {
  it('xlsx vài KB có 1 ô ở XFD1048576: đọc nhanh, không cấp phát 1M×16K ô', async () => {
    const wb = new ExcelJS.Workbook()
    const ws = wb.addWorksheet('S')
    ws.getCell('A1').value = 'Tiêu đề'
    ws.getCell('B1').value = 'Ghi chú'
    ws.getCell('A2').value = 'Bug 1'
    ws.getCell('XFD1048576').value = 'x'
    const buf = Buffer.from(await wb.xlsx.writeBuffer())
    expect(buf.length).toBeLessThan(20_000)
    const t = performance.now()
    const [s] = await readXlsx(buf)
    expect(performance.now() - t).toBeLessThan(3000)
    // ô ở cột XFD (> 200) bị bỏ qua → chỉ còn dữ liệu thật, không cấp phát bảng khổng lồ
    expect(s.rows).toEqual([['Tiêu đề', 'Ghi chú'], ['Bug 1', null]])
  })

  it('quá 20.000 dòng có dữ liệu → ImportLimitError', async () => {
    const wb = new ExcelJS.Workbook()
    const ws = wb.addWorksheet('S')
    for (let r = 1; r <= 20_100; r++) ws.getCell(r, 1).value = r
    const err = await readXlsx(Buffer.from(await wb.xlsx.writeBuffer())).catch((e) => e)
    expect(err).toBeInstanceOf(ImportLimitError)
  })

  it('cột quá xa (XFD) trong vùng dòng hợp lệ bị bỏ qua thay vì cấp phát', async () => {
    const wb = new ExcelJS.Workbook()
    const ws = wb.addWorksheet('S')
    ws.getCell('A1').value = 'Tiêu đề'
    ws.getCell('A2').value = 'Bug 1'
    ws.getCell('XFD2').value = 'xa'
    const [s] = await readXlsx(Buffer.from(await wb.xlsx.writeBuffer()))
    expect(s.rows).toEqual([['Tiêu đề'], ['Bug 1']])
  })

  it('zip có tổng kích thước giải nén quá lớn → từ chối trước khi nạp', async () => {
    const wb = new ExcelJS.Workbook()
    wb.addWorksheet('S').getCell('A1').value = 'x'
    const buf = Buffer.from(await wb.xlsx.writeBuffer())
    expect(() => assertZipWithinLimits(buf, { maxUncompressedBytes: 100, maxZipEntries: 5000, maxSheets: 50, maxRows: 1, maxCols: 1, maxImages: 1, maxImageBytesTotal: 1 })).toThrow(ImportLimitError)
    expect(() => assertZipWithinLimits(Buffer.from('not a zip at all, definitely'))).toThrow(ImportLimitError)
  })
})

describe('CSV export chống formula injection (security review #4)', () => {
  it('ô bắt đầu bằng = + - @ tab CR được thêm dấu nháy đơn', () => {
    const csv = writeCsv(
      [{ header: 'A' }],
      [[{ value: '=HYPERLINK("https://evil")' }], [{ value: '+1' }], [{ value: '-2' }], [{ value: '@SUM(A1)' }], [{ value: '\tx' }], [{ value: 'bình thường' }], [{ value: -5 }]],
    ).toString('utf8')
    const lines = csv.replace(/^﻿/, '').split('\r\n')
    expect(lines.slice(1, 8)).toEqual([`"'=HYPERLINK(""https://evil"")"`, "'+1", "'-2", "'@SUM(A1)", "'\tx", 'bình thường', '-5'])
  })
})

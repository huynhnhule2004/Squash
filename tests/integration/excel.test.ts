import { existsSync, readFileSync } from 'node:fs'
import path from 'node:path'
import ExcelJS from 'exceljs'
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { prisma } from '@/lib/db'
import { readCsv } from '@/lib/excel/read'
import { SKIP, sys, suggestMapping } from '@/lib/excel/suggest'
import { exportIssues } from '@/lib/services/export'
import { commitImport, parseImport, previewImport } from '@/lib/services/import'
import * as issues from '@/lib/services/issues'
import { listIssues } from '@/lib/services/issue-list'
import { listIssuesQuery } from '@/lib/validators/list'
import type { ImportMapping } from '@/lib/validators/import'
import { ovfriendsLike, qaFeedbackLike } from '../fixtures/make-fixtures'
import { addMember, makeProject, makeUser, resetDb } from './helpers'

// getTranslations của next-intl cần request context — trong test trả về key/locale cố định
vi.mock('next-intl/server', async () => {
  const vi_ = JSON.parse(readFileSync(path.resolve('messages/vi.json'), 'utf8'))
  return {
    getTranslations: async (opts?: { namespace?: string }) => (k: string) => {
      const ns = opts?.namespace
      return ns ? (vi_[ns]?.[k] ?? k) : k
    },
  }
})

beforeEach(resetDb)
afterAll(() => prisma.$disconnect())

async function importAll(actor: { id: string }, key: string, buffer: Buffer, fileName: string, extra: Partial<ImportMapping> = {}, valueOverrides: ImportMapping['values'] = {}) {
  const parsed = await parseImport(actor, key, { fileName, data: buffer })
  const sheets = parsed.sheets.map((s) => s.name)
  const first = parsed.sheets[0]
  const base = { fileId: parsed.fileId, sheets, headerRow: first.headerRow }
  // Bước 2: gợi ý map cột
  const pre = await previewImport(actor, key, { ...base, mapping: { columns: {}, values: {}, newFields: {}, sheetField: null } })
  const mapping: ImportMapping = { columns: pre.suggested, values: valueOverrides, newFields: {}, sheetField: null, ...extra }
  // Bước 3–4: preview với mapping, nhận gợi ý map giá trị
  const pv = await previewImport(actor, key, { ...base, mapping })
  for (const vm of pv.valueMaps) {
    mapping.values[vm.target] ??= {}
    for (const v of vm.values) if (v.suggestion && !mapping.values[vm.target][v.raw]) mapping.values[vm.target][v.raw] = v.suggestion
  }
  const preview = await previewImport(actor, key, { ...base, mapping })
  const r = await commitImport(actor, key, { ...base, mapping, onError: 'skip', labels: { originalAssignee: 'Người được giao gốc' } })
  return { parsed, preview, mapping, result: r }
}

describe('gợi ý map cột', () => {
  it('header thật → trường đúng (bỏ dấu, bỏ ngoặc, hai thứ tiếng)', () => {
    const fields = [
      { key: 'severity', label: 'Mức độ (Severity)' },
      { key: 'module_vi_tri', label: 'Module / Vị trí' },
      { key: 'ket_qua_thuc_te', label: 'Kết quả thực tế' },
      { key: 'priority', label: 'Priority' },
    ]
    const m = suggestMapping(['STT', 'Mức độ (Severity)', 'MODULE / VI TRI', 'Kết quả thực tế', 'Mô tả lỗi', 'Trạng thái', 'Người xử lý', 'Title', 'Status', 'Bug ID', 'Xyz'], fields)
    expect(m['Mức độ (Severity)']).toBe('severity')
    expect(m['MODULE / VI TRI']).toBe('module_vi_tri')
    expect(m['Kết quả thực tế']).toBe('ket_qua_thuc_te')
    expect(m['Mô tả lỗi']).toBe(sys('title'))
    expect(m['Trạng thái']).toBe(sys('status'))
    expect(m['Người xử lý']).toBe(sys('assignee'))
    expect(m['STT']).toBe(SKIP)
    expect(m['Bug ID']).toBe(SKIP)
    expect(m['Xyz']).toBe(SKIP)
    // Title/Status (tiếng Anh) đã bị dùng bởi cột tiếng Việt trước → bỏ qua, không map trùng
    expect(m['Title']).toBe(SKIP)
  })

  it('D43: header tiếng Việt → template tên tiếng Anh (Web QA) qua từ đồng nghĩa', () => {
    const fields = [
      { key: 'screen', label: 'Screen' },
      { key: 'steps_to_reproduce', label: 'Steps to reproduce' },
      { key: 'test_data', label: 'Test data' },
      { key: 'expected_result', label: 'Expected result' },
      { key: 'actual_result', label: 'Actual result' },
      { key: 'evidence', label: 'Evidence' },
      { key: 'test_environment', label: 'Test environment' },
      { key: 'priority', label: 'Priority' },
      { key: 'type', label: 'Type' },
      { key: 'test_date', label: 'Test date' },
    ]
    const headers = ['STT', 'Màn hình', 'Mô tả lỗi', 'Các bước', 'Kết quả mong muốn', 'Kết quả thực tế', 'Mức độ', 'Trạng thái', 'Hình ảnh', 'Môi trường', 'Ngày test', 'Loại lỗi']
    const m = suggestMapping(headers, fields)
    expect(m).toMatchObject({
      STT: SKIP,
      'Màn hình': 'screen',
      'Mô tả lỗi': sys('title'),
      'Các bước': 'steps_to_reproduce',
      'Kết quả mong muốn': 'expected_result',
      'Kết quả thực tế': 'actual_result',
      'Mức độ': 'priority',
      'Trạng thái': sys('status'),
      'Hình ảnh': 'evidence',
      'Môi trường': 'test_environment',
      'Ngày test': 'test_date',
      'Loại lỗi': 'type',
    })
    // tên trùng khớp thẳng vẫn thắng từ đồng nghĩa; trạng thái không bị nhầm sang trường khác
    const m2 = suggestMapping(['Severity', 'Mức độ', 'Trạng thái'], [{ key: 'severity', label: 'Severity' }, { key: 'priority', label: 'Priority' }])
    expect(m2).toMatchObject({ Severity: 'severity', 'Mức độ': 'priority', 'Trạng thái': sys('status') })
  })

  it('CSV có BOM, dấu ; và ngoặc kép xuống dòng', () => {
    const csv = Buffer.from('﻿Tiêu đề;Ghi chú\r\n"Tràn chữ";"dòng 1\r\ndòng 2"\r\n;\r\n', 'utf8')
    const [s] = readCsv(csv)
    expect(s.rows[0]).toEqual(['Tiêu đề', 'Ghi chú'])
    expect(s.rows[1]).toEqual(['Tràn chữ', 'dòng 1\r\ndòng 2'])
  })
})

describe('import file test case (D44)', () => {
  it('sheet tổng quan bị bỏ, dòng tiêu đề lớn gộp ô không bị nhầm là header, "Kết quả" (Pass/Fail) không map vào Actual result', async () => {
    const owner = await makeUser()
    await makeProject(owner, { key: 'TCX', template: 'web-qa' })
    const wb = new ExcelJS.Workbook()
    const sum = wb.addWorksheet('Tổng quan')
    sum.getCell('B2').value = 'M06 — TỔNG QUAN'
    sum.addRow([null, 'Tổng số test case', 3])
    sum.addRow([null, 'Giai đoạn', 'Tổng', 'P0', 'P1'])
    sum.addRow([null, '1. Tạo kỳ', 3, 2, 1])
    const tc = wb.addWorksheet('Test cases')
    tc.addRow(['M06 — BỘ TEST CASE LUỒNG ĐẦY ĐỦ'])
    tc.mergeCells('A1:G1')
    tc.addRow(['Tổng 3 test case'])
    tc.mergeCells('A2:G2')
    tc.addRow([])
    tc.addRow(['Mã TC', 'Màn hình', 'Các bước', 'Mong đợi', 'Ưu tiên', 'Kết quả', 'Ghi chú'])
    tc.addRow(['TC-1', 'Kỳ đánh giá', '1. Mở', 'Hiện danh sách', 'P0', null, 'ghi chú'])
    tc.addRow(['TC-2', 'Kỳ đánh giá', '1. Tạo', 'Tạo được', 'P1', null, null])
    tc.addRow(['TC-3', 'Hội đồng', '1. Duyệt', 'Duyệt được', 'P0', null, null])
    const buffer = Buffer.from(await wb.xlsx.writeBuffer())

    const parsed = await parseImport(owner, 'TCX', { fileName: 'm06.xlsx', data: buffer })
    expect(parsed.suggestedSheets).toEqual(['Test cases'])
    const sheet = parsed.sheets.find((s) => s.name === 'Test cases')!
    expect(sheet.headerRow).toBe(3)
    expect(sheet.rowCount).toBe(3)

    const base = { fileId: parsed.fileId, sheets: parsed.suggestedSheets, headerRow: sheet.headerRow }
    const pre = await previewImport(owner, 'TCX', { ...base, mapping: { columns: {}, values: {}, newFields: {}, sheetField: null } })
    expect(pre.suggested).toMatchObject({
      'Mã TC': SKIP,
      'Màn hình': 'screen',
      'Các bước': 'steps_to_reproduce',
      'Mong đợi': 'expected_result',
      'Ưu tiên': 'priority',
      'Kết quả': SKIP,
    })
    // bước 3 "Tạo mới tất cả" + bước 4 "Nhập kèm trường trống"
    const values: ImportMapping['values'] = {}
    const pv = await previewImport(owner, 'TCX', { ...base, mapping: { columns: pre.suggested, values: {}, newFields: {}, sheetField: null } })
    for (const vm of pv.valueMaps) values[vm.target] = Object.fromEntries(vm.values.map((v) => [v.raw, v.suggestion ?? '__new']))
    const mapping: ImportMapping = { columns: pre.suggested, values, newFields: {}, sheetField: null }
    const r = await commitImport(owner, 'TCX', { ...base, mapping, onError: 'blank', labels: { originalAssignee: 'x' } })
    expect(r).toMatchObject({ created: 3, skipped: 0 })
    const rows = await prisma.issue.findMany({ where: { project: { key: 'TCX' } }, orderBy: { number: 'asc' } })
    expect(rows.map((x) => (x.values as Record<string, unknown>).screen)).toEqual(['Kỳ đánh giá', 'Kỳ đánh giá', 'Hội đồng'])
    expect(rows.map((x) => (x.values as Record<string, unknown>).priority)).toEqual(['P0', 'P1', 'P0'])
  })

  it('nhiều sheet KHÁC định dạng: mỗi sheet dòng tiêu đề riêng, cột khác tên cùng map vào một trường', async () => {
    const owner = await makeUser()
    await makeProject(owner, { key: 'MIX', template: 'web-qa' })
    const wb = new ExcelJS.Workbook()
    // Sheet 1: tiêu đề ở dòng 1, tên cột tiếng Việt
    const a = wb.addWorksheet('Bug web')
    a.addRow(['STT', 'Mô tả lỗi', 'Màn hình', 'Các bước', 'Kết quả mong muốn', 'Kết quả thực tế', 'Mức độ'])
    a.addRow([1, 'Tràn chữ nút Đăng ký', 'Register', 'B1', 'Không tràn', 'Bị tràn', 'High'])
    // Sheet 2: có dòng tiêu đề lớn gộp ô, tên cột tiếng Anh, thứ tự khác, thêm cột lạ
    const b = wb.addWorksheet('App bugs')
    b.addRow(['APP BUG LIST — SPRINT 5'])
    b.mergeCells('A1:F1')
    b.addRow([])
    b.addRow(['Priority', 'Title', 'Steps to reproduce', 'Actual result', 'Expected result', 'Build'])
    b.addRow(['Low', 'Crash khi xoay màn hình', 'Xoay máy', 'Văng app', 'Không văng', '1.2.3'])
    b.addRow(['Critical', 'Mất dữ liệu khi offline', 'Tắt mạng', 'Mất', 'Còn', '1.2.3'])
    // Sheet 3: thống kê — không phải danh sách bug
    const c = wb.addWorksheet('Thống kê')
    c.addRow(['Tổng', 3])
    c.addRow(['High', 1])
    const buffer = Buffer.from(await wb.xlsx.writeBuffer())

    const parsed = await parseImport(owner, 'MIX', { fileName: 'mix.xlsx', data: buffer })
    expect(parsed.suggestedSheets).toEqual(['Bug web', 'App bugs'])
    expect(parsed.sheets.map((s) => [s.name, s.headerRow])).toEqual([['Bug web', 0], ['App bugs', 2], ['Thống kê', 0]])
    const base = { fileId: parsed.fileId, sheets: parsed.suggestedSheets, headerRow: 0 }
    const pre = await previewImport(owner, 'MIX', { ...base, mapping: { columns: {}, values: {}, newFields: {}, sheetField: null } })
    // cột của CẢ hai sheet đều có trong bước 2 (gộp), mỗi tên tự map
    expect(pre.suggested).toMatchObject({
      'Mô tả lỗi': sys('title'),
      'Màn hình': 'screen',
      'Mức độ': 'priority',
      'Kết quả thực tế': 'actual_result',
      Priority: 'priority',
      'Actual result': 'actual_result',
      'Steps to reproduce': 'steps_to_reproduce',
      Build: SKIP,
    })
    const mapping: ImportMapping = { columns: pre.suggested, values: {}, newFields: {}, sheetField: null }
    const r = await commitImport(owner, 'MIX', { ...base, mapping, onError: 'blank', labels: { originalAssignee: 'x' } })
    expect(r).toMatchObject({ created: 3, skipped: 0 })
    const rows = await prisma.issue.findMany({ where: { project: { key: 'MIX' } }, orderBy: { number: 'asc' } })
    expect(rows.map((x) => [x.title, (x.values as Record<string, unknown>).priority, (x.values as Record<string, unknown>).actual_result])).toEqual([
      ['Tràn chữ nút Đăng ký', 'High', 'Bị tràn'],
      ['Crash khi xoay màn hình', 'Low', 'Văng app'],
      ['Mất dữ liệu khi offline', 'Critical', 'Mất'],
    ])
  })
})

describe('giữ nguyên cột của file (D46)', () => {
  it('KHÔNG bỏ cột nào: mỗi cột → trường cùng tên (kể cả No, cột trống, Người xử lý, Evidence), đúng thứ tự, đoán kiểu; Title/Status vào hệ thống', async () => {
    const owner = await makeUser()
    const project = await makeProject(owner, { key: 'KEEP', template: 'web-qa' })
    const wb = new ExcelJS.Workbook()
    const ws = wb.addWorksheet('Bugs')
    ws.addRow(['No', 'Mức độ', 'Title', 'Mô tả chi tiết', 'Link', 'Ngày test', 'Số lần', 'Test Status', 'Cột trống', 'Người xử lý', 'Evidence'])
    ws.addRow([1, 'Cao', 'Lỗi A', 'dòng 1\ndòng 2', 'https://gyazo.com/a', new Date(Date.UTC(2026, 6, 11)), 2, 'New', null, 'Anh Dev', 'https://gyazo.com/x'])
    ws.addRow([2, 'Thấp', 'Lỗi B', 'mô tả', 'https://gyazo.com/b', new Date(Date.UTC(2026, 6, 12)), 1, 'New', null, 'Anh Dev', null])
    ws.addRow([3, 'Cao', 'Lỗi C', 'mô tả', 'https://gyazo.com/c', new Date(Date.UTC(2026, 6, 13)), 5, 'In Progress', null, 'Chị QA', null])
    const buffer = Buffer.from(await wb.xlsx.writeBuffer())
    const parsed = await parseImport(owner, 'KEEP', { fileName: 'k.xlsx', data: buffer })
    const base = { fileId: parsed.fileId, sheets: parsed.suggestedSheets, headerRow: 0 }
    const pre = await previewImport(owner, 'KEEP', { ...base, mapping: { columns: {}, values: {}, newFields: {}, sheetField: null } })
    const { columns, newFields } = pre.keepColumns
    expect(Object.values(columns).filter((t) => t === SKIP)).toEqual([])
    expect(columns).toMatchObject({ Title: sys('title'), 'Test Status': sys('status'), 'Cột trống': '__new', No: '__new', 'Người xử lý': '__new', Evidence: '__new' })
    expect(Object.fromEntries(Object.entries(newFields).map(([h, f]) => [h, f.type]))).toEqual({
      No: 'NUMBER',
      'Cột trống': 'TEXT',
      'Người xử lý': 'SELECT',
      Evidence: 'URL',
      'Mức độ': 'SELECT',
      'Mô tả chi tiết': 'TEXTAREA',
      Link: 'URL',
      'Ngày test': 'DATE',
      'Số lần': 'NUMBER',
    })
    const mapping: ImportMapping = { columns, values: {}, newFields, sheetField: null }
    const pv = await previewImport(owner, 'KEEP', { ...base, mapping })
    for (const vm of pv.valueMaps) mapping.values[vm.target] = Object.fromEntries(vm.values.map((v) => [v.raw, v.suggestion ?? '__new']))
    const pv2 = await previewImport(owner, 'KEEP', { ...base, mapping })
    // trường bắt buộc của template (Screen, Steps…) không có cột trong file → không chặn
    expect(pv2.valid).toBe(3)
    const r = await commitImport(owner, 'KEEP', { ...base, mapping, onError: 'skip', labels: { originalAssignee: 'x' } })
    expect(r).toMatchObject({ created: 3, skipped: 0 })
    // template web-qa sẵn có trường ảnh "Evidence" — cột "Evidence" (link) tạo trường mới cùng tên, không ghi vào trường ảnh
    const created = await prisma.templateField.findMany({ where: { projectId: project.id, label: { in: Object.keys(newFields) }, type: { not: 'IMAGES' } }, orderBy: { order: 'asc' } })
    // đủ cột của file, đúng thứ tự cột (kể cả cột trống)
    expect(created.map((f) => f.label)).toEqual(['No', 'Mức độ', 'Mô tả chi tiết', 'Link', 'Ngày test', 'Số lần', 'Cột trống', 'Người xử lý', 'Evidence'])
    expect(created.every((f) => f.showInList)).toBe(true)
    const first = await prisma.issue.findFirstOrThrow({ where: { projectId: project.id, title: 'Lỗi A' }, include: { status: true } })
    const byLabel = Object.fromEntries(created.filter((f) => f.label !== 'Cột trống').map((f) => [f.label, (first.values as Record<string, unknown>)[f.key]]))
    expect(byLabel).toEqual({ No: 1, 'Mức độ': 'Cao', 'Mô tả chi tiết': 'dòng 1\ndòng 2', Link: 'https://gyazo.com/a', 'Ngày test': '2026-07-11', 'Số lần': 2, 'Người xử lý': 'Anh Dev', Evidence: 'https://gyazo.com/x' })
    expect(first.status.name).toBe('New')
    // import lần 2 cùng file: dùng lại trường cùng tên, không tạo trùng
    const parsed2 = await parseImport(owner, 'KEEP', { fileName: 'k.xlsx', data: buffer })
    const pre2 = await previewImport(owner, 'KEEP', { fileId: parsed2.fileId, sheets: parsed2.suggestedSheets, headerRow: 0, mapping: { columns: {}, values: {}, newFields: {}, sheetField: null } })
    expect(Object.keys(pre2.keepColumns.newFields)).toEqual([])
    expect(pre2.keepColumns.columns['Mức độ']).toBe(created.find((f) => f.label === 'Mức độ')!.key)
  })
})

describe('import', () => {
  it('OVFriends giả lập (nhiều sheet): đúng số bug, không dòng trống, "Fixed (Đã sửa)" → Fixed, ảnh nhúng, link Gyazo', async () => {
    const owner = await makeUser()
    const project = await makeProject(owner, { key: 'OVF', template: 'web-qa' })
    const { buffer, expected } = await ovfriendsLike()
    const { parsed, result } = await importAll(owner, 'OVF', buffer, 'ovf.xlsx', { sheetField: 'screen' })
    expect(parsed.sheets.map((s) => [s.name, s.headerRow, s.rowCount])).toEqual([
      ['Register', 2, 3],
      ['Trang chủ', 2, 2],
    ])
    expect(result).toMatchObject({ created: expected.total, skipped: 0 })
    const rows = await prisma.issue.findMany({ where: { projectId: project.id }, include: { status: true }, orderBy: { number: 'asc' } })
    expect(rows).toHaveLength(5)
    expect(rows.every((r) => r.title.trim())).toBe(true)
    const byTitle = Object.fromEntries(rows.map((r) => [r.title, r]))
    expect(byTitle['Không báo lỗi khi email sai'].status.name).toBe('Fixed')
    expect(byTitle['Nút đăng ký bị mờ'].values).toMatchObject({ priority: 'Low', screen: 'Register', test_date: '2026-03-17' })
    expect(byTitle['Banner lệch trên mobile'].values).toMatchObject({ priority: 'Critical', screen: 'Trang chủ' })
    expect(byTitle['Không báo lỗi khi email sai'].values).toMatchObject({ test_date: '2026-03-16', pr: 'https://github.com/x/y/pull/12' })
    const first = byTitle['Tràn chữ ở nút Đăng ký']
    expect(first.values).toMatchObject({ test_date: '2026-03-15' })
    // ảnh nhúng → Attachment của đúng dòng
    const atts = await prisma.attachment.findMany({ where: { issueId: first.id } })
    expect(atts).toHaveLength(1)
    expect((first.values as Record<string, unknown>).evidence).toEqual([atts[0].id])
    // link Gyazo ở cột Evidence (IMAGES) giữ nguyên dạng URL trong comment (SPEC §4.7)
    const comments = await prisma.comment.findMany({ where: { issueId: first.id } })
    expect(comments.map((c) => c.body).join('\n')).toContain('Evidence: https://gyazo.com/abc123')
    // lọc theo đợt import (D1)
    const l = await listIssues(owner, 'OVF', listIssuesQuery.parse({ batch: result.batchId }))
    expect(l.total).toBe(5)
    expect(await prisma.activity.count({ where: { type: 'IMPORTED' } })).toBe(5)
    // tìm được tiếng Việt không dấu sau import (mỗi từ phải xuất hiện — "trang chủ" cũng chứa "tran" + "chu")
    const found = await listIssues(owner, 'OVF', listIssuesQuery.parse({ q: 'tran chu' }))
    expect(found.items.map((i) => i.title)).toContain('Tràn chữ ở nút Đăng ký')
  })

  it('QA Feedback giả lập: map "Mức độ (Severity)", trạng thái kiểu "In Progress (Đang sửa)", người xử lý không khớp → comment', async () => {
    const owner = await makeUser()
    const project = await makeProject(owner, { key: 'QAF', template: 'qa-dev-handoff' })
    const dev = await makeUser({ name: 'Nguyễn Văn Dev' })
    await addMember(project, dev)
    const { buffer, expected } = await qaFeedbackLike()
    const { result } = await importAll(owner, 'QAF', buffer, 'qa.xlsx')
    expect(result).toMatchObject({ created: expected.total, skipped: 0 })
    const rows = await prisma.issue.findMany({ where: { projectId: project.id }, include: { status: true, comments: true }, orderBy: { number: 'asc' } })
    expect(rows.map((r) => r.status.name)).toEqual(['Fixed', 'In Progress', 'New', 'Verified'])
    expect(rows.map((r) => (r.values as Record<string, unknown>).severity)).toEqual(['High', 'Medium', 'Low', 'Critical'])
    expect(rows[0].assigneeId).toBe(dev.id)
    expect(rows[1].assigneeId).toBeNull()
    expect(rows[1].comments.map((c) => c.body)).toEqual(['Người được giao gốc: Người Lạ'])
    expect(rows[0].values).toMatchObject({ file_code: 'src/cell.ts', nhanh_git: 'fix/cell-rotate' })
  })

  it('dòng lỗi: skip bỏ qua; người ngoài / member → NOT_FOUND / FORBIDDEN', async () => {
    const owner = await makeUser()
    const member = await makeUser()
    const p = await makeProject(owner, { key: 'OVF', template: 'web-qa' })
    await addMember(p, member)
    const stranger = await makeUser()
    const { buffer } = await ovfriendsLike()
    await expect(parseImport(member, 'OVF', { fileName: 'a.xlsx', data: buffer })).rejects.toMatchObject({ code: 'FORBIDDEN' })
    await expect(parseImport(stranger, 'OVF', { fileName: 'a.xlsx', data: buffer })).rejects.toMatchObject({ code: 'NOT_FOUND' })
    await expect(parseImport(owner, 'OVF', { fileName: 'a.xlsx', data: Buffer.from('not a zip') })).rejects.toMatchObject({ code: 'UNSUPPORTED_MEDIA' })
    // D46: trường bắt buộc KHÔNG có cột nào map tới → không chặn (để trống, điền sau)
    const parsed = await parseImport(owner, 'OVF', { fileName: 'a.xlsx', data: buffer })
    const r = await commitImport(owner, 'OVF', {
      fileId: parsed.fileId,
      sheets: ['Register'],
      headerRow: 2,
      onError: 'skip',
      mapping: { columns: { 'Mô tả lỗi': sys('title') }, values: {}, newFields: {}, sheetField: null },
    })
    expect(r).toMatchObject({ created: 3, skipped: 0 })
    // Cột CÓ map vào trường bắt buộc nhưng ô trống → vẫn là lỗi required → bị bỏ qua
    const parsed2 = await parseImport(owner, 'OVF', { fileName: 'a.xlsx', data: buffer })
    const r2 = await commitImport(owner, 'OVF', {
      fileId: parsed2.fileId,
      sheets: ['Register'],
      headerRow: 2,
      onError: 'skip',
      mapping: { columns: { 'Mô tả lỗi': sys('title'), 'Ghi chú không có thật': 'steps_to_reproduce' }, values: {}, newFields: {}, sheetField: null },
    })
    expect(r2).toMatchObject({ created: 0, skipped: 3 })
  })
})

describe('cảnh báo khi import tự điều chỉnh dữ liệu', () => {
  it('tiêu đề > 300 ký tự và dòng không có tiêu đề → warnings ở preview, vẫn nhập được', async () => {
    const owner = await makeUser()
    await makeProject(owner, { key: 'WRN', template: 'blank' })
    const fieldsSvc = await import('@/lib/services/fields')
    await fieldsSvc.createField(owner, 'WRN', { label: 'Các bước', type: 'TEXTAREA', required: false, showInList: false, rememberValue: false })
    const wb = new ExcelJS.Workbook()
    const ws = wb.addWorksheet('S')
    ws.addRow(['Tiêu đề', 'Các bước'])
    ws.addRow(['x'.repeat(400), 'B1'])
    ws.addRow([null, 'Bước 1: mở trang\nBước 2: bấm'])
    const parsed = await parseImport(owner, 'WRN', { fileName: 'w.xlsx', data: Buffer.from(await wb.xlsx.writeBuffer()) })
    const base = { fileId: parsed.fileId, sheets: ['S'], headerRow: 0 }
    const pre = await previewImport(owner, 'WRN', { ...base, mapping: { columns: {}, values: {}, newFields: {}, sheetField: null } })
    const mapping: ImportMapping = { columns: pre.suggested, values: {}, newFields: {}, sheetField: null }
    const pv = await previewImport(owner, 'WRN', { ...base, mapping })
    expect(pv.warningCount).toBe(2)
    expect(pv.preview[0].warnings.map((w) => w.key)).toEqual(['import.warnTitleCut'])
    expect(pv.preview[1].warnings).toEqual([{ column: 'Các bước', key: 'import.warnTitleFrom' }])
    expect(pv.preview[1].title).toBe('Bước 1: mở trang')
    expect(pv.errorCount).toBe(0)
  })
})

describe('map giá trị → tạo trạng thái mới + dòng tiêu đề riêng từng sheet', () => {
  it('"Blocked" chọn tạo mới → trạng thái OPEN mới, bug gán vào; sheet 2 có tiêu đề ở dòng 3', async () => {
    const owner = await makeUser()
    const project = await makeProject(owner, { key: 'NST', template: 'blank' })
    const wb = new ExcelJS.Workbook()
    const a = wb.addWorksheet('A')
    a.addRow(['Tiêu đề', 'Trạng thái'])
    a.addRow(['Lỗi 1', 'Blocked'])
    a.addRow(['Lỗi 2', 'New'])
    const b = wb.addWorksheet('B')
    b.addRow(['Báo cáo tuần'])
    b.addRow(['Tiêu đề', 'Trạng thái']) // dòng tiêu đề "giả" — bảng thật bắt đầu dòng 3
    b.addRow(['Tiêu đề', 'Trạng thái'])
    b.addRow(['Lỗi 3', 'Blocked'])
    const parsed = await parseImport(owner, 'NST', { fileName: 'm.xlsx', data: Buffer.from(await wb.xlsx.writeBuffer()) })
    const base = { fileId: parsed.fileId, sheets: ['A', 'B'], headerRow: 0, headerRows: { A: 0, B: 2 } }
    const mapping: ImportMapping = {
      columns: { 'Tiêu đề': sys('title'), 'Trạng thái': sys('status') },
      values: { '__sys:status': { Blocked: '__new' } },
      newFields: {},
      sheetField: null,
    }
    const pv = await previewImport(owner, 'NST', { ...base, mapping })
    expect(pv.total).toBe(3)
    expect(pv.errorCount).toBe(0)
    expect(pv.preview.map((r) => r.status)).toEqual(['Blocked (+)', 'New', 'Blocked (+)'])
    const r = await commitImport(owner, 'NST', { ...base, mapping, onError: 'skip' })
    expect(r).toMatchObject({ created: 3, skipped: 0 })
    const blocked = await prisma.status.findFirstOrThrow({ where: { projectId: project.id, name: 'Blocked' } })
    expect(blocked.category).toBe('OPEN')
    expect(await prisma.issue.count({ where: { projectId: project.id, statusId: blocked.id } })).toBe(2)
  })
})

describe('map giá trị → tạo lựa chọn mới', () => {
  it('giá trị chọn "tạo mới" thành option của trường và bug nhận giá trị đó (không bị bỏ dòng)', async () => {
    const owner = await makeUser()
    const project = await makeProject(owner, { key: 'QAF', template: 'qa-dev-handoff' })
    const wb = new ExcelJS.Workbook()
    const ws = wb.addWorksheet('S')
    ws.addRow(['Mô tả lỗi', 'Phân hệ', 'Module / Vị trí', 'Kết quả mong đợi', 'Kết quả thực tế', 'Mức độ (Severity)'])
    ws.addRow(['Lỗi A', 'Hoá học AR', 'Bài 1', 'Đúng', 'Sai', 'Blocker'])
    ws.addRow(['Lỗi B', 'Sinh học 3D', 'Bài 2', 'Đúng', 'Sai', 'High'])
    const buf = Buffer.from(await wb.xlsx.writeBuffer())
    const parsed = await parseImport(owner, 'QAF', { fileName: 'x.xlsx', data: buf })
    const base = { fileId: parsed.fileId, sheets: ['S'], headerRow: 0 }
    const pre = await previewImport(owner, 'QAF', { ...base, mapping: { columns: {}, values: {}, newFields: {}, sheetField: null } })
    const mapping: ImportMapping = {
      columns: pre.suggested,
      values: { phan_he: { 'Hoá học AR': '__new' }, severity: { Blocker: '__new' } },
      newFields: {},
      sheetField: null,
    }
    const pv = await previewImport(owner, 'QAF', { ...base, mapping })
    expect(pv.errorCount).toBe(0)
    const r = await commitImport(owner, 'QAF', { ...base, mapping, onError: 'skip' })
    expect(r).toMatchObject({ created: 2, skipped: 0 })
    const f = await prisma.templateField.findMany({ where: { projectId: project.id, key: { in: ['phan_he', 'severity'] } } })
    const opts = Object.fromEntries(f.map((x) => [x.key, (x.options as { value: string }[]).map((o) => o.value)]))
    expect(opts.phan_he).toContain('Hoá học AR')
    expect(opts.severity).toContain('Blocker')
    const a = await prisma.issue.findFirstOrThrow({ where: { projectId: project.id, title: 'Lỗi A' } })
    expect(a.values).toMatchObject({ phan_he: 'Hoá học AR', severity: 'Blocker' })
  })
})

describe('export + round-trip (D7)', () => {
  it('xlsx: header đậm, freeze, filter, tô màu SELECT, tiếng Việt; import lại ra cùng dữ liệu', async () => {
    const owner = await makeUser({ name: 'Chủ dự án' })
    await makeProject(owner, { key: 'SRC', template: 'web-qa' })
    await makeProject(owner, { key: 'DST', template: 'web-qa' })
    const mk = (title: string, extra: Record<string, unknown>) =>
      issues.createIssue(owner, 'SRC', {
        title,
        values: { screen: 'Register', steps_to_reproduce: 'B1: mở\nB2: bấm', expected_result: 'Đúng', actual_result: 'Sai — có dấu: ăâđêôơư', priority: 'High', type: 'Bug', ...extra },
      })
    await mk('Tràn chữ ở nút Đăng ký', { test_date: '2026-03-15', pr: 'https://github.com/a/b/pull/1', test_environment: 'Chrome' })
    await mk('Lỗi "ngoặc kép", dấu phẩy', { screen: 'Trang chủ', priority: 'Low' })

    const x = await exportIssues(owner, 'SRC', {}, { format: 'xlsx', origin: 'http://localhost:3000', locale: 'vi' })
    const wb = new ExcelJS.Workbook()
    await wb.xlsx.load(x.data as unknown as ArrayBuffer)
    const ws = wb.worksheets[0]
    expect(ws.getRow(1).font?.bold).toBe(true)
    expect(ws.views[0]).toMatchObject({ state: 'frozen', ySplit: 1 })
    expect(ws.autoFilter).toBeTruthy()
    const headers = (ws.getRow(1).values as unknown[]).slice(1)
    expect(headers.slice(0, 6)).toEqual(['ID', 'Tiêu đề', 'Trạng thái', 'Người được giao', 'Người tạo', 'Ngày tạo'])
    const priCol = headers.indexOf('Priority') + 1
    const highCell = ws.getRow(3).getCell(priCol)
    expect(highCell.value).toBe('High')
    expect((highCell.fill as ExcelJS.FillPattern).fgColor?.argb).toBe('FFF97316')
    expect(ws.getRow(3).getCell(2).value).toBe('Tràn chữ ở nút Đăng ký')

    // split theo Screen → 2 sheet
    const split = await exportIssues(owner, 'SRC', {}, { format: 'xlsx', splitBy: 'screen', origin: 'http://x', locale: 'vi' })
    const wb2 = new ExcelJS.Workbook()
    await wb2.xlsx.load(split.data as unknown as ArrayBuffer)
    expect(wb2.worksheets.map((w) => w.name)).toEqual(['Register', 'Trang chủ'])

    // CSV: BOM + CRLF + ngoặc kép
    const csv = await exportIssues(owner, 'SRC', {}, { format: 'csv', origin: 'http://x', locale: 'vi' })
    expect(csv.data.subarray(0, 3)).toEqual(Buffer.from([0xef, 0xbb, 0xbf]))
    const text = csv.data.toString('utf8')
    expect(text).toContain('\r\n')
    expect(text).toContain('"Lỗi ""ngoặc kép"", dấu phẩy"')

    // Round-trip: import file vừa export vào dự án mới cùng template → cùng dữ liệu (D7)
    await importAll(owner, 'DST', x.data, 'export.xlsx')
    const pick = (rows: { title: string; status: { name: string }; assigneeId: string | null; values: unknown }[]) =>
      rows
        .map((r) => {
          const v = { ...(r.values as Record<string, unknown>) }
          delete v.evidence
          return { title: r.title, status: r.status.name, assignee: r.assigneeId, values: v }
        })
        .sort((a, b) => a.title.localeCompare(b.title))
    const src = await prisma.issue.findMany({ where: { project: { key: 'SRC' } }, include: { status: true } })
    const dst = await prisma.issue.findMany({ where: { project: { key: 'DST' } }, include: { status: true } })
    expect(pick(dst)).toEqual(pick(src))
  })
})

// File thật (nếu người dùng đã bỏ vào docs/fixtures) — chỉ kiểm không lỗi + không dòng rỗng; số kỳ vọng ghi ở README.
const REAL = ['Issue_report_OVFriends.xlsx', 'QA_Feedback_SinhHoc_TiengAnh.xlsx'].map((f) => path.resolve('docs/fixtures', f))
describe.skipIf(!REAL.some((f) => existsSync(f)))('fixture thật trong docs/fixtures', () => {
  it.each(REAL.filter((f) => existsSync(f)))('%s import không lỗi, không bug rỗng', async (file) => {
    const owner = await makeUser()
    await makeProject(owner, { key: 'REAL', template: file.includes('QA_') ? 'qa-dev-handoff' : 'web-qa' })
    const { result } = await importAll(owner, 'REAL', readFileSync(file), path.basename(file))
    expect(result.created).toBeGreaterThan(0)
    const empty = await prisma.issue.count({ where: { project: { key: 'REAL' }, title: '' } })
    expect(empty).toBe(0)
  })
})

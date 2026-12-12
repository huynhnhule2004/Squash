import { readFileSync } from 'node:fs'
import path from 'node:path'
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { prisma } from '@/lib/db'
import { commitImport, parseImport, previewImport } from '@/lib/services/import'
import type { ImportMapping } from '@/lib/validators/import'
import { PNG, buildDocx, ovstemSample } from '../fixtures/docx'
import { addMember, makeProject, makeUser, resetDb } from './helpers'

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

// D51 — import Word (template C "Bug report chuẩn") qua đúng wizard import Excel.
async function importDocx(actor: { id: string }, key: string, data: Buffer, fileName = 'ovstem_C1.docx') {
  const parsed = await parseImport(actor, key, { fileName, data })
  const base = { fileId: parsed.fileId, sheets: parsed.suggestedSheets, headerRow: parsed.sheets[0].headerRow }
  const pre = await previewImport(actor, key, { ...base, mapping: { columns: {}, values: {}, newFields: {}, sheetField: null } })
  const mapping: ImportMapping = { columns: pre.suggested, values: {}, newFields: {}, sheetField: null }
  const pv = await previewImport(actor, key, { ...base, mapping })
  for (const vm of pv.valueMaps) {
    mapping.values[vm.target] ??= {}
    for (const v of vm.values) if (v.suggestion) mapping.values[vm.target][v.raw] = v.suggestion
  }
  const preview = await previewImport(actor, key, { ...base, mapping })
  const result = await commitImport(actor, key, { ...base, mapping, onError: 'blank' })
  return { parsed, mapping, preview, result }
}

describe('import Word (D51)', () => {
  it('file mẫu ovstem → đúng 3 bug, đúng giá trị Severity / Round / URL / ngày, đủ ảnh, không dòng trống', async () => {
    const owner = await makeUser()
    await makeProject(owner, { key: 'OVS', template: 'bug-report' })
    const { parsed, mapping, preview, result } = await importDocx(owner, 'OVS', await buildDocx(ovstemSample()))

    expect(parsed.sheets).toHaveLength(1)
    expect(parsed.sheets[0]).toMatchObject({ name: 'Word', rowCount: 3, imageCount: 3 })
    expect(parsed.suggestedSheets).toEqual(['Word'])
    // gợi ý map cột: tên trường trong file trùng template C
    expect(mapping.columns['Tiêu đề']).toBe('__sys:title')
    for (const h of ['Module', 'Steps', 'Expected result', 'Actual result', 'Severity', 'Environment', 'Test date', 'Evidence', 'Round', 'Status note'])
      expect(mapping.columns[h], h).not.toBe('__skip')
    expect(preview.total).toBe(3)
    expect(result.created).toBe(3)

    const project = await prisma.project.findUniqueOrThrow({ where: { key: 'OVS' } })
    const fields = await prisma.templateField.findMany({ where: { projectId: project.id } })
    const keyOf = (label: string) => fields.find((f) => f.label === label)!.key
    const list = await prisma.issue.findMany({ where: { projectId: project.id }, orderBy: { number: 'asc' }, include: { attachments: true } })
    expect(list.map((i) => i.title)).toEqual(['Tràn chữ ở nút Đăng ký', 'Không gửi được form liên hệ', 'Ảnh đại diện bị méo'])
    const v = list.map((i) => i.values as Record<string, unknown>)
    expect(v.map((x) => x[keyOf('Severity')])).toEqual(['High', 'Critical', 'Low'])
    expect(v.map((x) => x[keyOf('Round')])).toEqual(['C1', 'C2', 'C1'])
    expect(v[0][keyOf('Data (URL)')]).toBe('https://staging.example.com/register')
    expect(v[0][keyOf('Test date')]).toBe('2026-12-10')
    expect(v[0][keyOf('Steps')]).toBe('1. Mở trang /register\nBước 2: Đổi ngôn ngữ sang Tiếng Việt')
    expect(list.map((i) => i.attachments.length)).toEqual([1, 2, 0])
    expect((v[1][keyOf('Evidence')] as string[]).length).toBe(2)
    // tìm không dấu được nội dung từ Word
    expect(list[0].searchText).toContain('tran chu')
  })

  it('import lại cùng file → tạo thêm (như Excel, có importBatchId riêng để nhận biết)', async () => {
    const owner = await makeUser()
    await makeProject(owner, { key: 'OVS', template: 'bug-report' })
    const buf = await buildDocx(ovstemSample())
    const a = await importDocx(owner, 'OVS', buf)
    const b = await importDocx(owner, 'OVS', buf)
    expect(a.result.batchId).not.toBe(b.result.batchId)
    expect(await prisma.issue.count({ where: { importBatchId: a.result.batchId } })).toBe(3)
    expect(await prisma.issue.count({ where: { importBatchId: b.result.batchId } })).toBe(3)
    // không tạo thêm trường mới ở lần 2 (dùng lại trường đã có)
    const project = await prisma.project.findUniqueOrThrow({ where: { key: 'OVS' } })
    const before = await prisma.templateField.count({ where: { projectId: project.id } })
    await importDocx(owner, 'OVS', buf)
    expect(await prisma.templateField.count({ where: { projectId: project.id } })).toBe(before)
  })

  it('chế độ giữ nguyên cột (mặc định wizard) trên template C: dùng lại trường có sẵn, không tạo trùng "Evidence"', async () => {
    const owner = await makeUser()
    await makeProject(owner, { key: 'OVS', template: 'bug-report' })
    const project = await prisma.project.findUniqueOrThrow({ where: { key: 'OVS' } })
    const before = await prisma.templateField.count({ where: { projectId: project.id } })
    const parsed = await parseImport(owner, 'OVS', { fileName: 'x.docx', data: await buildDocx(ovstemSample()) })
    const base = { fileId: parsed.fileId, sheets: ['Word'], headerRow: 0 }
    const pre = await previewImport(owner, 'OVS', { ...base, mapping: { columns: {}, values: {}, newFields: {}, sheetField: null } })
    expect(pre.keepColumns.newFields).toEqual({})
    const r = await commitImport(owner, 'OVS', { ...base, mapping: { ...pre.keepColumns, values: {}, sheetField: null }, keepColumns: true, onError: 'blank' })
    expect(r.created).toBe(3)
    expect(await prisma.templateField.count({ where: { projectId: project.id } })).toBe(before)
    const evidence = await prisma.templateField.findMany({ where: { projectId: project.id, label: 'Evidence' } })
    expect(evidence.map((f) => f.type)).toEqual(['IMAGES'])
    const list = await prisma.issue.findMany({ where: { projectId: project.id }, orderBy: { number: 'asc' } })
    expect(list.map((i) => ((i.values as Record<string, unknown>)[evidence[0].key] as string[] | undefined)?.length ?? 0)).toEqual([1, 2, 0])
  })

  it('dự án template Trống: giữ nguyên cột của file thành trường mới', async () => {
    const owner = await makeUser()
    await makeProject(owner, { key: 'BLK', template: 'blank' })
    const parsed = await parseImport(owner, 'BLK', { fileName: 'x.docx', data: await buildDocx(ovstemSample()) })
    const base = { fileId: parsed.fileId, sheets: ['Word'], headerRow: 0 }
    const pre = await previewImport(owner, 'BLK', { ...base, mapping: { columns: {}, values: {}, newFields: {}, sheetField: null } })
    const r = await commitImport(owner, 'BLK', { ...base, mapping: { ...pre.keepColumns, values: {}, sheetField: null }, keepColumns: true, onError: 'blank' })
    expect(r.created).toBe(3)
    const project = await prisma.project.findUniqueOrThrow({ where: { key: 'BLK' } })
    const labels = (await prisma.templateField.findMany({ where: { projectId: project.id } })).map((f) => f.label)
    expect(labels).toEqual(expect.arrayContaining(['Module', 'Severity', 'Evidence']))
    expect(await prisma.attachment.count({ where: { projectId: project.id, issueId: { not: null } } })).toBe(3)
  })

  it('quyền + file hỏng: Member 403, người ngoài 404, .docx giả / rỗng → lỗi định dạng, ảnh sai magic bytes bị bỏ', async () => {
    const owner = await makeUser()
    const member = await makeUser()
    const outsider = await makeUser()
    const p = await makeProject(owner, { key: 'OVS', template: 'bug-report' })
    await addMember(p, member)
    const buf = await buildDocx(ovstemSample())
    await expect(parseImport(member, 'OVS', { fileName: 'a.docx', data: buf })).rejects.toMatchObject({ code: 'FORBIDDEN' })
    await expect(parseImport(outsider, 'OVS', { fileName: 'a.docx', data: buf })).rejects.toMatchObject({ code: 'NOT_FOUND' })
    await expect(parseImport(owner, 'OVS', { fileName: 'a.docx', data: Buffer.from('hello') })).rejects.toMatchObject({ code: 'UNSUPPORTED_MEDIA' })
    await expect(parseImport(owner, 'OVS', { fileName: 'a.docx', data: Buffer.alloc(0) })).rejects.toMatchObject({ code: 'VALIDATION' })
    // file xlsx đổi đuôi thành .docx (zip không có word/document.xml)
    const fake = await (await import('jszip')).default.loadAsync(await buildDocx([{ p: 'x' }]))
    fake.remove('word/document.xml')
    const noDoc = Buffer.from(await fake.generateAsync({ type: 'uint8array' }))
    await expect(parseImport(owner, 'OVS', { fileName: 'a.docx', data: noDoc })).rejects.toMatchObject({ code: 'UNSUPPORTED_MEDIA' })

    // ảnh .png nhưng nội dung không phải PNG → không thành Attachment
    const bad = await buildDocx([{ h: 'Bug 1: A' }, { p: '- Module: M' }, { img: Buffer.from('not an image at all') }, { img: PNG }])
    const r = await importDocx(owner, 'OVS', bad)
    expect(r.result.created).toBe(1)
    expect(await prisma.attachment.count({ where: { projectId: p.id, issueId: { not: null } } })).toBe(1)
  })
})

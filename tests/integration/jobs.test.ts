import ExcelJS from 'exceljs'
import { afterAll, beforeEach, describe, expect, it } from 'vitest'
import { prisma } from '@/lib/db'
import { AppError } from '@/lib/errors'
import { SKIP, sys } from '@/lib/excel/suggest'
import { commitImport, parseImport, undoImport, type ImportUndo } from '@/lib/services/import'
import {
  cancelJob,
  claimNextJob,
  downloadExport,
  enqueueExport,
  enqueueImport,
  getJob,
  listMyJobs,
  recoverStaleJobs,
  runJob,
} from '@/lib/services/jobs'
import type { ImportMapping } from '@/lib/validators/import'
import { addMember, makeProject, makeUser, resetDb } from './helpers'

// D57 — import / export chạy nền, ghi theo chunk, hoàn tác khi lỗi / huỷ / server chết.

beforeEach(resetDb)
afterAll(() => prisma.$disconnect())

async function xlsx(rows: number, opts: { status?: (i: number) => string; extra?: string } = {}) {
  const wb = new ExcelJS.Workbook()
  const ws = wb.addWorksheet('Bugs')
  ws.addRow(['Tiêu đề', 'Trạng thái', 'Màn hình mới'])
  for (let i = 1; i <= rows; i++) ws.addRow([`Lỗi số ${i} ${opts.extra ?? ''}`.trim(), opts.status?.(i) ?? '', `Màn ${i % 3}`])
  return Buffer.from(await wb.xlsx.writeBuffer())
}

const mapping = (): ImportMapping => ({
  columns: { 'Tiêu đề': sys('title'), 'Trạng thái': SKIP, 'Màn hình mới': '__new' },
  values: {},
  newFields: { 'Màn hình mới': { label: 'Màn hình mới', type: 'TEXT' } },
  sheetField: null,
})

async function setup(rows = 25) {
  const owner = await makeUser()
  const project = await makeProject(owner, { key: 'JOB' })
  const parsed = await parseImport(owner, 'JOB', { fileName: 'bugs.xlsx', data: await xlsx(rows) })
  const input = { fileId: parsed.fileId, sheets: ['Bugs'], headerRow: 0, mapping: mapping(), onError: 'skip' as const }
  return { owner, project, input }
}

async function runAll() {
  for (let id = await claimNextJob(); id; id = await claimNextJob()) await runJob(id)
}

describe('commitImport chia chunk (D57)', () => {
  it('ghi đủ theo chunk, số bug liên tiếp, báo tiến độ từng chunk', async () => {
    const { owner, project, input } = await setup(25)
    const progress: [number, number][] = []
    const phases: string[] = []
    const r = await commitImport(owner, 'JOB', input, {
      chunkSize: 10,
      onPhase: async (p) => void phases.push(p),
      onProgress: async (d, t) => void progress.push([d, t]),
    })
    expect(r.created).toBe(25)
    expect(phases).toEqual(['reading', 'preparing', 'writing'])
    expect(progress).toEqual([[0, 25], [10, 25], [20, 25], [25, 25]])
    const nums = (await prisma.issue.findMany({ where: { projectId: project.id }, select: { number: true }, orderBy: { number: 'asc' } })).map((i) => i.number)
    expect(nums).toEqual(Array.from({ length: 25 }, (_, i) => i + 1))
    expect(await prisma.activity.count({ where: { type: 'IMPORTED' } })).toBe(25)
    expect(await prisma.templateField.count({ where: { projectId: project.id, label: 'Màn hình mới' } })).toBe(1)
  })

  it('huỷ giữa chừng → hoàn tác sạch: không bug, không trường mới, trả lại số bug', async () => {
    const { owner, project, input } = await setup(25)
    let calls = 0
    await expect(
      commitImport(owner, 'JOB', input, { chunkSize: 10, isCanceled: async () => ++calls > 2 }),
    ).rejects.toThrow('import canceled')
    expect(await prisma.issue.count({ where: { projectId: project.id } })).toBe(0)
    expect(await prisma.templateField.count({ where: { projectId: project.id, label: 'Màn hình mới' } })).toBe(0)
    expect((await prisma.project.findUniqueOrThrow({ where: { id: project.id } })).issueCounter).toBe(0)
  })

  it('lỗi ở chunk sau → chunk trước bị xoá theo (vẫn "được cả hoặc không")', async () => {
    const { owner, project, input } = await setup(25)
    let n = 0
    await expect(
      commitImport(owner, 'JOB', input, {
        chunkSize: 10,
        onProgress: async (d) => {
          if (d > 0 && ++n === 2) throw new Error('đứt kết nối giả lập')
        },
      }),
    ).rejects.toThrow('đứt kết nối')
    expect(await prisma.issue.count({ where: { projectId: project.id } })).toBe(0)
    expect(await prisma.activity.count()).toBe(0)
  })

  it('undoImport không trả số bug nếu đã có bug tạo sau đợt import', async () => {
    const { owner, project, input } = await setup(5)
    let undo: ImportUndo | null = null
    await commitImport(owner, 'JOB', input, { onPrepared: async (u) => void (undo = u) })
    await prisma.project.update({ where: { id: project.id }, data: { issueCounter: { increment: 1 } } })
    await undoImport(undo!)
    expect(await prisma.issue.count({ where: { projectId: project.id } })).toBe(0)
    expect((await prisma.project.findUniqueOrThrow({ where: { id: project.id } })).issueCounter).toBe(6)
  })
})

describe('job import (D57)', () => {
  it('xếp hàng → runner chạy → DONE kèm kết quả; tiến độ = tổng', async () => {
    const { owner, input } = await setup(12)
    const { id } = await enqueueImport(owner, 'JOB', input)
    expect((await getJob(owner, id)).status).toBe('QUEUED')
    await runAll()
    const j = await getJob(owner, id)
    expect(j.status).toBe('DONE')
    expect(j.importResult).toMatchObject({ created: 12, skipped: 0 })
    expect(j.progress).toBe(12)
    expect(j.total).toBe(12)
    expect(j.label).toBe('bugs.xlsx')
    expect((await listMyJobs(owner)).map((x) => x.id)).toContain(id)
  })

  it('một dự án chỉ một đợt import cùng lúc → 409 IMPORT_RUNNING', async () => {
    const { owner, input } = await setup(3)
    await enqueueImport(owner, 'JOB', input)
    await expect(enqueueImport(owner, 'JOB', input)).rejects.toMatchObject({ code: 'IMPORT_RUNNING' })
  })

  it('huỷ khi đang chờ → CANCELED, không chạy', async () => {
    const { owner, project, input } = await setup(3)
    const { id } = await enqueueImport(owner, 'JOB', input)
    expect((await cancelJob(owner, id)).status).toBe('CANCELED')
    await runAll()
    expect(await prisma.issue.count({ where: { projectId: project.id } })).toBe(0)
  })

  it('server chết giữa chừng (mất nhịp tim) → hoàn tác + FAILED jobInterrupted', async () => {
    const { owner, project, input } = await setup(5)
    const { id } = await enqueueImport(owner, 'JOB', input)
    // giả lập: runner đã chuẩn bị + ghi xong, rồi tiến trình chết trước khi đánh dấu DONE
    let undo: ImportUndo | null = null
    await commitImport(owner, 'JOB', input, { onPrepared: async (u) => void (undo = u) }).catch(() => {})
    await prisma.backgroundJob.update({
      where: { id },
      data: { status: 'RUNNING', heartbeatAt: new Date(Date.now() - 10 * 60_000), result: { undo } as object },
    })
    expect(await prisma.issue.count({ where: { projectId: project.id } })).toBe(5)
    await recoverStaleJobs()
    const j = await getJob(owner, id)
    expect(j.status).toBe('FAILED')
    expect(j.error?.key).toBe('errors.jobInterrupted')
    expect(await prisma.issue.count({ where: { projectId: project.id } })).toBe(0)
  })

  it('quyền: Member không xếp hàng import (403); người khác không xem job (404)', async () => {
    const { owner, project, input } = await setup(3)
    const member = await makeUser()
    const stranger = await makeUser()
    await addMember(project, member)
    await expect(enqueueImport(member, 'JOB', input)).rejects.toMatchObject({ code: 'FORBIDDEN' })
    await expect(enqueueImport(stranger, 'JOB', input)).rejects.toMatchObject({ code: 'NOT_FOUND' })
    const { id } = await enqueueImport(owner, 'JOB', input)
    await expect(getJob(member, id)).rejects.toBeInstanceOf(AppError)
    await expect(getJob(stranger, id)).rejects.toMatchObject({ code: 'NOT_FOUND' })
    await expect(cancelJob(stranger, id)).rejects.toMatchObject({ code: 'NOT_FOUND' })
  })
})

describe('job export (D57)', () => {
  it('Member export nền → DONE, tải file xlsx đúng số bug; người khác 404', async () => {
    const { owner, project, input } = await setup(7)
    await commitImport(owner, 'JOB', input)
    const member = await makeUser()
    await addMember(project, member)
    const { id } = await enqueueExport(member, 'JOB', { format: 'xlsx', query: {}, origin: 'http://x', locale: 'en' })
    await runAll()
    const j = await getJob(member, id)
    expect(j.status).toBe('DONE')
    expect(j.exportResult?.count).toBe(7)
    const file = await downloadExport(member, id)
    const wb = new ExcelJS.Workbook()
    await wb.xlsx.load(file.data as unknown as ArrayBuffer)
    const ws = wb.worksheets[0]
    expect(ws.rowCount).toBe(8)
    // header theo ngôn ngữ người export (en) — dịch được ngoài request
    expect(ws.getRow(1).getCell(2).value).toBe('Title')
    await expect(downloadExport(owner, id)).rejects.toMatchObject({ code: 'NOT_FOUND' })
  })

  it('tối đa 3 export đang chờ mỗi người', async () => {
    const owner = await makeUser()
    await makeProject(owner, { key: 'EXL' })
    for (let i = 0; i < 3; i++) await enqueueExport(owner, 'EXL', { format: 'csv', query: {}, origin: 'http://x', locale: 'vi' })
    await expect(enqueueExport(owner, 'EXL', { format: 'csv', query: {}, origin: 'http://x', locale: 'vi' })).rejects.toMatchObject({ code: 'TOO_MANY_JOBS' })
  })

  it('người ngoài dự án không xếp hàng export → 404', async () => {
    const owner = await makeUser()
    await makeProject(owner, { key: 'EXN' })
    const stranger = await makeUser()
    await expect(enqueueExport(stranger, 'EXN', { format: 'csv', query: {}, origin: 'http://x', locale: 'vi' })).rejects.toMatchObject({ code: 'NOT_FOUND' })
  })
})

describe('export Word kèm ảnh (D58)', () => {
  it('nhúng ảnh thật của bug, import lại vào dự án khác ra đủ bug + ảnh', async () => {
    const { uploadAttachment } = await import('@/lib/services/attachments')
    const issues = await import('@/lib/services/issues')
    const { readDocx } = await import('@/lib/docx/read')
    const { PNG, PNG_B } = await import('../fixtures/docx')
    const owner = await makeUser({ name: 'Chủ' })
    await makeProject(owner, { key: 'WSRC', template: 'web-qa' })
    const a1 = await uploadAttachment(owner, { projectKey: 'WSRC', fieldKey: 'evidence', fileName: 'a.png', data: PNG })
    const a2 = await uploadAttachment(owner, { projectKey: 'WSRC', fieldKey: 'evidence', fileName: 'b.png', data: PNG_B })
    await issues.createIssue(owner, 'WSRC', { title: 'Tràn chữ ở nút Đăng ký', values: { steps_to_reproduce: 'B1: mở\nB2: bấm', expected_result: 'Đúng', actual_result: 'Sai', type: 'Bug', screen: 'Register', priority: 'High', evidence: [a1.id, a2.id] } })
    await issues.createIssue(owner, 'WSRC', { title: 'Không có ảnh', values: { steps_to_reproduce: 'B1: mở\nB2: bấm', expected_result: 'Đúng', actual_result: 'Sai', type: 'Bug', screen: 'Trang chủ', priority: 'Low' } })

    const { id } = await enqueueExport(owner, 'WSRC', { format: 'docx', query: {}, origin: 'http://x', locale: 'vi' })
    await runAll()
    const j = await getJob(owner, id)
    expect(j.status).toBe('DONE')
    expect(j.exportResult?.fileName).toMatch(/^WSRC-.*\.docx$/)
    const file = await downloadExport(owner, id)
    expect(file.contentType).toContain('wordprocessingml')

    const [sheet] = await readDocx(file.data)
    expect(sheet.rows.length - 1).toBe(2)
    expect(sheet.images).toHaveLength(2)
    expect(sheet.images.every((i) => i.row === sheet.rows.findIndex((r) => r.includes('Tràn chữ ở nút Đăng ký')))).toBe(true)
    expect(sheet.images.map((i) => i.data.length).sort()).toEqual([PNG.length, PNG_B.length].sort())

    // Vòng tròn: import file Word vừa export vào dự án mới → 2 bug, 2 ảnh
    await makeProject(owner, { key: 'WDST', template: 'web-qa' })
    const parsed = await parseImport(owner, 'WDST', { fileName: 'export.docx', data: file.data })
    const { previewImport } = await import('@/lib/services/import')
    const base = { fileId: parsed.fileId, sheets: [parsed.sheets[0].name], headerRow: 0, keepColumns: true }
    const pre = await previewImport(owner, 'WDST', { ...base, mapping: { columns: {}, values: {}, newFields: {}, sheetField: null } })
    const r = await commitImport(owner, 'WDST', { ...base, mapping: { ...pre.keepColumns, values: {}, sheetField: null }, onError: 'blank' })
    expect(r.created).toBe(2)
    const wdst = await prisma.project.findUniqueOrThrow({ where: { key: 'WDST' } })
    expect(await prisma.attachment.count({ where: { projectId: wdst.id, issueId: { not: null } } })).toBe(2)
    expect((await prisma.issue.findMany({ where: { projectId: wdst.id }, orderBy: { number: 'asc' } })).map((i) => i.title).sort()).toEqual(['Không có ảnh', 'Tràn chữ ở nút Đăng ký'])
  })
})

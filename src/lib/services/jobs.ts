import 'server-only'
import { Prisma, type BackgroundJob, type JobStatus } from '@/generated/prisma/client'
import { prisma } from '@/lib/db'
import { AppError, isAppError } from '@/lib/errors'
import { requireMember, type Actor } from '@/lib/permissions'
import { storage } from '@/lib/storage'
import {
  exportJobInput,
  exportJobResult,
  importJobInput,
  importJobResult,
  importUndoSchema,
  jobError,
  type ExportJobInput,
  type ImportJobInput,
} from '@/lib/validators/jobs'
import { ExportCanceledError, exportIssues } from './export'
import { assertImportable, commitImport, ImportCanceledError, undoImport, type ImportUndo } from './import'

// D57 — việc chạy nền cho import / export. Hàng đợi là bảng BackgroundJob trong Postgres; runner (lib/jobs/runner)
// nhận việc bằng FOR UPDATE SKIP LOCKED nên chạy nhiều instance vẫn không trùng.

const ACTIVE: JobStatus[] = ['QUEUED', 'RUNNING']
/** Mỗi người tối đa N export đang chờ / chạy cùng lúc. */
const MAX_ACTIVE_EXPORTS = 3
/** Việc đã xong hiện trong danh sách tối đa 24h (file export cũng hết hạn sau 24h). */
const RECENT_MS = 24 * 3600 * 1000
/** RUNNING mà không có nhịp tim quá 2 phút = tiến trình đã chết (deploy / crash) → coi là lỗi, hoàn tác. */
export const STALE_MS = 2 * 60_000
const KEEP_JOBS_MS = 7 * 24 * 3600 * 1000

// ─── Xếp hàng ─────────────────────────────────────────────────────────────────

/** Owner xếp hàng import (file đã parse ở bước 1). Một dự án chỉ chạy một đợt import một lúc. */
export async function enqueueImport(actor: Actor, key: string, input: ImportJobInput) {
  const project = await assertImportable(actor, key, input.fileId)
  const file = await prisma.importFile.findUnique({ where: { id: input.fileId }, select: { fileName: true } })
  const running = await prisma.backgroundJob.findFirst({
    where: { projectId: project.id, type: 'IMPORT', status: { in: ACTIVE } },
    select: { id: true },
  })
  if (running) throw new AppError('IMPORT_RUNNING', 'errors.importRunning', undefined, undefined, { jobId: running.id })
  const job = await prisma.backgroundJob.create({
    data: {
      type: 'IMPORT',
      projectId: project.id,
      userId: actor.id,
      input: { ...input, fileName: file?.fileName } as Prisma.InputJsonValue,
    },
    select: { id: true },
  })
  return job
}

/** Thành viên xếp hàng export theo bộ lọc hiện tại. */
export async function enqueueExport(actor: Actor, key: string, input: ExportJobInput) {
  const { project } = await requireMember(actor, key)
  const active = await prisma.backgroundJob.count({ where: { userId: actor.id, type: 'EXPORT', status: { in: ACTIVE } } })
  if (active >= MAX_ACTIVE_EXPORTS) throw new AppError('TOO_MANY_JOBS', 'errors.tooManyJobs', { max: MAX_ACTIVE_EXPORTS })
  return prisma.backgroundJob.create({
    data: { type: 'EXPORT', projectId: project.id, userId: actor.id, input: input as Prisma.InputJsonValue },
    select: { id: true },
  })
}

// ─── Đọc / huỷ / ẩn ──────────────────────────────────────────────────────────

const jobSelect = {
  id: true,
  type: true,
  status: true,
  phase: true,
  progress: true,
  total: true,
  input: true,
  result: true,
  error: true,
  cancelRequested: true,
  createdAt: true,
  finishedAt: true,
  userId: true,
  project: { select: { id: true, key: true, name: true } },
} satisfies Prisma.BackgroundJobSelect

type JobRow = Prisma.BackgroundJobGetPayload<{ select: typeof jobSelect }>

function toDto(j: JobRow) {
  const err = jobError.safeParse(j.error)
  const imp = j.type === 'IMPORT' && j.status === 'DONE' ? importJobResult.safeParse(j.result) : null
  const exp = j.type === 'EXPORT' && j.status === 'DONE' ? exportJobResult.safeParse(j.result) : null
  const input = (j.input ?? {}) as Record<string, unknown>
  return {
    id: j.id,
    type: j.type,
    status: j.status,
    phase: j.phase,
    progress: j.progress,
    total: j.total,
    cancelRequested: j.cancelRequested,
    createdAt: j.createdAt,
    finishedAt: j.finishedAt,
    project: { key: j.project.key, name: j.project.name },
    /** Tên file import hoặc định dạng export — chỉ để hiển thị */
    label: j.type === 'IMPORT' ? (typeof input.fileName === 'string' ? input.fileName : '') : String(input.format ?? 'xlsx').toUpperCase(),
    withImages: j.type === 'EXPORT' && input.format === 'docx',
    error: err.success ? err.data : null,
    importResult: imp?.success ? imp.data : null,
    exportResult: exp?.success ? { fileName: exp.data.fileName, count: exp.data.count, downloadUrl: `/api/jobs/${j.id}/download` } : null,
  }
}
export type JobDto = ReturnType<typeof toDto>

/** Chỉ người tạo việc xem được, và phải còn là thành viên dự án — ngược lại 404. */
async function ownJob(actor: Actor, id: string) {
  const j = await prisma.backgroundJob.findUnique({ where: { id }, select: jobSelect })
  if (!j || j.userId !== actor.id) throw AppError.notFound()
  await requireMember(actor, j.project.key)
  return j
}

export async function getJob(actor: Actor, id: string) {
  return toDto(await ownJob(actor, id))
}

/** Việc của tôi: đang chạy + đã xong trong 24h chưa ẩn (dự án tôi còn là thành viên). */
export async function listMyJobs(actor: Actor) {
  const rows = await prisma.backgroundJob.findMany({
    where: {
      userId: actor.id,
      dismissedAt: null,
      project: { members: { some: { userId: actor.id } } },
      OR: [{ status: { in: ACTIVE } }, { finishedAt: { gte: new Date(Date.now() - RECENT_MS) } }],
    },
    orderBy: { createdAt: 'desc' },
    take: 20,
    select: jobSelect,
  })
  return rows.map(toDto)
}

/** Import đang chạy của dự án (để wizard hiện lại tiến độ khi quay lại trang). */
export async function activeImportJob(actor: Actor, key: string) {
  const { project } = await requireMember(actor, key)
  const j = await prisma.backgroundJob.findFirst({
    where: { projectId: project.id, userId: actor.id, type: 'IMPORT', status: { in: ACTIVE } },
    orderBy: { createdAt: 'desc' },
    select: jobSelect,
  })
  return j ? toDto(j) : null
}

/** Huỷ: đang chờ → huỷ ngay; đang chạy → đặt cờ, runner dừng ở chunk kế tiếp và hoàn tác. */
export async function cancelJob(actor: Actor, id: string) {
  const j = await ownJob(actor, id)
  if (!ACTIVE.includes(j.status)) return toDto(j)
  await prisma.backgroundJob.updateMany({
    where: { id, status: 'QUEUED' },
    data: { status: 'CANCELED', cancelRequested: true, finishedAt: new Date() },
  })
  await prisma.backgroundJob.updateMany({ where: { id, status: 'RUNNING' }, data: { cancelRequested: true } })
  return getJob(actor, id)
}

/** Ẩn khỏi danh sách (việc đã kết thúc). */
export async function dismissJob(actor: Actor, id: string) {
  const j = await ownJob(actor, id)
  if (ACTIVE.includes(j.status)) throw new AppError('CONFLICT', 'errors.jobStillRunning')
  await prisma.backgroundJob.update({ where: { id }, data: { dismissedAt: new Date() } })
}

/** Tải file export đã xong. */
export async function downloadExport(actor: Actor, id: string) {
  const j = await ownJob(actor, id)
  const r = exportJobResult.safeParse(j.result)
  if (j.type !== 'EXPORT' || j.status !== 'DONE' || !r.success) throw AppError.notFound()
  const data = await storage().get(r.data.storageKey)
  if (!data) throw new AppError('NOT_FOUND', 'errors.exportExpired')
  return { data, fileName: r.data.fileName, contentType: r.data.contentType }
}

// ─── Chạy việc (runner gọi) ──────────────────────────────────────────────────

/** Nhận một việc đang chờ (an toàn khi nhiều instance). Trả id hoặc null. */
export async function claimNextJob(): Promise<string | null> {
  const rows = await prisma.$queryRaw<{ id: string }[]>`
    UPDATE "BackgroundJob" SET status = 'RUNNING', "startedAt" = now(), "heartbeatAt" = now()
    WHERE id = (
      SELECT id FROM "BackgroundJob" WHERE status = 'QUEUED' AND "cancelRequested" = false
      ORDER BY "createdAt" FOR UPDATE SKIP LOCKED LIMIT 1
    )
    RETURNING id`
  return rows[0]?.id ?? null
}

const PROGRESS_THROTTLE_MS = 400

/** Chạy một việc đã nhận (status RUNNING) tới khi kết thúc. Không ném lỗi ra ngoài. */
export async function runJob(id: string) {
  const job = await prisma.backgroundJob.findUnique({ where: { id } })
  if (!job || job.status !== 'RUNNING') return
  let lastWrite = 0
  const beat = setInterval(() => {
    void prisma.backgroundJob.updateMany({ where: { id, status: 'RUNNING' }, data: { heartbeatAt: new Date() } }).catch(() => {})
  }, 15_000)
  beat.unref?.()
  const update = (data: Prisma.BackgroundJobUpdateManyMutationInput) =>
    prisma.backgroundJob.updateMany({ where: { id, status: 'RUNNING' }, data: { ...data, heartbeatAt: new Date() } })
  const hooks = {
    onPhase: async (phase: string, total: number) => {
      lastWrite = Date.now()
      await update({ phase, total, progress: 0 })
    },
    onProgress: async (done: number, total: number) => {
      if (done < total && Date.now() - lastWrite < PROGRESS_THROTTLE_MS) return
      lastWrite = Date.now()
      await update({ progress: done, total })
    },
    isCanceled: async () => (await prisma.backgroundJob.findUnique({ where: { id }, select: { cancelRequested: true } }))?.cancelRequested ?? true,
  }
  try {
    const result = job.type === 'IMPORT' ? await runImport(job, hooks) : await runExport(job, hooks)
    await prisma.backgroundJob.update({
      where: { id },
      data: { status: 'DONE', result: result as Prisma.InputJsonValue, finishedAt: new Date(), heartbeatAt: new Date() },
    })
  } catch (e) {
    const canceled = e instanceof ImportCanceledError || e instanceof ExportCanceledError
    if (!canceled && !isAppError(e)) console.error(`[squash] việc nền ${id} lỗi:`, e)
    await prisma.backgroundJob
      .update({
        where: { id },
        data: {
          status: canceled ? 'CANCELED' : 'FAILED',
          // Import lỗi đã được hoàn tác trong commitImport → xoá thông tin hoàn tác
          result: Prisma.DbNull,
          error: canceled ? Prisma.DbNull : (errorOf(e) as Prisma.InputJsonValue),
          finishedAt: new Date(),
        },
      })
      .catch((err) => console.error('[squash] ghi trạng thái việc nền lỗi:', err))
  } finally {
    clearInterval(beat)
  }
}

function errorOf(e: unknown) {
  if (isAppError(e)) {
    if (e.code === 'VALIDATION' && e.fields) {
      const first = Object.values(e.fields)[0]
      if (first) return { key: first.key, ...(first.params ? { params: first.params } : {}) }
    }
    return { key: e.messageKey, ...(e.params ? { params: e.params } : {}) }
  }
  return { key: 'errors.internal' }
}

type Hooks = {
  onPhase: (phase: string, total: number) => Promise<void>
  onProgress: (done: number, total: number) => Promise<void>
  isCanceled: () => Promise<boolean>
}

async function runImport(job: BackgroundJob, hooks: Hooks) {
  const input = importJobInput.parse(job.input)
  const project = await prisma.project.findUniqueOrThrow({ where: { id: job.projectId }, select: { key: true } })
  const r = await commitImport({ id: job.userId }, project.key, input, {
    ...hooks,
    // Lưu thông tin hoàn tác vào job: server chết giữa chừng → recoverStaleJobs dọn sạch đợt dở
    onPrepared: async (undo) => {
      await prisma.backgroundJob.update({ where: { id: job.id }, data: { result: { undo } as Prisma.InputJsonValue } })
    },
  })
  return { batchId: r.batchId, created: r.created, skipped: r.skipped }
}

async function runExport(job: BackgroundJob, hooks: Hooks) {
  const input = exportJobInput.parse(job.input)
  const project = await prisma.project.findUniqueOrThrow({ where: { id: job.projectId }, select: { key: true } })
  const r = await exportIssues({ id: job.userId }, project.key, input.query, input, hooks)
  const ext = input.format
  const storageKey = `exports/${job.projectId}/${job.id}.${ext}`
  await storage().put(storageKey, r.data, r.contentType)
  return { fileName: r.fileName, contentType: r.contentType, storageKey, count: r.count }
}

/** RUNNING không còn nhịp tim (server tắt giữa chừng) → hoàn tác import dở, đánh dấu lỗi "bị gián đoạn". */
export async function recoverStaleJobs() {
  const stale = await prisma.backgroundJob.findMany({
    where: { status: 'RUNNING', heartbeatAt: { lt: new Date(Date.now() - STALE_MS) } },
    select: { id: true, type: true, result: true },
    take: 50,
  })
  for (const j of stale) {
    // Nhận quyền xử lý trước (instance khác có thể cũng đang dọn)
    const claimed = await prisma.backgroundJob.updateMany({
      where: { id: j.id, status: 'RUNNING' },
      data: { status: 'FAILED', error: { key: 'errors.jobInterrupted' }, finishedAt: new Date() },
    })
    if (!claimed.count) continue
    const u = importUndoSchema.safeParse(j.result)
    if (j.type === 'IMPORT' && u.success) {
      await undoImport(u.data.undo as ImportUndo).catch((e) => console.error('[squash] hoàn tác import gián đoạn lỗi:', e))
      await prisma.backgroundJob.update({ where: { id: j.id }, data: { result: Prisma.DbNull } })
    }
  }
  return stale.length
}

/** Dọn file export quá 24h và việc cũ quá 7 ngày (gọi cùng cleanup lúc khởi động / npm run cleanup). */
export async function cleanupJobs() {
  const old = await prisma.backgroundJob.findMany({
    where: { type: 'EXPORT', status: 'DONE', finishedAt: { lt: new Date(Date.now() - RECENT_MS) } },
    select: { id: true, result: true },
    take: 200,
  })
  for (const j of old) {
    const r = exportJobResult.safeParse(j.result)
    if (r.success) await storage().delete(r.data.storageKey)
  }
  if (old.length) await prisma.backgroundJob.updateMany({ where: { id: { in: old.map((j) => j.id) } }, data: { result: Prisma.DbNull, status: 'DONE', dismissedAt: new Date() } })
  await prisma.backgroundJob.deleteMany({ where: { status: { notIn: ACTIVE }, createdAt: { lt: new Date(Date.now() - KEEP_JOBS_MS) } } })
}

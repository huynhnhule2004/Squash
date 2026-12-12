import 'server-only'
import { randomUUID } from 'node:crypto'
import { prisma } from '@/lib/db'
import { AppError } from '@/lib/errors'
import { requireMember, type Actor } from '@/lib/permissions'
import { storage } from '@/lib/storage'

export const MAX_UPLOAD_BYTES = 20 * 1024 * 1024

const EXT: Record<string, string> = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/gif': 'gif',
  'image/webp': 'webp',
  'video/mp4': 'mp4',
}

/** Nhận dạng định dạng theo magic bytes — không tin Content-Type của client. */
export function sniffMime(buf: Buffer): string | null {
  if (buf.length >= 8 && buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'image/png'
  if (buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'image/jpeg'
  if (buf.length >= 6 && (buf.subarray(0, 6).toString('ascii') === 'GIF87a' || buf.subarray(0, 6).toString('ascii') === 'GIF89a')) return 'image/gif'
  if (buf.length >= 12 && buf.subarray(0, 4).toString('ascii') === 'RIFF' && buf.subarray(8, 12).toString('ascii') === 'WEBP') return 'image/webp'
  // ISO BMFF: chỉ nhận brand MP4 thật — MOV ("qt  "), HEIC/AVIF ("heic", "avif"…) bị loại
  if (buf.length >= 12 && buf.subarray(4, 8).toString('ascii') === 'ftyp') {
    const brand = buf.subarray(8, 12).toString('ascii')
    return ['isom', 'iso2', 'iso4', 'iso5', 'iso6', 'mp41', 'mp42', 'avc1', 'dash', 'M4V ', 'MSNV'].includes(brand) ? 'video/mp4' : null
  }
  return null
}

export function fileUrl(id: string) {
  return `/api/files/${id}`
}

function cleanFileName(name: string, mime: string) {
  const base = name
    .replace(/[\\/:*?"<>|\u0000-\u001f]/g, '_')
    .trim()
    .slice(0, 150)
  return base || `file.${EXT[mime]}`
}

/**
 * POST /api/uploads (SPEC §6 + D2): kiểm tra thành viên dự án, mime theo whitelist + magic bytes, ≤ 20MB.
 * File chưa gắn bug (issueId = null) — gắn khi lưu bug; quá 24h không gắn thì bị dọn.
 */
export async function uploadAttachment(
  actor: Actor,
  input: { projectKey: string; fieldKey?: string | null; fileName: string; data: Buffer; declaredMime?: string },
) {
  const { project } = await requireMember(actor, input.projectKey, { write: true })
  if (input.data.length === 0) throw new AppError('VALIDATION', 'errors.invalidAttachment')
  if (input.data.length > MAX_UPLOAD_BYTES) throw new AppError('PAYLOAD_TOO_LARGE', 'errors.payloadTooLarge')
  const mime = sniffMime(input.data)
  if (!mime || !EXT[mime]) throw new AppError('UNSUPPORTED_MEDIA', 'errors.unsupportedMedia')
  return saveAttachmentRaw({
    projectId: project.id,
    uploadedBy: actor.id,
    fieldKey: input.fieldKey ?? null,
    fileName: cleanFileName(input.fileName, mime),
    mime,
    data: input.data,
  })
}

/** Ghi file + tạo Attachment (dùng cho upload và import ảnh nhúng). */
export async function saveAttachmentRaw(input: {
  projectId: string
  uploadedBy: string
  fieldKey: string | null
  fileName: string
  mime: string
  data: Buffer
  issueId?: string | null
}) {
  const id = randomUUID().replace(/-/g, '')
  const storageKey = `attachments/${input.projectId}/${id}.${EXT[input.mime] ?? 'bin'}`
  await storage().put(storageKey, input.data, input.mime)
  try {
    const a = await prisma.attachment.create({
      data: {
        projectId: input.projectId,
        issueId: input.issueId ?? null,
        fieldKey: input.fieldKey,
        storageKey,
        fileName: input.fileName,
        mimeType: input.mime,
        size: input.data.length,
        uploadedBy: input.uploadedBy,
      },
      select: { id: true, fileName: true, mimeType: true, storageKey: true },
    })
    return { id: a.id, url: fileUrl(a.id), fileName: a.fileName, mimeType: a.mimeType, storageKey: a.storageKey }
  } catch (e) {
    await storage().delete(storageKey)
    throw e
  }
}

/** GET /api/files/:id — chỉ thành viên dự án của file (D2). Không phải thành viên → 404. */
export async function readAttachment(actor: Actor, id: string) {
  const a = await prisma.attachment.findUnique({
    where: { id },
    select: { storageKey: true, fileName: true, mimeType: true, project: { select: { key: true } } },
  })
  if (!a) throw AppError.notFound()
  await requireMember(actor, a.project.key)
  const data = await storage().get(a.storageKey)
  if (!data) throw AppError.notFound()
  return { data, fileName: a.fileName, mimeType: a.mimeType }
}

/** Dọn ảnh mồ côi (issueId = null quá 24h) — D2. Gọi lúc khởi động + script. */
export async function cleanupOrphanAttachments(olderThanMs = 24 * 3600 * 1000) {
  const cutoff = new Date(Date.now() - olderThanMs)
  const rows = await prisma.attachment.findMany({
    where: { issueId: null, postId: null, createdAt: { lt: cutoff } },
    select: { id: true, storageKey: true },
    take: 1000,
  })
  for (const r of rows) await storage().delete(r.storageKey)
  if (rows.length) await prisma.attachment.deleteMany({ where: { id: { in: rows.map((r) => r.id) } } })
  return rows.length
}

/**
 * D49: xoá ảnh CHƯA gắn bug (vd ảnh gốc vừa được thay bằng bản chú thích trên form log bug).
 * Chỉ người tải lên; ảnh đã gắn bug / của người khác / không tồn tại → không làm gì (không lộ thông tin).
 * Người ngoài dự án → 404.
 */
export async function deleteUnattachedUpload(actor: Actor, id: string) {
  const a = await prisma.attachment.findUnique({
    where: { id },
    select: { id: true, storageKey: true, issueId: true, postId: true, uploadedBy: true, project: { select: { key: true } } },
  })
  if (!a) return
  await requireMember(actor, a.project.key)
  if (a.issueId !== null || a.postId !== null || a.uploadedBy !== actor.id) return
  await prisma.attachment.delete({ where: { id: a.id } })
  await storage().delete(a.storageKey)
}

/**
 * D49: sau khi sửa bug, xoá Attachment + file của bug không còn nằm trong trường IMAGES nào
 * (ảnh bị thay bằng bản chú thích, hoặc bị gỡ bằng nút X). File xoá sau khi DB đã commit.
 */
export async function pruneIssueAttachments(issueId: string, keepIds: Set<string>) {
  const stale = await prisma.attachment.findMany({
    where: { issueId, id: { notIn: [...keepIds] } },
    select: { id: true, storageKey: true },
  })
  if (!stale.length) return 0
  await prisma.attachment.deleteMany({ where: { id: { in: stale.map((x) => x.id) } } })
  for (const x of stale) await storage().delete(x.storageKey)
  return stale.length
}

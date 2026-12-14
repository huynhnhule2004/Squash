'use client'

import { useSyncExternalStore } from 'react'
import { ApiError, api, uploadWithProgress } from './api'

// D66 — hàng đợi tải file dùng chung cả trang (sống qua đóng form / chuyển trang vì Next chuyển trang không tải lại).
// Mỗi file: tải lên /api/uploads có tiến trình. Nếu bug đã lưu trước khi file xong (form gắn "target"), file xong sẽ
// tự gọi POST /api/projects/[key]/issues/[n]/attachments để gắn vào bug. Lỗi giữ lại để bấm Thử lại.

export type UploadedFile = { id: string; url: string; fileName: string; mimeType: string }

export type UploadTarget = { projectKey: string; number: number; code: string }

/** Lỗi mà gửi lại y nguyên chắc chắn vẫn lỗi (sai định dạng, quá lớn, không có quyền…) → không hiện "Thử lại". */
export function canRetryUpload(u: Pick<UploadItem, 'error'>) {
  const e = u.error
  if (!(e instanceof ApiError)) return true
  if (e.code === 'NETWORK' || e.status === 0 || e.status === 408 || e.status === 429) return true
  return e.status >= 500
}

export type UploadItem = {
  id: string
  projectKey: string
  fieldKey: string
  name: string
  loaded: number
  total: number
  status: 'uploading' | 'attaching' | 'done' | 'error'
  error?: ApiError | Error
  /** bug sẽ nhận file khi tải xong (đặt khi người dùng bấm Lưu bug lúc file chưa xong) */
  target?: UploadTarget
  result?: UploadedFile
  /** file gốc — giữ để Thử lại */
  file: File
  /** form đang mở nhận file ngay khi xong (chưa lưu bug) */
  onUploaded?: (f: UploadedFile) => void
}

type Listener = () => void
const listeners = new Set<Listener>()
let items: UploadItem[] = []
let seq = 0

function emit() {
  items = [...items]
  for (const l of listeners) l()
}
function patch(id: string, p: Partial<UploadItem>) {
  const it = items.find((x) => x.id === id)
  if (!it) return
  Object.assign(it, p)
  emit()
}

export function subscribeUploads(l: Listener) {
  listeners.add(l)
  return () => listeners.delete(l)
}
export function getUploads() {
  return items
}
const EMPTY: UploadItem[] = []
export function useUploads() {
  return useSyncExternalStore(subscribeUploads, getUploads, () => EMPTY)
}

/** Còn file đang tải (để cảnh báo trước khi đóng tab). */
export function hasPendingUploads() {
  return items.some((x) => x.status === 'uploading' || x.status === 'attaching')
}

async function attach(it: UploadItem) {
  if (!it.target || !it.result) return
  patch(it.id, { status: 'attaching' })
  try {
    await api(`/api/projects/${it.target.projectKey}/issues/${it.target.number}/attachments`, {
      body: { attachmentId: it.result.id, fieldKey: it.fieldKey },
    })
    patch(it.id, { status: 'done' })
    window.dispatchEvent(new CustomEvent(UPLOAD_ATTACHED_EVENT, { detail: it.target }))
  } catch (e) {
    patch(it.id, { status: 'error', error: e as Error })
  }
}

async function run(it: UploadItem) {
  patch(it.id, { status: 'uploading', loaded: 0, error: undefined })
  const fd = new FormData()
  fd.append('file', it.file, it.name)
  fd.append('projectKey', it.projectKey)
  fd.append('fieldKey', it.fieldKey)
  try {
    // Trình duyệt báo tiến trình rất dày (hàng chục lần / giây) → chỉ cập nhật giao diện khi % đổi và cách lần trước ≥ 200ms,
    // để thanh tiến trình không làm trang giật khi đang gõ form.
    let lastAt = 0
    let lastPct = -1
    const r = await uploadWithProgress<UploadedFile>('/api/uploads', fd, (loaded) => {
      const now = performance.now()
      const pct = it.total ? Math.floor((loaded / it.total) * 100) : 0
      if (pct === lastPct || (now - lastAt < 200 && pct < 100)) return
      lastAt = now
      lastPct = pct
      patch(it.id, { loaded: Math.min(loaded, it.total) })
    })
    patch(it.id, { result: r, loaded: it.total })
    if (it.target) await attach(it)
    else {
      it.onUploaded?.(r)
      patch(it.id, { status: 'done' })
    }
  } catch (e) {
    patch(it.id, { status: 'error', error: e as Error })
  }
}

/** Bắt đầu tải một file. `onUploaded` gọi khi xong mà chưa có bug đích (form còn mở → thêm vào trường). */
export function enqueueUpload(input: { projectKey: string; fieldKey: string; file: File; name: string; onUploaded?: (f: UploadedFile) => void }) {
  const it: UploadItem = {
    id: `u${Date.now().toString(36)}${(seq++).toString(36)}`,
    projectKey: input.projectKey,
    fieldKey: input.fieldKey,
    name: input.name,
    loaded: 0,
    total: input.file.size,
    status: 'uploading',
    file: input.file,
    onUploaded: input.onUploaded,
  }
  items.push(it)
  emit()
  void run(it)
  return it.id
}

/**
 * Bug vừa lưu: các file (của form này) chưa nằm trong bug → "tải xong thì gắn vào bug". Trả số file đã chuyển.
 * `savedIds`: id file đã có trong values lúc lưu — file xong đúng lúc bấm Lưu (đã có id nhưng không kịp vào values)
 * cũng được gắn, không bị bỏ sót.
 */
export function handOffUploads(ids: string[], target: UploadTarget, savedIds: ReadonlySet<string>) {
  let n = 0
  for (const id of ids) {
    const it = items.find((x) => x.id === id)
    if (!it) continue
    if (it.result && savedIds.has(it.result.id)) continue
    it.target = target
    it.onUploaded = undefined
    n++
    if (it.result && it.status !== 'uploading' && it.status !== 'attaching') void attach(it)
  }
  emit()
  return n
}

/** Form đóng mà không lưu bug: bỏ hẳn file của form (đang tải thì vẫn chạy nốt nhưng kết quả bị bỏ — server tự dọn sau 24h). */
export function forgetUploads(ids: string[]) {
  const set = new Set(ids)
  items = items.filter((x) => !set.has(x.id) || x.target)
  emit()
}

export function retryUpload(id: string) {
  const it = items.find((x) => x.id === id)
  if (!it || it.status !== 'error') return
  if (it.result && it.target) void attach(it)
  else void run(it)
}

export function dismissUpload(id: string) {
  items = items.filter((x) => x.id !== id)
  emit()
}

/** File đã gắn vào bug: trang chi tiết đang mở bug đó nghe để tải lại. */
export const UPLOAD_ATTACHED_EVENT = 'squash:upload-attached'

if (typeof window !== 'undefined') {
  window.addEventListener('beforeunload', (e) => {
    if (hasPendingUploads()) {
      e.preventDefault()
      e.returnValue = ''
    }
  })
}

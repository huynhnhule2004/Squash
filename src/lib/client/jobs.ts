'use client'

import { useEffect, useRef, useState } from 'react'
import { api } from './api'

// D57 — client cho việc nền. Không thêm thư viện state: một sự kiện window để các component báo nhau
// "vừa xếp hàng việc mới" (indicator trên header chuyển sang hỏi nhanh ngay).

export type JobDto = {
  id: string
  type: 'IMPORT' | 'EXPORT'
  status: 'QUEUED' | 'RUNNING' | 'DONE' | 'FAILED' | 'CANCELED'
  phase: string | null
  progress: number
  total: number
  cancelRequested: boolean
  createdAt: string
  finishedAt: string | null
  project: { key: string; name: string }
  label: string
  withImages: boolean
  error: { key: string; params?: Record<string, string | number> } | null
  importResult: { batchId: string; created: number; skipped: number } | null
  exportResult: { fileName: string; count: number; downloadUrl: string } | null
}

export const JOBS_EVENT = 'squash:jobs-changed'
/** Export do tab này bắt đầu → tự tải khi xong (lưu sessionStorage để sống qua chuyển trang). */
const AUTO_DL_KEY = 'squash:auto-download'

export function notifyJobsChanged() {
  window.dispatchEvent(new Event(JOBS_EVENT))
}

export function markAutoDownload(id: string) {
  try {
    const s = new Set<string>(JSON.parse(sessionStorage.getItem(AUTO_DL_KEY) ?? '[]'))
    s.add(id)
    sessionStorage.setItem(AUTO_DL_KEY, JSON.stringify([...s].slice(-20)))
  } catch {
    // sessionStorage bị chặn → chỉ không tự tải, vẫn bấm "Tải file" được
  }
}

/** Lấy (và xoá) cờ tự tải của job. */
export function takeAutoDownload(id: string): boolean {
  try {
    const s = new Set<string>(JSON.parse(sessionStorage.getItem(AUTO_DL_KEY) ?? '[]'))
    if (!s.delete(id)) return false
    sessionStorage.setItem(AUTO_DL_KEY, JSON.stringify([...s]))
    return true
  } catch {
    return false
  }
}

export function downloadFile(url: string) {
  const a = document.createElement('a')
  a.href = url
  a.download = ''
  a.rel = 'noopener'
  document.body.appendChild(a)
  a.click()
  a.remove()
}

const isActive = (j: { status: string }) => j.status === 'QUEUED' || j.status === 'RUNNING'

/** Theo dõi một job: hỏi mỗi `intervalMs` khi đang chạy, dừng khi kết thúc; gọi `onFinish` một lần khi kết thúc. */
export function useJob(id: string | null, opts: { intervalMs?: number; onFinish?: (job: JobDto) => void } = {}) {
  const intervalMs = opts.intervalMs ?? 1000
  const [job, setJob] = useState<JobDto | null>(null)
  const [error, setError] = useState<unknown>(null)
  const onFinish = useRef(opts.onFinish)
  useEffect(() => {
    onFinish.current = opts.onFinish
  })

  useEffect(() => {
    if (!id) return
    let stop = false
    let timer: ReturnType<typeof setTimeout> | undefined
    const ctrl = new AbortController()
    const load = async () => {
      try {
        const j = await api<JobDto>(`/api/jobs/${id}`, { signal: ctrl.signal })
        if (stop) return
        setJob(j)
        setError(null)
        if (isActive(j)) timer = setTimeout(load, intervalMs)
        else onFinish.current?.(j)
      } catch (e) {
        if (stop || (e as Error)?.name === 'AbortError') return
        setError(e)
        // mạng chập chờn → thử lại chậm hơn
        timer = setTimeout(load, intervalMs * 3)
      }
    }
    void load()
    return () => {
      stop = true
      ctrl.abort()
      if (timer) clearTimeout(timer)
    }
  }, [id, intervalMs])

  return { job: id && job?.id === id ? job : null, error }
}

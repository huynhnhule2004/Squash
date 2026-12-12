'use client'

import { useFormatter, useTranslations } from 'next-intl'
import Link from 'next/link'
import { useCallback, useEffect, useRef, useState } from 'react'
import { toast } from 'sonner'
import { ArrowDownUpIcon, DownloadIcon, Loader2Icon, XIcon } from 'lucide-react'
import { ProgressBar } from '@/components/common/progress-bar'
import { Button } from '@/components/ui/button'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { api, errorMessage } from '@/lib/client/api'
import { JOBS_EVENT, downloadFile, takeAutoDownload, type JobDto } from '@/lib/client/jobs'
import { isActive, isIndeterminate, jobPercent } from '@/lib/jobs/progress'
import { cn } from '@/lib/utils'

const FAST_MS = 1500
const IDLE_MS = 60_000

/**
 * D57 — biểu tượng Import / Export trên thanh trên: danh sách việc nền (đang chạy + xong trong 24h), thanh tiến trình,
 * huỷ, tải file. Hỏi nhanh (1,5s) khi có việc đang chạy, chậm (60s) khi rảnh. Việc vừa kết thúc → toast.
 */
export function JobsIndicator() {
  const t = useTranslations('jobs')
  const tAll = useTranslations()
  const format = useFormatter()
  const [open, setOpen] = useState(false)
  const [items, setItems] = useState<JobDto[] | null>(null)
  const [error, setError] = useState(false)
  const prev = useRef<Map<string, JobDto['status']> | null>(null)
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const reload = useRef<() => void>(() => {})

  const announce = useCallback(
    (list: JobDto[]) => {
      const before = prev.current
      prev.current = new Map(list.map((j) => [j.id, j.status]))
      if (!before) {
        // lần tải đầu: chỉ tự tải export đã xong mà tab này đã bắt đầu (vd chuyển trang khi đang chạy)
        for (const j of list) if (j.status === 'DONE' && j.exportResult && takeAutoDownload(j.id)) downloadFile(j.exportResult.downloadUrl)
        return
      }
      for (const j of list) {
        const was = before.get(j.id)
        if (!was || !isActive({ status: was }) || isActive(j)) continue
        const project = j.project.name
        if (j.status === 'DONE' && j.type === 'EXPORT' && j.exportResult) {
          const auto = takeAutoDownload(j.id)
          if (auto) downloadFile(j.exportResult.downloadUrl)
          toast.success(t('exportReady', { project, count: j.exportResult.count }), {
            action: auto ? undefined : { label: t('download'), onClick: () => downloadFile(j.exportResult!.downloadUrl) },
          })
        } else if (j.status === 'DONE' && j.type === 'IMPORT' && j.importResult) {
          toast.success(t('importDone', { project, created: j.importResult.created }))
        } else if (j.status === 'FAILED') {
          const msg = j.error ? (tAll.has(j.error.key) ? tAll(j.error.key, j.error.params) : j.error.key) : ''
          toast.error(t(j.type === 'IMPORT' ? 'importFailed' : 'exportFailed', { project }), { description: msg })
        }
      }
    },
    [t, tAll],
  )

  const load = useCallback(async () => {
    if (timer.current) clearTimeout(timer.current)
    try {
      const r = await api<{ items: JobDto[] }>('/api/jobs')
      setItems(r.items)
      setError(false)
      announce(r.items)
      timer.current = setTimeout(() => reload.current(), r.items.some(isActive) ? FAST_MS : IDLE_MS)
    } catch {
      setError(true)
      timer.current = setTimeout(() => reload.current(), IDLE_MS)
    }
  }, [announce])

  useEffect(() => {
    reload.current = () => void load()
    const first = setTimeout(() => void load(), 0)
    const onChange = () => void load()
    const onVisible = () => document.visibilityState === 'visible' && void load()
    window.addEventListener(JOBS_EVENT, onChange)
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      clearTimeout(first)
      if (timer.current) clearTimeout(timer.current)
      window.removeEventListener(JOBS_EVENT, onChange)
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [load])

  const active = items?.filter(isActive).length ?? 0
  // Ẩn hẳn khi chưa có việc nào (đa số người dùng không import / export thường xuyên)
  if (!items?.length && !open) return null

  async function cancel(j: JobDto) {
    try {
      await api(`/api/jobs/${j.id}`, { method: 'PATCH', body: { action: 'cancel' } })
      void load()
    } catch (e) {
      toast.error(errorMessage(e, tAll))
    }
  }
  async function dismiss(j: JobDto) {
    setItems((xs) => xs?.filter((x) => x.id !== j.id) ?? null)
    await api(`/api/jobs/${j.id}`, { method: 'DELETE' }).catch(() => undefined)
  }

  return (
    <Popover
      open={open}
      onOpenChange={(o) => {
        setOpen(o)
        if (o) void load()
      }}
    >
      <PopoverTrigger asChild>
        <Button variant="ghost" size="icon" className="relative" aria-label={active ? t('openActive', { count: active }) : t('open')} data-testid="jobs-indicator">
          {active ? <Loader2Icon className="animate-spin" /> : <ArrowDownUpIcon />}
          {active > 0 && (
            <span className="absolute top-0.5 right-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-primary px-1 text-[10px] font-semibold text-primary-foreground tabular-nums ring-2 ring-background">
              {active}
            </span>
          )}
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-[min(24rem,calc(100vw-2rem))] p-0">
        <div className="border-b px-3 py-2 text-sm font-medium">{t('title')}</div>
        <div className="max-h-[60vh] overflow-y-auto">
          {error && !items ? (
            <p className="px-3 py-6 text-center text-sm text-muted-foreground">{t('loadError')}</p>
          ) : !items?.length ? (
            <p className="px-3 py-8 text-center text-sm text-muted-foreground">{t('empty')}</p>
          ) : (
            <ul className="grid">
              {items.map((j) => (
                <JobRow key={j.id} job={j} onCancel={() => void cancel(j)} onDismiss={() => void dismiss(j)} onNavigate={() => setOpen(false)} when={format.relativeTime(new Date(j.finishedAt ?? j.createdAt))} />
              ))}
            </ul>
          )}
        </div>
      </PopoverContent>
    </Popover>
  )
}

function JobRow({ job: j, onCancel, onDismiss, onNavigate, when }: { job: JobDto; onCancel: () => void; onDismiss: () => void; onNavigate: () => void; when: string }) {
  const t = useTranslations('jobs')
  const tAll = useTranslations()
  const running = isActive(j)
  const pct = jobPercent(j)
  const status = running
    ? j.cancelRequested
      ? t('canceling')
      : j.status === 'QUEUED'
        ? t('queued')
        : `${tAll.has(`jobs.phase_${j.phase}`) ? t(`phase_${j.phase}`) : ''}${(j.phase === 'writing' || j.phase === 'collecting' || j.phase === 'images') && j.total ? ` ${t('counter', { done: j.progress, total: j.total })}` : ''}`
    : j.status === 'DONE'
      ? j.importResult
        ? t('importDone', { project: j.project.key, created: j.importResult.created })
        : t('exportedCount', { count: j.exportResult?.count ?? 0 })
      : j.status === 'FAILED'
        ? j.error && tAll.has(j.error.key)
          ? tAll(j.error.key, j.error.params)
          : t('failed')
        : t('canceled')
  return (
    <li className="grid gap-1.5 border-b px-3 py-2.5 text-sm last:border-0" data-testid="job-row">
      <div className="flex items-start gap-2">
        <span className="grid min-w-0 flex-1 gap-0.5">
          <span className="truncate font-medium">
            {t(j.type === 'IMPORT' ? 'import' : 'export')} · {j.project.key}
            {j.label ? <span className="font-normal text-muted-foreground"> · {j.label}</span> : null}
          </span>
          <span className={cn('text-xs break-words', j.status === 'FAILED' ? 'text-destructive' : 'text-muted-foreground')}>
            {status}
            {!running && <> · {when}</>}
          </span>
        </span>
        {running ? (
          !j.cancelRequested && (
            <Button variant="ghost" size="sm" className="h-7 px-2" onClick={onCancel}>
              {t('cancel')}
            </Button>
          )
        ) : (
          <Button variant="ghost" size="icon" className="size-7" aria-label={t('dismiss')} onClick={onDismiss}>
            <XIcon />
          </Button>
        )}
      </div>
      {running && <ProgressBar value={pct} indeterminate={isIndeterminate(j)} label={status} />}
      {j.status === 'DONE' && j.exportResult && (
        <Button size="sm" variant="outline" className="justify-self-start" onClick={() => downloadFile(j.exportResult!.downloadUrl)}>
          <DownloadIcon /> {t('download')}
        </Button>
      )}
      {j.status === 'DONE' && j.importResult && (
        <Button size="sm" variant="outline" className="justify-self-start" asChild>
          <Link href={`/p/${j.project.key}?batch=${j.importResult.batchId}`} onClick={onNavigate}>
            {t('viewBatch')}
          </Link>
        </Button>
      )}
    </li>
  )
}

'use client'

// Trường IMAGES (SPEC §4.4): dán Ctrl+V, kéo thả hoặc chọn file; png/jpg/gif/webp/mp4 ≤ 20MB; thumbnail, bấm xem lớn.
// D65: thanh tiến trình từng file + ghi chú giới hạn dung lượng dưới vùng thả.
import { useTranslations } from 'next-intl'
import { useCallback, useEffect, useRef, useState } from 'react'
import { toast } from 'sonner'
import { ImagePlusIcon, Loader2Icon, PencilIcon, PlayIcon, XIcon } from 'lucide-react'
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog'
import { api, errorMessage } from '@/lib/client/api'
import { canRetryUpload, dismissUpload, enqueueUpload, retryUpload, useUploads } from '@/lib/client/upload-queue'
import { cn } from '@/lib/utils'
import { ImageAnnotator } from './image-annotator'

export type UploadedFile = { id: string; url: string; fileName: string; mimeType: string }

export const ACCEPTED_MIME = ['image/png', 'image/jpeg', 'image/gif', 'image/webp', 'video/mp4'] as const
export const MAX_UPLOAD_BYTES = 20 * 1024 * 1024

/** Byte → MB 1 chữ số thập phân cho dòng tiến trình. */
const mb = (bytes: number) => (bytes / 1024 / 1024).toFixed(1)

export function ImagesInput({
  id,
  projectKey,
  fieldKey,
  value,
  files,
  onChange,
  onFilesAdded,
  disabled,
  invalid,
  onUploadsStarted,
}: {
  id: string
  projectKey?: string
  fieldKey: string
  value: string[]
  files: Record<string, UploadedFile>
  onChange: (ids: string[]) => void
  onFilesAdded?: (f: UploadedFile[]) => void
  disabled?: boolean
  invalid?: boolean
  /** D66: báo form id các file (trong hàng đợi) do trường này bắt đầu tải — để lưu bug rồi tải tiếp nền */
  onUploadsStarted?: (queueIds: string[]) => void
}) {
  const t = useTranslations('issues')
  const tAll = useTranslations()
  const tClose = useTranslations('common')
  // D65/D66: tiến trình từng file (hàng đợi dùng chung) — trường này chỉ hiện file nó bắt đầu và chưa chuyển cho bug đã lưu
  const queue = useUploads()
  const [mine, setMine] = useState<string[]>([])
  const uploading = queue.filter((u) => mine.includes(u.id) && !u.target && u.status !== 'done')
  const [dragOver, setDragOver] = useState(false)
  const [preview, setPreview] = useState<UploadedFile | null>(null)
  const [annotating, setAnnotating] = useState<UploadedFile | null>(null)
  const inputRef = useRef<HTMLInputElement>(null)
  const zoneRef = useRef<HTMLDivElement>(null)
  const valueRef = useRef(value)
  useEffect(() => {
    valueRef.current = value
  }, [value])

  const upload = useCallback(
    async (list: File[]) => {
      if (!projectKey || disabled) return
      const ok: File[] = []
      for (const f of list) {
        if (!(ACCEPTED_MIME as readonly string[]).includes(f.type)) toast.error(t('fileTypeError', { name: f.name || 'file' }))
        else if (f.size > MAX_UPLOAD_BYTES) toast.error(t('fileSizeError', { name: f.name || 'file' }))
        else ok.push(f)
      }
      if (!ok.length) return
      const ids = ok.map((f, i) => {
        const name = f.name && f.name !== 'image.png' ? f.name : `paste-${Date.now()}-${i}.${f.type.split('/')[1] ?? 'png'}`
        return enqueueUpload({
          projectKey,
          fieldKey,
          file: f,
          name,
          onUploaded: (r) => {
            onFilesAdded?.([r])
            onChange([...valueRef.current, r.id])
          },
        })
      })
      setMine((m) => [...m, ...ids])
      onUploadsStarted?.(ids)
    },
    [projectKey, disabled, fieldKey, onChange, onFilesAdded, onUploadsStarted, t],
  )

  // Dán ảnh: bắt sự kiện paste trên vùng của trường (focus vào vùng) — form log bug cũng chuyển paste toàn cục vào đây.
  useEffect(() => {
    const el = zoneRef.current
    if (!el) return
    const onPaste = (e: ClipboardEvent) => {
      const fs = Array.from(e.clipboardData?.files ?? [])
      if (fs.length) {
        e.preventDefault()
        e.stopPropagation()
        void upload(fs)
      }
    }
    el.addEventListener('paste', onPaste)
    const onExternal = (e: Event) => void upload((e as CustomEvent<File[]>).detail)
    el.addEventListener('squash:paste-files', onExternal)
    return () => {
      el.removeEventListener('paste', onPaste)
      el.removeEventListener('squash:paste-files', onExternal)
    }
  }, [upload])

  /**
   * D49: lưu ảnh đã chú thích → upload file mới (cùng fieldKey) → thay id cũ tại đúng vị trí (thay hẳn ảnh gốc).
   * File gốc chưa gắn bug thì xoá ngay (để che mờ có tác dụng thật); đã gắn bug thì server xoá khi lưu bug.
   */
  async function saveAnnotated(original: UploadedFile, file: File): Promise<boolean> {
    if (!projectKey) return false
    const fd = new FormData()
    fd.append('file', file, file.name)
    fd.append('projectKey', projectKey)
    fd.append('fieldKey', fieldKey)
    try {
      const r = await api<UploadedFile>('/api/uploads', { formData: fd })
      onFilesAdded?.([r])
      onChange(valueRef.current.map((x) => (x === original.id ? r.id : x)))
      void api(`/api/uploads/${original.id}`, { method: 'DELETE' }).catch(() => undefined)
      setAnnotating(null)
      toast.success(t('annotateSaved'))
      return true
    } catch (e) {
      toast.error(errorMessage(e, tAll))
      return false
    }
  }

  return (
    <div className="grid gap-2">
      <div
        ref={zoneRef}
        id={id}
        tabIndex={disabled ? -1 : 0}
        role="button"
        data-invalid={invalid || undefined}
        aria-disabled={disabled}
        data-images-field={fieldKey}
        onClick={() => !disabled && inputRef.current?.click()}
        onKeyDown={(e) => {
          if ((e.key === 'Enter' || e.key === ' ') && !disabled) {
            e.preventDefault()
            inputRef.current?.click()
          }
        }}
        onDragOver={(e) => {
          e.preventDefault()
          if (!disabled) setDragOver(true)
        }}
        onDragLeave={() => setDragOver(false)}
        onDrop={(e) => {
          e.preventDefault()
          setDragOver(false)
          void upload(Array.from(e.dataTransfer.files))
        }}
        className={cn(
          'flex cursor-pointer items-center justify-center gap-2 rounded-lg border border-dashed px-3 py-4 text-sm text-muted-foreground outline-none hover:bg-accent/40 focus-visible:ring-2 focus-visible:ring-ring data-invalid:border-destructive',
          dragOver && 'border-primary bg-primary/5',
          disabled && 'cursor-not-allowed opacity-50',
        )}
      >
        {uploading.some((u) => u.status !== 'error') ? <Loader2Icon className="size-4 animate-spin" /> : <ImagePlusIcon className="size-4" />}
        {t('dropHint')}
        <input
          ref={inputRef}
          type="file"
          multiple
          hidden
          accept={ACCEPTED_MIME.join(',')}
          onChange={(e) => {
            void upload(Array.from(e.target.files ?? []))
            e.target.value = ''
          }}
        />
      </div>
      <p className="text-xs text-muted-foreground">{t('uploadLimit', { mb: MAX_UPLOAD_BYTES / 1024 / 1024 })}</p>
      {uploading.length > 0 && (
        <ul className="grid gap-1.5" aria-label={t('uploadProgress')}>
          {uploading.map((u) => {
            const pct = u.total ? Math.round((u.loaded / u.total) * 100) : 0
            const failed = u.status === 'error'
            return (
              <li key={u.id} className={cn('grid gap-1 rounded-md border bg-muted/40 px-2.5 py-1.5 text-xs', failed && 'border-destructive/50')}>
                <div className="flex min-w-0 items-center justify-between gap-2">
                  <span className="min-w-0 truncate">{u.name}</span>
                  {failed ? (
                    <span className="flex shrink-0 items-center gap-1">
                      {canRetryUpload(u) && (
                        <button type="button" className="rounded px-1.5 py-0.5 font-medium text-primary hover:bg-accent" onClick={() => retryUpload(u.id)}>
                          {t('uploadRetry')}
                        </button>
                      )}
                      <button
                        type="button"
                        aria-label={t('uploadDismiss', { name: u.name })}
                        className="rounded p-0.5 text-muted-foreground hover:bg-accent hover:text-foreground"
                        onClick={() => {
                          dismissUpload(u.id)
                          setMine((m) => m.filter((x) => x !== u.id))
                        }}
                      >
                        <XIcon className="size-3.5" />
                      </button>
                    </span>
                  ) : (
                    <span className="shrink-0 tabular-nums text-muted-foreground">
                      {pct < 100 ? t('uploadProgressMb', { done: mb(u.loaded), total: mb(u.total), pct }) : t('uploadProcessing')}
                    </span>
                  )}
                </div>
                {failed ? (
                  <p className="text-destructive" role="alert">
                    {t('uploadFailed', { reason: errorMessage(u.error, tAll) })}
                  </p>
                ) : (
                  <div
                    role="progressbar"
                    aria-label={u.name}
                    aria-valuemin={0}
                    aria-valuemax={100}
                    aria-valuenow={pct}
                    className="h-1.5 overflow-hidden rounded-full bg-muted"
                  >
                    <div className="h-full rounded-full bg-primary transition-[width] duration-200" style={{ width: `${pct}%` }} />
                  </div>
                )}
              </li>
            )
          })}
        </ul>
      )}
      {value.length > 0 && (
        <ul className="grid grid-cols-[repeat(auto-fill,minmax(9rem,1fr))] gap-2" aria-label={t('attachments')}>
          {value.map((fid) => {
            const f = files[fid]
            return (
              <li key={fid} className="group relative grid gap-1">
                <button
                  type="button"
                  onClick={() => f && setPreview(f)}
                  aria-label={f ? t('zoomImage', { name: f.fileName }) : undefined}
                  className="block aspect-[16/10] w-full overflow-hidden rounded-md border bg-muted focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
                  title={f?.fileName}
                >
                  {f?.mimeType.startsWith('video/') ? (
                    <span className="flex size-full items-center justify-center">
                      <PlayIcon className="size-6 text-muted-foreground" />
                    </span>
                  ) : f ? (
                    // eslint-disable-next-line @next/next/no-img-element -- ảnh người dùng qua /api/files, không tối ưu hoá
                    <img src={f.url} alt={f.fileName} className="size-full object-cover" />
                  ) : null}
                </button>
                <span className="truncate text-xs text-muted-foreground" title={f?.fileName}>
                  {f?.fileName}
                </span>
                {!disabled && f && f.mimeType.startsWith('image/') && projectKey && (
                  <button
                    type="button"
                    aria-label={t('annotate', { name: f.fileName })}
                    title={t('annotate', { name: f.fileName })}
                    onClick={() => setAnnotating(f)}
                    className="absolute top-1.5 left-1.5 flex size-7 items-center justify-center rounded-md border bg-background/90 shadow-sm backdrop-blur transition-opacity group-hover:opacity-100 hover:bg-background focus-visible:opacity-100 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none coarse:opacity-100 sm:opacity-0"
                  >
                    <PencilIcon className="size-3.5" />
                  </button>
                )}
                {!disabled && (
                  <button
                    type="button"
                    aria-label={t('removeFile')}
                    onClick={() => onChange(value.filter((x) => x !== fid))}
                    className="absolute top-1.5 right-1.5 flex size-7 items-center justify-center rounded-md border bg-background/90 shadow-sm backdrop-blur transition-opacity group-hover:opacity-100 hover:bg-background hover:text-destructive focus-visible:opacity-100 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none coarse:opacity-100 sm:opacity-0"
                  >
                    <XIcon className="size-3.5" />
                  </button>
                )}
              </li>
            )
          })}
        </ul>
      )}
      {annotating && (
        <ImageAnnotator
          open
          src={annotating.url}
          fileName={annotating.fileName}
          maxBytes={MAX_UPLOAD_BYTES}
          onCancel={() => setAnnotating(null)}
          onSave={(file) => saveAnnotated(annotating, file)}
        />
      )}
      <Dialog open={!!preview} onOpenChange={(o) => !o && setPreview(null)}>
        <DialogContent className="max-w-[min(90vw,1200px)] p-2 sm:max-w-[min(90vw,1200px)]" closeLabel={tClose('close')}>
          <DialogTitle className="sr-only">{preview?.fileName}</DialogTitle>
          {preview &&
            (preview.mimeType.startsWith('video/') ? (
              <video src={preview.url} controls className="max-h-[80vh] w-full" />
            ) : (
              // eslint-disable-next-line @next/next/no-img-element -- xem ảnh gốc
              <img src={preview.url} alt={preview.fileName} className="max-h-[80vh] w-full object-contain" />
            ))}
        </DialogContent>
      </Dialog>
    </div>
  )
}

'use client'

import { useRouter } from 'next/navigation'
import { useTranslations } from 'next-intl'
import { useRef, useState } from 'react'
import { toast } from 'sonner'
import { ImagesInput, type UploadedFile } from '@/components/fields/images-input'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { api, ApiError, errorMessage } from '@/lib/client/api'
import { POST_TYPES, type PostTypeValue } from '@/lib/validators/posts'
import { cn } from '@/lib/utils'
import { POST_TYPE_COLOR } from './post-type-badge'
import { Markdown } from './markdown'
import { MentionMembersProvider, MentionTextarea } from './mention-textarea'

export type PostFormInitial = {
  id?: string
  type: PostTypeValue
  title: string
  body: string
  images: UploadedFile[]
}

/** D50 — viết / sửa bài: loại, tiêu đề, nội dung markdown (xem trước), ảnh (dán / kéo thả / chú thích). */
export function PostForm({ projectKey, initial }: { projectKey: string; initial?: PostFormInitial }) {
  const t = useTranslations('knowledge')
  const tAll = useTranslations()
  const router = useRouter()
  const [type, setType] = useState<PostTypeValue>(initial?.type ?? 'ANNOUNCEMENT')
  const [title, setTitle] = useState(initial?.title ?? '')
  const [body, setBody] = useState(initial?.body ?? '')
  const [images, setImages] = useState<string[]>(initial?.images.map((i) => i.id) ?? [])
  const [files, setFiles] = useState<Record<string, UploadedFile>>(
    Object.fromEntries((initial?.images ?? []).map((i) => [i.id, i])),
  )
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState(false)
  const [preview, setPreview] = useState(false)
  const formRef = useRef<HTMLFormElement>(null)
  const sending = useRef(false)

  async function submit() {
    if (sending.current) return
    if (!title.trim()) {
      setErrors({ title: tAll('errors.required') })
      return
    }
    sending.current = true
    setBusy(true)
    try {
      const payload = { type, title, body, images }
      if (initial?.id) {
        await api(`/api/projects/${projectKey}/posts/${initial.id}`, {
          method: 'PUT',
          body: payload,
        })
        toast.success(t('updated'))
        router.push(`/p/${projectKey}/knowledge/${initial.id}`)
      } else {
        const r = await api<{ id: string }>(`/api/projects/${projectKey}/posts`, { body: payload })
        toast.success(t('created'))
        router.push(`/p/${projectKey}/knowledge/${r.id}`)
      }
      router.refresh()
    } catch (e) {
      if (e instanceof ApiError && e.fields) setErrors(e.fields)
      toast.error(errorMessage(e, tAll))
      sending.current = false
      setBusy(false)
    }
  }

  function onPaste(e: React.ClipboardEvent) {
    const list = Array.from(e.clipboardData?.files ?? [])
    if (!list.length) return
    if ((e.target as HTMLElement).closest('[data-images-field]')) return
    e.preventDefault()
    formRef.current?.querySelector('[data-images-field]')?.dispatchEvent(new CustomEvent('squash:paste-files', { detail: list }))
  }

  return (
    <MentionMembersProvider projectKey={projectKey}>
      <form
        ref={formRef}
        className="grid gap-4"
        onPaste={onPaste}
        onSubmit={(e) => {
          e.preventDefault()
          void submit()
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
            e.preventDefault()
            void submit()
          }
        }}
      >
        <div className="grid gap-2">
          <Label>{t('type')}</Label>
          <div className="flex w-fit items-center rounded-md border bg-muted/60 p-0.5" role="radiogroup" aria-label={t('type')}>
            {POST_TYPES.map((ty) => (
              <button
                key={ty}
                type="button"
                role="radio"
                aria-checked={type === ty}
                onClick={() => setType(ty)}
                className={cn(
                  'flex h-7 items-center gap-1.5 rounded-[5px] px-3 text-[13px] text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/50',
                  type === ty && 'bg-background font-medium text-foreground shadow-sm dark:bg-input/60',
                )}
              >
                <span aria-hidden className="size-2 rounded-full" style={{ background: POST_TYPE_COLOR[ty] }} />
                {t(`type${ty}`)}
              </button>
            ))}
          </div>
        </div>
        <div className="grid gap-2">
          <Label htmlFor="post-title">{t('postTitle')}</Label>
          <Input
            id="post-title"
            value={title}
            maxLength={200}
            autoFocus
            className="h-11 text-lg font-medium md:text-lg"
            aria-invalid={!!errors.title}
            onChange={(e) => {
              setTitle(e.target.value)
              setErrors((x) => ({ ...x, title: '' }))
            }}
          />
          {errors.title && <p className="text-sm text-destructive">{errors.title}</p>}
        </div>
        <div className="grid gap-2">
          <div className="flex items-center justify-between">
            <Label htmlFor="post-body">{t('body')}</Label>
            <div className="flex gap-1 text-xs">
              <button
                type="button"
                className={cn('rounded px-2 py-0.5', !preview && 'bg-muted font-medium')}
                onClick={() => setPreview(false)}
              >
                {tAll('common.edit')}
              </button>
              <button
                type="button"
                className={cn('rounded px-2 py-0.5', preview && 'bg-muted font-medium')}
                onClick={() => setPreview(true)}
              >
                {tAll('knowledge.preview')}
              </button>
            </div>
          </div>
          {preview ? (
            <div className="min-h-40 rounded-md border p-3">
              <Markdown source={body} projectKey={projectKey} />
            </div>
          ) : (
            <MentionTextarea id="post-body" value={body} rows={10} maxLength={20000} onChange={setBody} />
          )}
          <p className="text-xs text-muted-foreground">{t('bodyHint', { example: `${projectKey}-12` })}</p>
          <p className="text-xs text-muted-foreground">{t('mentionHint')}</p>
          {errors.body && <p className="text-sm text-destructive">{errors.body}</p>}
        </div>
        <div className="grid gap-2">
          <Label htmlFor="post-images">{t('images')}</Label>
          <ImagesInput
            id="post-images"
            projectKey={projectKey}
            fieldKey="post"
            value={images}
            files={files}
            onChange={setImages}
            onFilesAdded={(added) =>
              setFiles((prev) => ({
                ...prev,
                ...Object.fromEntries(added.map((a) => [a.id, a])),
              }))
            }
          />
        </div>
        <div className="flex gap-2">
          <Button type="submit" disabled={busy}>
            {busy ? tAll('common.saving') : initial?.id ? tAll('common.save') : t('publish')}
          </Button>
          <Button type="button" variant="ghost" onClick={() => router.back()}>
            {tAll('common.cancel')}
          </Button>
        </div>
      </form>
    </MentionMembersProvider>
  )
}

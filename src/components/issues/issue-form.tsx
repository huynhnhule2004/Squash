'use client'

// Form log bug (SPEC §4.4): sinh từ template, zod động dùng chung server, dán ảnh Ctrl+V,
// Ctrl+Enter = lưu, "Lưu & tạo tiếp" giữ giá trị các trường rememberValue.
import { zodResolver } from '@hookform/resolvers/zod'
import { useTranslations } from 'next-intl'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useCallback, useMemo, useRef, useState } from 'react'
import { Controller, useForm, useWatch } from 'react-hook-form'
import { toast } from 'sonner'
import { useErrorText } from '@/components/common/use-error-text'
import { FieldInput, FieldRow, MemberSelect } from '@/components/fields/field-input'
import type { UploadedFile } from '@/components/fields/images-input'
import { StatusSelect } from '@/components/fields/status-select'
import { SimilarIssues } from './similar-issues'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Input } from '@/components/ui/input'
import { ApiError, api, errorMessage } from '@/lib/client/api'
import { buildValuesSchema } from '@/lib/fields/build-schema'
import type { FieldLike, MemberLike, StatusLike } from '@/lib/fields/types'
import { z } from '@/lib/validators/zod-i18n'

type FormValues = { title: string; statusId: string; assigneeId: string | null; values: Record<string, unknown> }

export function IssueForm({
  projectKey,
  fields,
  statuses,
  members,
  currentUserId,
  readOnly,
  github,
  onCreated,
  onCancel,
}: {
  projectKey: string
  fields: FieldLike[]
  statuses: StatusLike[]
  members: MemberLike[]
  currentUserId: string
  readOnly?: boolean
  /** D47: dự án đã nối repo → hiện ô "Tạo issue GitHub" (mặc định tick) */
  github?: { connected: boolean; repo: string | null }
  /** Khi mở dạng modal: báo về thay vì điều hướng */
  onCreated?: (code: string, number: number) => void
  /** Khi mở dạng modal: nút Huỷ đóng modal thay vì điều hướng */
  onCancel?: () => void
}) {
  const t = useTranslations('issues')
  const tAll = useTranslations()
  const errText = useErrorText()
  const router = useRouter()
  const formRef = useRef<HTMLFormElement>(null)
  const titleRef = useRef<HTMLInputElement | null>(null)
  const [files, setFiles] = useState<Record<string, UploadedFile>>({})
  const [createOnGithub, setCreateOnGithub] = useState(!!github?.connected)
  const defaultStatus = statuses.find((s) => s.isDefault)?.id ?? statuses[0]?.id ?? ''
  const imageFields = fields.filter((f) => f.type === 'IMAGES')

  // Cùng schema với server (memberIds để kiểm trường USER)
  const schema = useMemo(
    () =>
      z.object({
        title: z.string().trim().min(1).max(300),
        statusId: z.string().min(1),
        assigneeId: z.string().nullable(),
        values: buildValuesSchema(fields, { mode: 'create', memberIds: new Set(members.filter((m) => !m.former).map((m) => m.id)) }),
      }),
    [fields, members],
  )

  const emptyValues = useCallback(
    (keep?: Record<string, unknown>) => {
      const v: Record<string, unknown> = {}
      for (const f of fields) {
        if (keep && f.rememberValue && keep[f.key] !== undefined) v[f.key] = keep[f.key]
        else if (f.type === 'CHECKBOX') v[f.key] = false
        else if (f.type === 'IMAGES' || f.type === 'MULTISELECT') v[f.key] = []
        else v[f.key] = ''
      }
      return v
    },
    [fields],
  )

  const form = useForm<FormValues>({
    resolver: zodResolver(schema) as never,
    defaultValues: { title: '', statusId: defaultStatus, assigneeId: null, values: emptyValues() },
  })
  const { errors, isSubmitting } = form.formState
  const fieldErrors = (errors.values ?? {}) as Record<string, { message?: string } | undefined>

  const save = async (v: FormValues, mode: 'save' | 'new') => {
    try {
      const r = await api<{ code: string; number: number }>(`/api/projects/${projectKey}/issues`, {
        body: { title: v.title, statusId: v.statusId, assigneeId: v.assigneeId, values: v.values },
      })
      // D47: tạo issue GitHub SAU khi bug đã lưu — lỗi GitHub chỉ cảnh báo, bug vẫn còn (bấm tạo lại ở trang chi tiết)
      if (github?.connected && createOnGithub) {
        try {
          const gh = await api<{ number: number }>(`/api/projects/${projectKey}/issues/${r.number}/github`, { method: 'POST' })
          toast.success(tAll('github.created', { number: gh.number }))
        } catch (ghErr) {
          toast.warning(tAll('github.createFailed', { reason: errorMessage(ghErr, tAll) }), { duration: 10_000 })
        }
      }
      if (mode === 'new') {
        toast.success(t('created', { code: r.code }), {
          action: { label: t('createdOpen'), onClick: () => router.push(`/p/${projectKey}/${r.number}`) },
        })
        // giữ trường rememberValue, reset phần còn lại, focus lại tiêu đề
        form.reset({ title: '', statusId: v.statusId, assigneeId: v.assigneeId, values: emptyValues(v.values) })
        setTimeout(() => titleRef.current?.focus(), 0)
        router.refresh()
      } else if (onCreated) {
        onCreated(r.code, r.number)
      } else {
        toast.success(t('created', { code: r.code }))
        router.push(`/p/${projectKey}/${r.number}`)
        router.refresh()
      }
    } catch (e) {
      if (e instanceof ApiError && e.fields) {
        // lỗi server theo từng trường: "values.priority" / "title"
        const system = new Set(['title', 'statusId', 'assigneeId'])
        for (const [path, msg] of Object.entries(e.fields)) {
          // values được validate riêng ở server → path là key trường, form dùng "values.<key>"
          const name = system.has(path) || path.startsWith('values.') ? path : `values.${path}`
          form.setError(name as 'title', { message: msg })
        }
        toast.error(e.message)
      } else {
        toast.error(errorMessage(e, tAll))
      }
    }
  }
  // Chặn gửi 2 lần (Ctrl+Enter / bấm nhanh): isSubmitting chưa kịp cập nhật giữa 2 sự kiện → tạo trùng bug
  const submitting = useRef(false)
  const submit = async (mode: 'save' | 'new', e?: React.BaseSyntheticEvent) => {
    e?.preventDefault()
    if (submitting.current) return
    submitting.current = true
    try {
      await form.handleSubmit((v) => save(v, mode))(e)
    } finally {
      submitting.current = false
    }
  }
  const submitSave = (e?: React.BaseSyntheticEvent) => submit('save', e)
  const submitNew = (e?: React.BaseSyntheticEvent) => submit('new', e)

  function onKeyDown(e: React.KeyboardEvent) {
    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
      e.preventDefault()
      void submitSave()
    }
  }

  // Dán ảnh ở bất kỳ đâu trong form → chuyển vào trường IMAGES đầu tiên (hoặc trường đang focus)
  function onPaste(e: React.ClipboardEvent) {
    const list = Array.from(e.clipboardData?.files ?? [])
    if (!list.length || !imageFields.length) return
    const target = (e.target as HTMLElement).closest('[data-images-field]') as HTMLElement | null
    if (target) return // vùng ảnh tự xử lý
    e.preventDefault()
    const zone = formRef.current?.querySelector(`[data-images-field="${imageFields[0].key}"]`)
    zone?.dispatchEvent(new CustomEvent('squash:paste-files', { detail: list }))
  }

  const titleReg = form.register('title')
  const titleValue = useWatch({ control: form.control, name: 'title' })

  return (
    <form
      ref={formRef}
      onSubmit={submitSave}
      onKeyDown={onKeyDown}
      onPaste={onPaste}
      className="grid gap-5 rounded-lg border bg-card p-4 sm:p-6"
      noValidate
    >
      <FieldRow field={{ label: t('title'), required: true }} htmlFor="issue-title" error={errText(errors.title)}>
        <Input
          id="issue-title"
          autoFocus
          aria-invalid={!!errors.title}
          disabled={readOnly}
          {...titleReg}
          ref={(el) => {
            titleReg.ref(el)
            titleRef.current = el
          }}
        />
      </FieldRow>
      {!readOnly && <SimilarIssues projectKey={projectKey} title={titleValue ?? ''} />}

      <div className="grid gap-4 sm:grid-cols-2">
        <FieldRow field={{ label: t('status'), required: false }} htmlFor="issue-status">
          <Controller
            control={form.control}
            name="statusId"
            render={({ field }) => (
              <StatusSelect id="issue-status" statuses={statuses} value={field.value} onChange={field.onChange} disabled={readOnly} />
            )}
          />
        </FieldRow>
        <FieldRow field={{ label: t('assignee'), required: false }} htmlFor="issue-assignee">
          <Controller
            control={form.control}
            name="assigneeId"
            render={({ field }) => (
              <div className="flex items-center gap-2">
                <MemberSelect
                  id="issue-assignee"
                  value={field.value}
                  onChange={(v) => field.onChange(v ?? null)}
                  members={members}
                  disabled={readOnly}
                  placeholder={t('unassigned')}
                  className="sm:w-full"
                />
                {field.value !== currentUserId && members.some((m) => m.id === currentUserId) && (
                  <Button type="button" variant="ghost" size="sm" className="shrink-0" onClick={() => field.onChange(currentUserId)} disabled={readOnly}>
                    {t('assignToMe')}
                  </Button>
                )}
              </div>
            )}
          />
        </FieldRow>
      </div>

      {fields.map((f) => (
        <FieldRow key={f.key} field={f} htmlFor={`v-${f.key}`} error={errText(fieldErrors[f.key])}>
          <Controller
            control={form.control}
            name={`values.${f.key}`}
            render={({ field }) => (
              <FieldInput
                field={f}
                id={`v-${f.key}`}
                value={field.value}
                onChange={field.onChange}
                invalid={!!fieldErrors[f.key]}
                members={members}
                projectKey={projectKey}
                files={files}
                onFilesAdded={(added) => setFiles((prev) => ({ ...prev, ...Object.fromEntries(added.map((a) => [a.id, a])) }))}
                disabled={readOnly}
              />
            )}
          />
        </FieldRow>
      ))}

      <div className="flex flex-wrap items-center justify-end gap-2 border-t pt-4">
        {github?.connected && (
          <label className="mr-auto flex items-center gap-2 text-sm">
            <Checkbox
              checked={createOnGithub}
              onCheckedChange={(c) => setCreateOnGithub(c === true)}
              disabled={readOnly}
            />
            <span>{tAll('github.createOnLog', { repo: github.repo ?? '' })}</span>
          </label>
        )}
        {onCancel ? (
          <Button type="button" variant="ghost" onClick={onCancel}>
            {tAll('common.cancel')}
          </Button>
        ) : (
          <Button type="button" variant="ghost" asChild>
            <Link href={`/p/${projectKey}`}>{tAll('common.cancel')}</Link>
          </Button>
        )}
        <Button type="button" variant="outline" disabled={isSubmitting || readOnly} onClick={submitNew}>
          {t('saveAndNew')}
        </Button>
        <Button type="submit" disabled={isSubmitting || readOnly}>
          {t('save')} <kbd className="ml-1 hidden rounded bg-primary-foreground/20 px-1 text-[10px] sm:inline">Ctrl+↵</kbd>
        </Button>
      </div>
    </form>
  )
}

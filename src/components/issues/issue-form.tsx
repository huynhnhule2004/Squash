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
import { Switch } from '@/components/ui/switch'
import { CircleDotIcon } from 'lucide-react'
import { cn } from '@/lib/utils'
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
  modal = false,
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
  /** D56: bố cục modal (một cột) */
  modal?: boolean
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
  const errorCount = Object.keys(fieldErrors).length + (errors.title ? 1 : 0)

  // D56: trang rộng → form chính trái, cột phải (thuộc tính); modal → một cột, thuộc tính lưới 2 cột dưới tiêu đề.
  // Cột phải gồm Trạng thái, Người được giao và các trường "ngắn" (SELECT / USER / DATE / CHECKBOX / NUMBER);
  // trường chữ dài + ảnh nằm ở cột chính. Expected + Actual (nhận theo nhãn) đặt cạnh nhau.
  const SIDE_TYPES = new Set(['SELECT', 'MULTISELECT', 'USER', 'DATE', 'CHECKBOX', 'NUMBER'])
  const sideFields = fields.filter((f) => SIDE_TYPES.has(f.type))
  const mainFields = fields.filter((f) => !SIDE_TYPES.has(f.type))
  const expected = mainFields.find((f) => f.type === 'TEXTAREA' && /expect|mong đợi|kỳ vọng/i.test(f.label))
  const actual = mainFields.find((f) => f.type === 'TEXTAREA' && /actual|thực tế/i.test(f.label))

  const renderField = (f: FieldLike) => (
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
  )

  const mainBlocks: React.ReactNode[] = []
  for (const f of mainFields) {
    if (expected && actual && (f === expected || f === actual)) {
      if (f === (mainFields.indexOf(expected) < mainFields.indexOf(actual) ? expected : actual)) {
        mainBlocks.push(
          <div key="pair" className="grid gap-4 md:grid-cols-2">
            {renderField(expected)}
            {renderField(actual)}
          </div>,
        )
      }
      continue
    }
    mainBlocks.push(renderField(f))
  }

  const statusRow = (
    <FieldRow field={{ label: t('status'), required: false }} htmlFor="issue-status">
      <Controller
        control={form.control}
        name="statusId"
        render={({ field }) => (
          <StatusSelect id="issue-status" statuses={statuses} value={field.value} onChange={field.onChange} disabled={readOnly} />
        )}
      />
    </FieldRow>
  )
  const assigneeRow = (
    <Controller
      control={form.control}
      name="assigneeId"
      render={({ field }) => (
        <div className="grid gap-1.5">
          <div className="flex items-center justify-between gap-2">
            <label htmlFor="issue-assignee" className="text-sm font-medium">
              {t('assignee')}
            </label>
            {field.value !== currentUserId && members.some((m) => m.id === currentUserId) && (
              <Button
                type="button"
                variant="link"
                size="sm"
                className="h-auto p-0 text-[13px]"
                onClick={() => field.onChange(currentUserId)}
                disabled={readOnly}
              >
                {t('assignToMe')}
              </Button>
            )}
          </div>
          <MemberSelect
            id="issue-assignee"
            value={field.value}
            onChange={(v) => field.onChange(v ?? null)}
            members={members}
            disabled={readOnly}
            placeholder={t('unassigned')}
            avatars
            className="sm:w-full"
          />
        </div>
      )}
    />
  )
  const githubRow = github?.connected && (
    <label className="flex items-start gap-3 rounded-lg border bg-card p-3 text-sm">
      <CircleDotIcon className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden />
      <span className="grid min-w-0 flex-1 gap-0.5">
        <span className="font-medium">{tAll('github.createButton')}</span>
        <span className="text-xs text-muted-foreground">{t('githubHint', { repo: github.repo ?? '' })}</span>
      </span>
      <Switch
        checked={createOnGithub}
        onCheckedChange={setCreateOnGithub}
        disabled={readOnly}
        aria-label={tAll('github.createOnLog', { repo: github.repo ?? '' })}
      />
    </label>
  )

  const titleBlock = (
    <div className="grid gap-2">
      <FieldRow field={{ label: t('title'), required: true }} htmlFor="issue-title" error={errText(errors.title)}>
        <Input
          id="issue-title"
          autoFocus
          aria-invalid={!!errors.title}
          disabled={readOnly}
          placeholder={t('titlePlaceholder')}
          className="h-10 text-[15px] md:text-[15px]"
          {...titleReg}
          ref={(el) => {
            titleReg.ref(el)
            titleRef.current = el
          }}
        />
      </FieldRow>
      {!readOnly && <SimilarIssues projectKey={projectKey} title={titleValue ?? ''} />}
    </div>
  )

  const footer = (
    <div
      className={cn(
        'flex items-center gap-2 border-t bg-background/95 py-3 backdrop-blur',
        modal ? 'sticky -bottom-6 -mx-6 mt-2 px-6 pb-[calc(0.75rem+env(safe-area-inset-bottom))]' : 'sticky bottom-0 z-20 -mx-4 px-4 pb-[calc(0.75rem+env(safe-area-inset-bottom))] sm:-mx-6 sm:px-6',
      )}
    >
      <span className="mr-auto min-w-0 text-xs text-muted-foreground" aria-live="polite">
        {errorCount > 0 ? (
          <span className="font-medium text-destructive">{t('fixErrors', { count: errorCount })}</span>
        ) : (
          <span className="hidden sm:inline">{t('requiredNote')}</span>
        )}
      </span>
      {onCancel ? (
        <Button type="button" variant="ghost" onClick={onCancel}>
          {tAll('common.cancel')}
        </Button>
      ) : (
        <Button type="button" variant="ghost" asChild>
          <Link href={`/p/${projectKey}`}>{tAll('common.cancel')}</Link>
        </Button>
      )}
      <Button type="button" variant="outline" className="hidden sm:inline-flex" disabled={isSubmitting || readOnly} onClick={submitNew}>
        {t('saveAndNew')}
      </Button>
      <Button type="submit" disabled={isSubmitting || readOnly}>
        {t('saveBug')}
        <kbd className="ml-1 hidden rounded bg-primary-foreground/20 px-1 font-mono text-[10px] sm:inline coarse:hidden">Ctrl ↵</kbd>
      </Button>
    </div>
  )

  return (
    <form ref={formRef} onSubmit={submitSave} onKeyDown={onKeyDown} onPaste={onPaste} className="grid gap-5" noValidate>
      {modal ? (
        <>
          {titleBlock}
          <div className="grid gap-4 sm:grid-cols-2 [&_[data-slot=select-trigger]]:w-full">
            {statusRow}
            {assigneeRow}
            {sideFields.map(renderField)}
          </div>
          {mainBlocks}
          {githubRow}
        </>
      ) : (
        <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_300px]">
          <div className="grid min-w-0 content-start gap-5">
            {titleBlock}
            {mainBlocks}
          </div>
          <aside className="grid content-start gap-3 lg:sticky lg:top-16 lg:self-start">
            <div className="grid gap-4 rounded-lg border bg-card p-4 [&_[data-slot=select-trigger]]:w-full [&_input[type=date]]:w-full">
              {statusRow}
              {assigneeRow}
              {sideFields.map(renderField)}
            </div>
            {githubRow}
          </aside>
        </div>
      )}
      {footer}
    </form>
  )
}

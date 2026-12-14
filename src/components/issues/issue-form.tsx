'use client'

// Form log bug (SPEC §4.4): sinh từ template, zod động dùng chung server, dán ảnh Ctrl+V,
// Ctrl+Enter = lưu, "Lưu & tạo tiếp" giữ giá trị các trường rememberValue.
// D61: tự lưu nháp (localStorage theo user + dự án), khôi phục khi mở lại form.
import { zodResolver } from '@hookform/resolvers/zod'
import { useFormatter, useTranslations } from 'next-intl'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Controller, useForm, useWatch } from 'react-hook-form'
import { toast } from 'sonner'
import { useErrorText } from '@/components/common/use-error-text'
import { FieldInput, FieldRow, MemberSelect } from '@/components/fields/field-input'
import { StatusSelect } from '@/components/fields/status-select'
import { SimilarIssues } from './similar-issues'
import { Button } from '@/components/ui/button'
import { Switch } from '@/components/ui/switch'
import { CircleDotIcon, HistoryIcon } from 'lucide-react'
import { Confirm } from '@/components/common/confirm'
import { cn } from '@/lib/utils'
import { Input } from '@/components/ui/input'
import { ApiError, api, errorMessage } from '@/lib/client/api'
import { buildValuesSchema } from '@/lib/fields/build-schema'
import type { FieldLike, MemberLike, StatusLike } from '@/lib/fields/types'
import { z } from '@/lib/validators/zod-i18n'
import { type DraftFile, clearDraft, draftKey, readDraft, sanitizeDraft, writeDraft } from '@/lib/client/issue-draft'
import { forgetUploads, getUploads, handOffUploads } from '@/lib/client/upload-queue'

type FormValues = {
  title: string
  statusId: string
  assigneeId: string | null
  values: Record<string, unknown>
}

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
  const format = useFormatter()
  const [files, setFiles] = useState<Record<string, DraftFile>>({})
  const [createOnGithub, setCreateOnGithub] = useState(!!github?.connected)
  const defaultStatus = statuses.find((s) => s.isDefault)?.id ?? statuses[0]?.id ?? ''
  const imageFields = fields.filter((f) => f.type === 'IMAGES')
  // D66: file do form này bắt đầu tải (hàng đợi nền). Lưu bug khi còn file đang tải → bug lưu ngay, file gắn sau.
  const pendingUploads = useRef<string[]>([])
  useEffect(() => {
    const ids = pendingUploads
    // đóng form mà chưa lưu: bỏ file đang tải của form (file đã tải nhưng không gắn bug → server dọn sau 24h)
    return () => forgetUploads(ids.current)
  }, [])

  // Cùng schema với server (memberIds để kiểm trường USER)
  const schema = useMemo(
    () =>
      z.object({
        title: z.string().trim().min(1).max(300),
        statusId: z.string().min(1),
        assigneeId: z.string().nullable(),
        values: buildValuesSchema(fields, {
          mode: 'create',
          memberIds: new Set(members.filter((m) => !m.former).map((m) => m.id)),
        }),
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
    defaultValues: {
      title: '',
      statusId: defaultStatus,
      assigneeId: null,
      values: emptyValues(),
    },
  })
  const { errors, isSubmitting } = form.formState

  // ---- D61: bản nháp ----
  const dKey = readOnly ? null : draftKey(currentUserId, projectKey)
  const [draft, setDraft] = useState<{
    restoredAt: number | null
    savedAt: number | null
  }>({ restoredAt: null, savedAt: null })
  /** Giá trị "trống" hiện tại của form (sau reset / "Lưu & tạo tiếp") — giống hệt thì không lưu nháp */
  const baseline = useRef(JSON.stringify(form.getValues()))
  const filesRef = useRef(files)
  const githubRef = useRef(createOnGithub)
  /** Đã lưu bug xong → không ghi nháp nữa (kể cả lần flush khi unmount) */
  const doneRef = useRef(false)
  /** Chưa đọc xong nháp cũ → chưa được ghi / xoá (tránh xoá nháp trước khi kịp khôi phục) */
  const loadedRef = useRef(false)
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const persistRef = useRef<() => void>(() => {})
  useEffect(() => {
    filesRef.current = files
    githubRef.current = createOnGithub
    persistRef.current = () => {
      timer.current = null
      if (!dKey || doneRef.current || !loadedRef.current) return
      const v = form.getValues()
      if (JSON.stringify(v) === baseline.current) {
        clearDraft(dKey)
        setDraft((d) => (d.savedAt ? { ...d, savedAt: null } : d))
        return
      }
      const savedAt = Date.now()
      writeDraft(dKey, {
        v: 1,
        savedAt,
        title: v.title,
        statusId: v.statusId,
        assigneeId: v.assigneeId,
        values: v.values,
        files: filesRef.current,
        createOnGithub: githubRef.current,
      })
      setDraft((d) => ({ ...d, savedAt }))
    }
  })
  const schedulePersist = useCallback(() => {
    if (timer.current) clearTimeout(timer.current)
    timer.current = setTimeout(() => persistRef.current(), 600)
  }, [])

  // Khôi phục nháp khi mở form (setTimeout: tránh setState đồng bộ trong effect)
  useEffect(() => {
    if (!dKey) return
    const id = setTimeout(() => {
      const empty = emptyValues()
      loadedRef.current = true
      const d = sanitizeDraft(readDraft(dKey), {
        fields,
        statuses,
        members,
        empty,
        defaultStatus,
      })
      if (!d) return clearDraft(dKey)
      form.reset({
        title: d.title,
        statusId: d.statusId,
        assigneeId: d.assigneeId,
        values: d.values,
      })
      setFiles(d.files)
      if (github?.connected && typeof d.createOnGithub === 'boolean') setCreateOnGithub(d.createOnGithub)
      setDraft({ restoredAt: d.savedAt, savedAt: d.savedAt })
    }, 0)
    return () => clearTimeout(id)
    // chỉ chạy lúc mở form
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dKey])

  // Mỗi lần sửa → lưu nháp sau 0,6s; đóng form / rời trang → ghi ngay phần còn chờ
  useEffect(() => {
    if (!dKey) return
    const unsubscribe = form.subscribe({ formState: { values: true }, callback: () => schedulePersist() })
    const flush = () => {
      if (timer.current) {
        clearTimeout(timer.current)
        persistRef.current()
      }
    }
    window.addEventListener('pagehide', flush)
    return () => {
      unsubscribe()
      window.removeEventListener('pagehide', flush)
      flush()
    }
  }, [dKey, form, schedulePersist])

  function discardDraft() {
    if (timer.current) clearTimeout(timer.current)
    timer.current = null
    if (dKey) clearDraft(dKey)
    const fresh = {
      title: '',
      statusId: defaultStatus,
      assigneeId: null,
      values: emptyValues(),
    }
    form.reset(fresh)
    baseline.current = JSON.stringify(form.getValues())
    setFiles({})
    setCreateOnGithub(!!github?.connected)
    setDraft({ restoredAt: null, savedAt: null })
    setTimeout(() => titleRef.current?.focus(), 0)
  }
  // hôm nay → chỉ giờ; ngày khác → ngày + giờ theo locale
  const draftTime = (ts: number) =>
    new Date(ts).toDateString() === new Date().toDateString()
      ? format.dateTime(new Date(ts), { timeStyle: 'short' })
      : format.dateTime(new Date(ts), { dateStyle: 'short', timeStyle: 'short' })
  const fieldErrors = (errors.values ?? {}) as Record<string, { message?: string } | undefined>

  const save = async (v: FormValues, mode: 'save' | 'new') => {
    // D66: trường ảnh bắt buộc mà ảnh duy nhất còn đang tải → chưa lưu được (server cũng sẽ báo thiếu)
    const stillUploading = getUploads().filter((u) => pendingUploads.current.includes(u.id) && !u.result && u.status !== 'error')
    for (const f of imageFields) {
      const has = Array.isArray(v.values[f.key]) && (v.values[f.key] as unknown[]).length > 0
      if (f.required && !has && stillUploading.some((u) => u.fieldKey === f.key)) {
        form.setError(`values.${f.key}` as 'title', { message: 'issues.waitRequiredUpload' })
        toast.warning(t('waitRequiredUpload'))
        return
      }
    }
    try {
      const r = await api<{ code: string; number: number }>(`/api/projects/${projectKey}/issues`, {
        body: {
          title: v.title,
          statusId: v.statusId,
          assigneeId: v.assigneeId,
          values: v.values,
        },
      })
      // D47: tạo issue GitHub SAU khi bug đã lưu — lỗi GitHub chỉ cảnh báo, bug vẫn còn (bấm tạo lại ở trang chi tiết)
      if (github?.connected && createOnGithub) {
        try {
          const gh = await api<{ number: number; imagesSkipped?: number }>(`/api/projects/${projectKey}/issues/${r.number}/github`, {
            method: 'POST',
          })
          toast.success(tAll('github.created', { number: gh.number }))
          if (gh.imagesSkipped) toast.warning(tAll('github.imagesSkipped', { count: gh.imagesSkipped }), { duration: 10_000 })
        } catch (ghErr) {
          toast.warning(tAll('github.createFailed', { reason: errorMessage(ghErr, tAll) }), { duration: 10_000 })
        }
      }
      // D66: file còn đang tải → tải tiếp nền rồi tự gắn vào bug vừa lưu
      const savedIds = new Set(imageFields.flatMap((f) => (Array.isArray(v.values[f.key]) ? (v.values[f.key] as string[]) : [])))
      const handed = handOffUploads(pendingUploads.current, { projectKey, number: r.number, code: r.code }, savedIds)
      pendingUploads.current = []
      if (handed) toast.info(t('uploadsContinue', { count: handed, code: r.code }), { duration: 8000 })
      // D61: bug đã lưu → bỏ nháp
      if (timer.current) clearTimeout(timer.current)
      timer.current = null
      if (dKey) clearDraft(dKey)
      setDraft({ restoredAt: null, savedAt: null })
      if (mode === 'new') {
        toast.success(t('created', { code: r.code }), {
          action: {
            label: t('createdOpen'),
            onClick: () => router.push(`/p/${projectKey}/${r.number}`),
          },
        })
        // giữ trường rememberValue, reset phần còn lại, focus lại tiêu đề
        form.reset({
          title: '',
          statusId: v.statusId,
          assigneeId: v.assigneeId,
          values: emptyValues(v.values),
        })
        baseline.current = JSON.stringify(form.getValues())
        setFiles({})
        setTimeout(() => titleRef.current?.focus(), 0)
        router.refresh()
      } else if (onCreated) {
        doneRef.current = true
        onCreated(r.code, r.number)
      } else {
        doneRef.current = true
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
      await form.handleSubmit(
        (v) => save(v, mode),
        (errs) => {
          const valueErrs = (errs.values ?? {}) as Record<string, unknown>
          // D66: zod báo "Bắt buộc nhập" cho trường ảnh mà file còn đang tải → đổi thành "đợi tải xong" cho dễ hiểu
          const uploading = getUploads().filter((u) => pendingUploads.current.includes(u.id) && !u.result && u.status !== 'error')
          let waiting = false
          for (const f of imageFields) {
            if (!f.required || !valueErrs[f.key] || !uploading.some((u) => u.fieldKey === f.key)) continue
            form.setError(`values.${f.key}` as 'title', { message: 'issues.waitRequiredUpload' })
            waiting = true
          }
          if (waiting) toast.warning(t('waitRequiredUpload'))
        },
      )(e)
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
            onUploadsStarted={(ids) => {
              pendingUploads.current = [...pendingUploads.current, ...ids]
            }}
            onFilesAdded={(added) => {
              const at = Date.now()
              setFiles((prev) => ({
                ...prev,
                ...Object.fromEntries(added.map((a) => [a.id, { ...a, at }])),
              }))
            }}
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
        onCheckedChange={(c) => {
          setCreateOnGithub(c)
          schedulePersist()
        }}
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

  const discardButton = (
    <Confirm
      trigger={
        <Button type="button" variant="link" size="sm" className="h-auto p-0 text-xs">
          {t('draftDiscard')}
        </Button>
      }
      title={t('draftDiscardTitle')}
      description={t('draftDiscardDesc')}
      confirmLabel={t('draftDiscard')}
      onConfirm={discardDraft}
    />
  )
  const restoredBanner = draft.restoredAt && (
    <div
      role="status"
      data-testid="draft-restored"
      className="flex items-start gap-2 rounded-lg border border-primary/30 bg-primary/5 px-3 py-2 text-sm"
    >
      <HistoryIcon className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden />
      <span className="min-w-0 flex-1">{t('draftRestored', { time: draftTime(draft.restoredAt) })}</span>
      {discardButton}
    </div>
  )

  // Toast góc dưới không được che thanh Lưu bug: đo chiều cao thanh, đẩy toast lên (globals.css)
  const saveBarRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const el = saveBarRef.current
    if (!el) return
    const root = document.documentElement
    const sync = () => {
      const r = el.getBoundingClientRect()
      root.style.setProperty('--save-bar-h', `${Math.max(0, Math.round(window.innerHeight - r.top))}px`)
    }
    sync()
    const ro = new ResizeObserver(sync)
    ro.observe(el)
    window.addEventListener('resize', sync)
    return () => {
      ro.disconnect()
      window.removeEventListener('resize', sync)
      root.style.removeProperty('--save-bar-h')
    }
  }, [])

  const footer = (
    <div
      ref={saveBarRef}
      data-sticky-save
      className={cn(
        'flex items-center gap-2 border-t py-3 backdrop-blur',
        // Modal: DialogContent có p-4 → kéo footer ra đúng 1rem mỗi bên, nếu lố sẽ sinh thanh cuộn ngang.
        modal
          ? 'sticky -bottom-4 -mx-4 mt-2 bg-popover/95 px-4 pb-[calc(0.75rem+env(safe-area-inset-bottom))]'
          : 'sticky bottom-0 z-20 -mx-4 bg-background/95 px-4 pb-[calc(0.75rem+env(safe-area-inset-bottom))] sm:-mx-6 sm:px-6',
      )}
    >
      <span className="mr-auto min-w-0 text-xs text-muted-foreground" aria-live="polite">
        {errorCount > 0 ? (
          <span className="font-medium text-destructive">{t('fixErrors', { count: errorCount })}</span>
        ) : draft.savedAt ? (
          <span className="inline-flex flex-wrap items-center gap-x-2" data-testid="draft-status">
            <span>{t('draftSaved', { time: draftTime(draft.savedAt) })}</span>
            {discardButton}
          </span>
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
      {restoredBanner}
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

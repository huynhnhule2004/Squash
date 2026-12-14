'use client'

// Chi tiết bug (SPEC §4.4, §5): trái = các trường + ảnh (sửa tại chỗ); phải = trạng thái, người giao, ngày;
// dưới = comment + lịch sử. Dùng cho trang /p/[key]/[number] và panel bên phải của danh sách.
import { useFormatter, useTranslations } from 'next-intl'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useEffect, useRef, useState } from 'react'
import { toast } from 'sonner'
import {
  AtSignIcon,
  CalendarIcon,
  CheckIcon,
  ChevronRightIcon,
  CircleCheckIcon,
  CircleDotIcon,
  CircleXIcon,
  ClockIcon,
  ExternalLinkIcon,
  LinkIcon,
  PencilIcon,
  Trash2Icon,
  UserIcon,
  XIcon,
} from 'lucide-react'
import { Confirm } from '@/components/common/confirm'
import { useErrorText } from '@/components/common/use-error-text'
import { FieldDisplay } from '@/components/fields/field-display'
import { FieldInput, MemberSelect } from '@/components/fields/field-input'
import type { UploadedFile } from '@/components/fields/images-input'
import { StatusSelect } from '@/components/fields/status-select'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { MemberAvatar } from '@/components/common/member-avatar'
import { fieldDef } from '@/lib/fields/registry'
import { cn } from '@/lib/utils'
import { ApiError, api, errorMessage } from '@/lib/client/api'
import { UPLOAD_ATTACHED_EVENT } from '@/lib/client/upload-queue'
import { buildValuesSchema } from '@/lib/fields/build-schema'
import type { FieldLike, MemberLike, StatusLike } from '@/lib/fields/types'
import { ActivityItem, type ActivityRow } from './activity-item'
import { MentionMembersProvider, MentionTextarea, useMentionMembers, withMentions } from '@/components/knowledge/mention-textarea'
import { useCommentHash } from '@/components/knowledge/use-comment-hash'

export type IssueDetailData = {
  project: { key: string; name: string; archived: boolean }
  role: 'OWNER' | 'MEMBER'
  canDelete: boolean
  currentUserId: string
  issue: {
    id: string
    number: number
    code: string
    title: string
    statusId: string
    assigneeId: string | null
    reporterId: string
    values: Record<string, unknown>
    githubIssueNumber: number | null
    githubIssueUrl: string | null
    createdAt: string
    updatedAt: string
  }
  github: { connected: boolean; repo: string | null }
  reporter: { id: string; name: string } | null
  fields: (FieldLike & { id: string })[]
  statuses: StatusLike[]
  members: MemberLike[]
  attachments: (UploadedFile & { fieldKey: string | null })[]
  comments: {
    id: string
    body: string
    createdAt: string
    updatedAt: string
    author: { id: string; name: string } | null
    /** D59: bình luận đồng bộ từ GitHub */
    github?: { login: string; url: string | null } | null
  }[]
  activities: ActivityRow[]
}

export function IssueDetail({
  data,
  onChanged,
  onDeleted,
  inPanel,
}: {
  data: IssueDetailData
  /** gọi sau mỗi lần sửa thành công (panel: tải lại dữ liệu + bảng) */
  onChanged?: () => void
  onDeleted?: () => void
  inPanel?: boolean
}) {
  const t = useTranslations('issues')
  const tAll = useTranslations()
  const format = useFormatter()
  const router = useRouter()
  const { project, issue } = data
  const readOnly = project.archived
  const base = `/api/projects/${project.key}/issues/${issue.number}`
  const [files, setFiles] = useState<Record<string, UploadedFile>>(() =>
    Object.fromEntries(data.attachments.map((a) => [a.id, a])),
  )
  // Dữ liệu tải lại (vd file tải nền vừa gắn — D66) → gộp file mới, nếu không ô ảnh / video chỉ là khung trống.
  const [syncedAttachments, setSyncedAttachments] = useState(data.attachments)
  if (syncedAttachments !== data.attachments) {
    setSyncedAttachments(data.attachments)
    setFiles((p) => ({ ...p, ...Object.fromEntries(data.attachments.map((a) => [a.id, a])) }))
  }

  const refresh = () => {
    if (onChanged) onChanged()
    else router.refresh()
  }
  // D66: file tải nền vừa gắn vào đúng bug đang mở → tải lại để hiện ảnh / video mới
  const refreshRef = useRef(refresh)
  useEffect(() => {
    refreshRef.current = refresh
  })
  useEffect(() => {
    const on = (e: Event) => {
      const d = (e as CustomEvent<{ projectKey: string; number: number }>).detail
      if (d?.projectKey === project.key && d.number === issue.number) refreshRef.current()
    }
    window.addEventListener(UPLOAD_ATTACHED_EVENT, on)
    return () => window.removeEventListener(UPLOAD_ATTACHED_EVENT, on)
  }, [project.key, issue.number])

  async function patch(body: Record<string, unknown>) {
    try {
      await api(base, { method: 'PATCH', body })
      refresh()
      return true
    } catch (e) {
      if (e instanceof ApiError && e.fields) {
        const first = Object.values(e.fields)[0]
        toast.error(first ?? e.message)
      } else toast.error(errorMessage(e, tAll))
      return false
    }
  }

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(`${window.location.origin}/p/${project.key}/${issue.number}`)
      toast.success(t('linkCopied'))
    } catch {
      toast.error(tAll('errors.internal'))
    }
  }

  const activeFields = data.fields.filter((f) => !f.archivedAt)
  const archivedWithData = data.fields.filter((f) => f.archivedAt && issue.values[f.key] !== undefined)

  // D56: trường SELECT đầu tiên tên Severity/Priority lên thanh thuộc tính; còn lại: ngắn → lưới 2 cột, dài (wide) → cả hàng
  const barField = activeFields.find((f) => f.type === 'SELECT' && /severity|priority|mức độ|ưu tiên/i.test(f.label))
  const bodyFields = activeFields.filter((f) => f !== barField)
  const expected = bodyFields.find((f) => f.type === 'TEXTAREA' && /expect|mong đợi|kỳ vọng/i.test(f.label))
  const actual = bodyFields.find((f) => f.type === 'TEXTAREA' && /actual|thực tế/i.test(f.label))
  const pair = expected && actual ? [expected, actual] : []
  const renderField = (f: (typeof activeFields)[number], tone?: 'ok' | 'bad') => (
    <EditableField
      key={f.id}
      field={f}
      value={issue.values[f.key]}
      members={data.members}
      files={files}
      projectKey={project.key}
      readOnly={readOnly}
      tone={tone}
      onFilesAdded={(added) => setFiles((p) => ({ ...p, ...Object.fromEntries(added.map((a) => [a.id, a])) }))}
      onSave={(v) => patch({ values: { [f.key]: v } })}
    />
  )
  // Gom liên tiếp các trường ngắn thành lưới 2 cột; Expected + Actual đặt cạnh nhau ở vị trí của trường đứng trước
  const blocks: React.ReactNode[] = []
  let shortRun: typeof activeFields = []
  const flush = () => {
    if (shortRun.length)
      blocks.push(
        <div key={`g-${shortRun[0].id}`} className="grid gap-x-6 gap-y-4 sm:grid-cols-2">
          {shortRun.map((f) => renderField(f))}
        </div>,
      )
    shortRun = []
  }
  for (const f of bodyFields) {
    if (pair.includes(f)) {
      if (f === pair[0] || (pair[1] === f && !bodyFields.includes(pair[0]))) {
        flush()
        blocks.push(
          <div key="pair" className="grid gap-3 md:grid-cols-2">
            {renderField(pair[0], 'ok')}
            {renderField(pair[1], 'bad')}
          </div>,
        )
      }
      continue
    }
    if (fieldDef(f.type).wide) {
      flush()
      blocks.push(renderField(f))
    } else shortRun.push(f)
  }
  flush()

  const canAssignMe =
    !readOnly && issue.assigneeId !== data.currentUserId && data.members.some((m) => m.id === data.currentUserId)

  return (
    <div className="grid gap-5">
      <div className="grid gap-3">
        <div className="flex flex-wrap items-center gap-x-1.5 gap-y-1 text-[13px] text-muted-foreground">
          {!inPanel && (
            <nav aria-label="breadcrumb" className="flex min-w-0 items-center gap-1.5">
              <Link href={`/p/${project.key}`} className="truncate hover:text-foreground">
                {project.name}
              </Link>
              <ChevronRightIcon className="size-3.5 shrink-0" aria-hidden />
              <Link href={`/p/${project.key}`} className="shrink-0 hover:text-foreground">
                {t('backToList')}
              </Link>
              <ChevronRightIcon className="size-3.5 shrink-0" aria-hidden />
            </nav>
          )}
          <span className="font-mono text-xs font-medium text-foreground">{issue.code}</span>
          <div className="ml-auto flex gap-1">
            {inPanel && (
              <Button variant="ghost" size="sm" asChild>
                <Link href={`/p/${project.key}/${issue.number}`}>
                  <ExternalLinkIcon /> {t('openFull')}
                </Link>
              </Button>
            )}
            <Button variant="ghost" size="sm" onClick={copyLink}>
              <LinkIcon /> <span className={cn(inPanel && 'sr-only sm:not-sr-only')}>{t('copyLink')}</span>
            </Button>
            {data.canDelete && !readOnly && (
              <Confirm
                title={t('delete')}
                description={t('deleteConfirm', { code: issue.code })}
                confirmLabel={tAll('common.delete')}
                onConfirm={async () => {
                  try {
                    await api(base, { method: 'DELETE' })
                    toast.success(t('deleted', { code: issue.code }))
                    if (onDeleted) onDeleted()
                    else {
                      router.push(`/p/${project.key}`)
                      router.refresh()
                    }
                  } catch (e) {
                    toast.error(errorMessage(e, tAll))
                  }
                }}
                trigger={
                  <Button
                    variant="ghost"
                    size="sm"
                    aria-label={t('delete')}
                    className="text-destructive hover:bg-destructive/10 hover:text-destructive"
                  >
                    <Trash2Icon /> <span className="sr-only sm:not-sr-only">{tAll('common.delete')}</span>
                  </Button>
                }
              />
            )}
          </div>
        </div>
        <EditableTitle value={issue.title} readOnly={readOnly} small={inPanel} onSave={(title) => patch({ title })} />

        {/* Thanh thuộc tính */}
        <div role="group" aria-label={t('properties')} className="flex flex-wrap items-center gap-x-5 gap-y-2 border-b pb-4">
          <label className="flex items-center gap-2 text-[13px] whitespace-nowrap text-muted-foreground">
            {t('status')}
            <StatusSelect
              statuses={data.statuses}
              value={issue.statusId}
              onChange={(statusId) => patch({ statusId })}
              disabled={readOnly}
              ariaLabel={t('status')}
              className="w-auto min-w-32"
            />
          </label>
          <div className="flex items-center gap-2 text-[13px] text-muted-foreground">
            <span className="whitespace-nowrap">{t('assignee')}</span>
            <MemberSelect
              value={issue.assigneeId}
              onChange={(v) => patch({ assigneeId: v ?? null })}
              members={data.members}
              disabled={readOnly}
              placeholder={t('unassigned')}
              ariaLabel={t('assignee')}
              avatars
              className="w-auto min-w-40 text-foreground sm:w-auto"
            />
            {canAssignMe && (
              <Button
                variant="link"
                size="sm"
                className="h-auto p-0 text-[13px]"
                onClick={() => patch({ assigneeId: data.currentUserId })}
              >
                {t('assignToMe')}
              </Button>
            )}
          </div>
          {barField && (
            <div className="flex items-center gap-2 text-[13px] text-muted-foreground">
              <span>{barField.label}</span>
              <BarSelect
                field={barField}
                value={issue.values[barField.key]}
                readOnly={readOnly}
                members={data.members}
                onSave={(v) => patch({ values: { [barField.key]: v ?? null } })}
              />
            </div>
          )}
        </div>
      </div>

      <div className={inPanel ? 'grid gap-6' : 'grid gap-6 lg:grid-cols-[minmax(0,1fr)_272px]'}>
        <div className="grid min-w-0 content-start gap-5">
          {blocks}
          {archivedWithData.map((f) => (
            <div key={f.id} className="grid gap-1 opacity-70">
              <div className="text-xs text-muted-foreground">
                {f.label} <Badge variant="secondary">{t('archivedField')}</Badge>
              </div>
              <FieldDisplay field={f} value={issue.values[f.key]} members={data.members} files={files} />
            </div>
          ))}
        </div>

        <aside className={cn('grid content-start gap-3', !inPanel && 'lg:sticky lg:top-16 lg:self-start')}>
          <dl className="grid rounded-lg border bg-card text-[13px]">
            <MetaRow icon={<UserIcon />} label={t('reporter')}>
              {data.reporter && (
                <span className="flex min-w-0 items-center gap-1.5">
                  <MemberAvatar id={data.reporter.id} name={data.reporter.name} />
                  <span className="truncate">{data.reporter.name}</span>
                </span>
              )}
            </MetaRow>
            <MetaRow icon={<CalendarIcon />} label={t('createdAt')}>
              <span className="tabular-nums">{format.dateTime(new Date(issue.createdAt), 'dateTime')}</span>
            </MetaRow>
            <MetaRow icon={<ClockIcon />} label={t('updatedAt')}>
              <span title={format.dateTime(new Date(issue.updatedAt), 'dateTime')}>
                {format.relativeTime(new Date(issue.updatedAt))}
              </span>
            </MetaRow>
          </dl>
          {(issue.githubIssueUrl || data.github.connected) && (
            <div className="grid gap-2 rounded-lg border bg-card p-3 text-[13px]">
              <div className="text-xs text-muted-foreground">{t('githubCard')}</div>
              <GithubLink data={data} readOnly={readOnly} onChanged={refresh} />
            </div>
          )}
        </aside>
      </div>

      <MentionMembersProvider projectKey={data.project.key}>
        <Tabs defaultValue="comments" className="gap-3">
          <TabsList variant="line" className="w-full justify-start border-b">
            <TabsTrigger value="comments" className="flex-none">
              {t('comments')} <span className="text-xs text-muted-foreground tabular-nums">{data.comments.length}</span>
            </TabsTrigger>
            <TabsTrigger value="history" className="flex-none">
              {t('history')} <span className="text-xs text-muted-foreground tabular-nums">{data.activities.length}</span>
            </TabsTrigger>
          </TabsList>
          <TabsContent value="comments">
            <Comments data={data} readOnly={readOnly} onChanged={refresh} />
          </TabsContent>
          <TabsContent value="history">
            <ul className="relative grid gap-3 pl-4 before:absolute before:top-1 before:bottom-1 before:left-[3px] before:w-px before:bg-border">
              {data.activities
                .slice()
                .reverse()
                .map((a) => (
                  <ActivityItem key={a.id} a={a} />
                ))}
            </ul>
          </TabsContent>
        </Tabs>
      </MentionMembersProvider>
    </div>
  )
}

function MetaRow({ icon, label, children }: { icon: React.ReactNode; label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-center gap-3 border-b px-3 py-2.5 last:border-b-0">
      <dt className="flex w-24 shrink-0 items-center gap-2 text-muted-foreground [&_svg]:size-3.5">
        {icon}
        {label}
      </dt>
      <dd className="min-w-0">{children}</dd>
    </div>
  )
}

/** SELECT trên thanh thuộc tính (Severity / Priority) — lưu ngay khi đổi. */
function BarSelect({
  field,
  value,
  readOnly,
  members,
  onSave,
}: {
  field: FieldLike
  value: unknown
  readOnly: boolean
  members: MemberLike[]
  onSave: (v: unknown) => Promise<boolean>
}) {
  const [local, setLocal] = useState(value)
  const [synced, setSynced] = useState(value)
  if (synced !== value) {
    setSynced(value)
    setLocal(value)
  }
  if (readOnly) return <FieldDisplay field={field} value={value} members={members} />
  return (
    <div className="min-w-32 [&_button]:w-auto [&_button]:min-w-32">
      <FieldInput
        field={field}
        id={`e-${field.key}`}
        value={local}
        members={members}
        onChange={(v) => {
          setLocal(v)
          void onSave(v)
        }}
      />
    </div>
  )
}

/** D47: link issue GitHub, hoặc nút tạo khi bug chưa có (bug cũ / import / lần tạo trước lỗi). */
function GithubLink({ data, readOnly, onChanged }: { data: IssueDetailData; readOnly: boolean; onChanged: () => void }) {
  const tAll = useTranslations()
  const [busy, setBusy] = useState(false)
  const { issue, project } = data
  // chỉ nhận link https://github.com/... để không render URL lạ
  if (issue.githubIssueUrl && issue.githubIssueNumber && /^https:\/\/github\.com\//.test(issue.githubIssueUrl)) {
    return (
      <a
        href={issue.githubIssueUrl}
        target="_blank"
        rel="noopener noreferrer"
        className="group flex items-start gap-2 rounded-md outline-none focus-visible:ring-2 focus-visible:ring-ring/50"
      >
        <CircleDotIcon className="mt-0.5 size-4 shrink-0 text-success" aria-hidden />
        <span className="grid min-w-0">
          <span className="truncate font-medium group-hover:underline">{issue.title}</span>
          <span className="flex items-center gap-1 font-mono text-xs text-muted-foreground">
            {data.github.repo
              ? `${data.github.repo}#${issue.githubIssueNumber}`
              : tAll('github.issueLink', { number: issue.githubIssueNumber })}
            <ExternalLinkIcon className="size-3" aria-hidden />
          </span>
        </span>
      </a>
    )
  }
  if (!data.github.connected) return null
  async function create() {
    setBusy(true)
    try {
      const r = await api<{ number: number; imagesSkipped?: number }>(`/api/projects/${project.key}/issues/${issue.number}/github`, {
        method: 'POST',
      })
      toast.success(tAll('github.created', { number: r.number }))
      if (r.imagesSkipped) toast.warning(tAll('github.imagesSkipped', { count: r.imagesSkipped }), { duration: 10_000 })
      onChanged()
    } catch (e) {
      toast.error(errorMessage(e, tAll))
    } finally {
      setBusy(false)
    }
  }
  return (
    <Button variant="outline" size="sm" className="justify-self-start" onClick={create} disabled={readOnly || busy}>
      <CircleDotIcon /> {busy ? tAll('github.creating') : tAll('github.createButton')}
    </Button>
  )
}

function EditableTitle({
  value,
  readOnly,
  small,
  onSave,
}: {
  value: string
  readOnly: boolean
  small?: boolean
  onSave: (v: string) => Promise<boolean>
}) {
  const t = useTranslations('issues')
  const tAll = useTranslations()
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState(value)
  const [error, setError] = useState<string>()
  if (!editing) {
    return (
      <h1
        className={cn('group leading-tight font-semibold tracking-tight text-pretty break-words', small ? 'text-xl' : 'text-2xl')}
        title={readOnly ? undefined : t('clickToEdit')}
        onClick={() => {
          if (readOnly) return
          setDraft(value)
          setEditing(true)
        }}
      >
        {value}
        {!readOnly && <PencilIcon className="ml-2 inline size-4 opacity-0 group-hover:opacity-50" aria-hidden />}
      </h1>
    )
  }
  const save = async () => {
    if (!draft.trim()) {
      setError(tAll('errors.required'))
      return
    }
    if (draft.trim() === value) return setEditing(false)
    if (await onSave(draft.trim())) setEditing(false)
  }
  return (
    <div className="grid gap-1">
      <div className="flex gap-2">
        <Input
          autoFocus
          value={draft}
          aria-label={t('title')}
          aria-invalid={!!error}
          className="text-lg font-semibold"
          onChange={(e) => {
            setDraft(e.target.value)
            setError(undefined)
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter') void save()
            if (e.key === 'Escape') setEditing(false)
          }}
        />
        <Button size="icon" onClick={save} aria-label={tAll('common.save')}>
          <CheckIcon />
        </Button>
        <Button size="icon" variant="ghost" onClick={() => setEditing(false)} aria-label={tAll('common.cancel')}>
          <XIcon />
        </Button>
      </div>
      {error && <p className="text-sm text-destructive">{error}</p>}
    </div>
  )
}

/** Sửa tại chỗ một trường: bấm vào giá trị → ô nhập; validate bằng cùng zod với server. */
function EditableField({
  field,
  value,
  members,
  files,
  projectKey,
  readOnly,
  onSave,
  onFilesAdded,
  tone,
}: {
  /** D56: Expected (ok, ✓ xanh) / Actual (bad, ✕ đỏ) hiện thành thẻ */
  tone?: 'ok' | 'bad'
  field: FieldLike
  value: unknown
  members: MemberLike[]
  files: Record<string, UploadedFile>
  projectKey: string
  readOnly: boolean
  onSave: (v: unknown) => Promise<boolean>
  onFilesAdded: (f: UploadedFile[]) => void
}) {
  const t = useTranslations('issues')
  const tAll = useTranslations()
  const errText = useErrorText()
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState<unknown>(value)
  const [error, setError] = useState<string>()
  const [busy, setBusy] = useState(false)
  const [local, setLocal] = useState<unknown>(value)
  const [syncedValue, setSyncedValue] = useState<unknown>(value)
  if (syncedValue !== value) {
    setSyncedValue(value)
    setLocal(value)
  }
  // Trường "chọn" lưu ngay khi đổi; text cần bấm Lưu.
  const instant = ['SELECT', 'MULTISELECT', 'USER', 'CHECKBOX', 'DATE', 'IMAGES'].includes(field.type)

  async function commit(v: unknown) {
    const r = buildValuesSchema([field], {
      mode: 'patch',
      memberIds: new Set(members.filter((m) => !m.former).map((m) => m.id)),
    }).safeParse({ [field.key]: v })
    if (!r.success) {
      setError(errText(r.error.issues[0]?.message))
      return
    }
    setBusy(true)
    // JSON bỏ key có giá trị undefined → "xoá" phải gửi null/"" thì server mới nhận là xoá (QA #1)
    const ok = await onSave(v === undefined ? null : v)
    setBusy(false)
    if (ok) {
      setError(undefined)
      if (!instant) setEditing(false)
    }
  }

  const label = (
    <div
      className={cn(
        'flex items-center gap-1.5 text-xs text-muted-foreground',
        tone === 'ok' && 'font-medium text-success',
        tone === 'bad' && 'font-medium text-destructive',
      )}
    >
      {tone === 'ok' && <CircleCheckIcon className="size-3.5" aria-hidden />}
      {tone === 'bad' && <CircleXIcon className="size-3.5" aria-hidden />}
      {field.label}
      {field.required && <span className="text-destructive">*</span>}
    </div>
  )
  const wrap = (node: React.ReactNode) =>
    tone ? <div className="grid content-start rounded-lg border bg-card p-3">{node}</div> : node

  if (instant && !readOnly) {
    return wrap(
      <div className="grid min-w-0 gap-1.5 [&_[data-slot=select-trigger]]:max-w-full">
        {label}
        <FieldInput
          field={field}
          id={`e-${field.key}`}
          value={local}
          onChange={(v) => {
            // Lạc quan: cập nhật ngay để lần bấm kế tiếp (chọn nhiều) dựa trên giá trị mới, không phải giá trị server cũ (QA #3)
            setLocal(v)
            void commit(v)
          }}
          members={members}
          projectKey={projectKey}
          files={files}
          onFilesAdded={onFilesAdded}
          disabled={busy}
          invalid={!!error}
        />
        {error && <p className="text-sm text-destructive">{error}</p>}
      </div>,
    )
  }

  if (!editing) {
    return wrap(
      <div className="grid gap-1">
        {label}
        <div
          role={readOnly ? undefined : 'button'}
          tabIndex={readOnly ? undefined : 0}
          title={readOnly ? undefined : t('clickToEdit')}
          onClick={() => {
            if (readOnly) return
            setDraft(value)
            setEditing(true)
          }}
          onKeyDown={(e) => {
            if (!readOnly && (e.key === 'Enter' || e.key === ' ')) {
              e.preventDefault()
              setDraft(value)
              setEditing(true)
            }
          }}
          className={
            readOnly
              ? 'text-sm'
              : '-mx-2 cursor-text rounded-md px-2 py-1 text-sm hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none'
          }
        >
          {field.type === 'TEXTAREA' && isSteps(field) && typeof value === 'string' && value.includes('\n') ? (
            <Steps text={value} />
          ) : (
            <FieldDisplay field={field} value={value} members={members} files={files} />
          )}
        </div>
      </div>,
    )
  }

  return wrap(
    <div
      className="grid gap-1.5"
      onKeyDown={(e) => {
        if (e.key === 'Escape') setEditing(false)
        if (e.key === 'Enter' && (e.ctrlKey || e.metaKey || field.type !== 'TEXTAREA')) {
          e.preventDefault()
          void commit(draft)
        }
      }}
    >
      {label}
      <FieldInput
        field={field}
        id={`e-${field.key}`}
        value={draft}
        onChange={setDraft}
        members={members}
        invalid={!!error}
        autoFocus
      />
      {error && <p className="text-sm text-destructive">{error}</p>}
      <div className="flex gap-2">
        <Button size="sm" onClick={() => void commit(draft)} disabled={busy}>
          {tAll('common.save')}
        </Button>
        <Button size="sm" variant="ghost" onClick={() => setEditing(false)}>
          {tAll('common.cancel')}
        </Button>
      </div>
    </div>,
  )
}

const isSteps = (f: FieldLike) => /step|bước|tái hiện|reproduce/i.test(f.label)

/** Steps nhiều dòng → danh sách có số tròn (bỏ "1." / "-" / "Bước 1:" ở đầu dòng). */
function Steps({ text }: { text: string }) {
  const lines = text
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean)
    .map((l) => l.replace(/^(?:(?:bước|step)\s*\d+\s*[:.)-]?|\d+\s*[.):-]|[-•*])\s*/i, ''))
  return (
    <ol className="grid gap-1.5">
      {lines.map((l, i) => (
        <li key={i} className="flex gap-2.5">
          <span className="mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-full bg-muted text-[11px] font-medium text-muted-foreground tabular-nums">
            {i + 1}
          </span>
          <span className="min-w-0 break-words">{l}</span>
        </li>
      ))}
    </ol>
  )
}

function Comments({ data, readOnly, onChanged }: { data: IssueDetailData; readOnly: boolean; onChanged: () => void }) {
  const t = useTranslations('issues')
  const tAll = useTranslations()
  const format = useFormatter()
  const [body, setBody] = useState('')
  const [busy, setBusy] = useState(false)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [editBody, setEditBody] = useState('')
  // chặn gửi 2 lần (Ctrl+Enter nhấn nhanh) — state `busy` chưa kịp cập nhật giữa 2 lần nhấn
  const sending = useRef(false)
  const base = `/api/projects/${data.project.key}/issues/${data.issue.number}/comments`
  const members = useMentionMembers()
  // D53: mở từ thông báo (#c-<id>) → cuộn tới bình luận + tô sáng
  const focused = useCommentHash(data.comments.length)

  async function saveEdit(id: string) {
    if (!editBody.trim() || sending.current) return
    sending.current = true
    try {
      await api(`${base}/${id}`, { method: 'PATCH', body: { body: editBody } })
      setEditingId(null)
      onChanged()
    } catch (e) {
      toast.error(errorMessage(e, tAll))
    } finally {
      sending.current = false
    }
  }

  async function send() {
    if (!body.trim() || sending.current) return
    sending.current = true
    setBusy(true)
    try {
      await api(base, { body: { body } })
      setBody('')
      toast.success(t('commentAdded'))
      onChanged()
    } catch (e) {
      toast.error(errorMessage(e, tAll))
    } finally {
      sending.current = false
      setBusy(false)
    }
  }

  return (
    <section className="grid gap-3" aria-label={t('comments')}>
      {data.comments.length === 0 ? (
        <p className="text-sm text-muted-foreground">{t('noComments')}</p>
      ) : (
        <ul className="grid gap-3">
          {data.comments.map((c) => {
            const mine = !!c.author && c.author.id === data.currentUserId
            const canDelete = mine || data.role === 'OWNER'
            // D59: bình luận từ GitHub — tên GitHub, link về comment gốc; không sửa được ở Squash
            const ghLogin = c.github?.login
            const name = c.author?.name ?? ghLogin ?? '?'
            const edited = new Date(c.updatedAt).getTime() - new Date(c.createdAt).getTime() > 1000
            return (
              <li
                key={c.id}
                id={`c-${c.id}`}
                data-focused={focused === c.id || undefined}
                className="flex scroll-mt-20 gap-3 rounded-lg p-2 data-[focused]:bg-accent data-[focused]:ring-2 data-[focused]:ring-primary"
              >
                <MemberAvatar id={c.author?.id ?? `github:${ghLogin}`} name={name} className="mt-0.5 size-7 text-[11px]" />
                <div className="grid min-w-0 flex-1 gap-1">
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-sm">
                    <span className="font-medium">{name}</span>
                    {ghLogin && (
                      <span className="inline-flex items-center gap-1 rounded border px-1.5 py-px text-[11px] text-muted-foreground">
                        {c.github?.url && /^https:\/\/github\.com\//.test(c.github.url) ? (
                          <a href={c.github.url} target="_blank" rel="noopener noreferrer" className="hover:underline">
                            {tAll('github.fromGithub')}
                          </a>
                        ) : (
                          tAll('github.fromGithub')
                        )}
                      </span>
                    )}
                    <span className="text-xs text-muted-foreground">
                      {format.relativeTime(new Date(c.createdAt))}
                      {edited && ` · ${t('edited')}`}
                    </span>
                    {!readOnly && (
                      <span className="ml-auto flex gap-1">
                        {mine && (
                          <Button
                            size="icon-sm"
                            variant="ghost"
                            aria-label={t('editComment')}
                            onClick={() => {
                              setEditingId(c.id)
                              setEditBody(c.body)
                            }}
                          >
                            <PencilIcon />
                          </Button>
                        )}
                        {canDelete && (
                          <Confirm
                            title={t('deleteComment')}
                            description={t('deleteCommentConfirm')}
                            confirmLabel={tAll('common.delete')}
                            onConfirm={async () => {
                              try {
                                await api(`${base}/${c.id}`, { method: 'DELETE' })
                                toast.success(t('commentDeleted'))
                                onChanged()
                              } catch (e) {
                                toast.error(errorMessage(e, tAll))
                              }
                            }}
                            trigger={
                              <Button size="icon-sm" variant="ghost" aria-label={t('deleteComment')}>
                                <Trash2Icon />
                              </Button>
                            }
                          />
                        )}
                      </span>
                    )}
                  </div>
                  {editingId === c.id ? (
                    <div className="grid gap-2">
                      <MentionTextarea
                        value={editBody}
                        onChange={setEditBody}
                        rows={3}
                        aria-label={t('editComment')}
                        autoFocus
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
                            e.preventDefault()
                            void saveEdit(c.id)
                          }
                          if (e.key === 'Escape') setEditingId(null)
                        }}
                      />
                      <div className="flex gap-2">
                        <Button size="sm" onClick={() => void saveEdit(c.id)}>
                          {tAll('common.save')}
                        </Button>
                        <Button size="sm" variant="ghost" onClick={() => setEditingId(null)}>
                          {tAll('common.cancel')}
                        </Button>
                      </div>
                    </div>
                  ) : (
                    <p className="text-sm whitespace-pre-wrap break-words">{withMentions(c.body, members)}</p>
                  )}
                </div>
              </li>
            )
          })}
        </ul>
      )}
      {!readOnly && (
        <div className="grid rounded-lg border bg-card transition-shadow focus-within:border-ring focus-within:ring-3 focus-within:ring-ring/30">
          <MentionTextarea
            value={body}
            rows={3}
            placeholder={t('commentPlaceholder')}
            aria-label={t('comments')}
            className="resize-none border-0 bg-transparent shadow-none focus-visible:ring-0 dark:bg-transparent"
            onChange={setBody}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
                e.preventDefault()
                void send()
              }
            }}
          />
          <div className="flex items-center gap-2 border-t px-2 py-1.5">
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              aria-label="@"
              onClick={() => setBody((b) => (b && !/\s$/.test(b) ? `${b} @` : `${b}@`))}
            >
              <AtSignIcon />
            </Button>
            <span className="text-xs text-muted-foreground coarse:hidden">{t('sendHint')}</span>
            <Button className="ml-auto" size="sm" onClick={send} disabled={busy || !body.trim()}>
              {t('send')}
            </Button>
          </div>
        </div>
      )}
    </section>
  )
}

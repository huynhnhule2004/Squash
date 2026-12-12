'use client'

// Chi tiết bug (SPEC §4.4, §5): trái = các trường + ảnh (sửa tại chỗ); phải = trạng thái, người giao, ngày;
// dưới = comment + lịch sử. Dùng cho trang /p/[key]/[number] và panel bên phải của danh sách.
import { useFormatter, useTranslations } from 'next-intl'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useEffect, useRef, useState } from 'react'
import { toast } from 'sonner'
import { CheckIcon, ExternalLinkIcon, CircleDotIcon, LinkIcon, PencilIcon, Trash2Icon, XIcon } from 'lucide-react'
import { Confirm } from '@/components/common/confirm'
import { useErrorText } from '@/components/common/use-error-text'
import { FieldDisplay } from '@/components/fields/field-display'
import { FieldInput, MemberSelect } from '@/components/fields/field-input'
import type { UploadedFile } from '@/components/fields/images-input'
import { StatusSelect } from '@/components/fields/status-select'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { ApiError, api, errorMessage } from '@/lib/client/api'
import { buildValuesSchema } from '@/lib/fields/build-schema'
import type { FieldLike, MemberLike, StatusLike } from '@/lib/fields/types'
import { ActivityItem, type ActivityRow } from './activity-item'
import { MentionMembersProvider, MentionTextarea, useMentionMembers, withMentions } from '@/components/knowledge/mention-textarea'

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
  comments: { id: string; body: string; createdAt: string; updatedAt: string; author: { id: string; name: string } }[]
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
  const [files, setFiles] = useState<Record<string, UploadedFile>>(() => Object.fromEntries(data.attachments.map((a) => [a.id, a])))

  const refresh = () => {
    if (onChanged) onChanged()
    else router.refresh()
  }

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

  return (
    <div className="grid gap-6">
      <div className="grid gap-2">
        <div className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
          {!inPanel && (
            <>
              <Link href={`/p/${project.key}`} className="hover:text-foreground hover:underline">
                {project.name}
              </Link>
              <span>/</span>
            </>
          )}
          <span className="font-mono">{issue.code}</span>
          <div className="ml-auto flex gap-1">
            {inPanel && (
              <Button variant="ghost" size="sm" asChild>
                <Link href={`/p/${project.key}/${issue.number}`}>{t('openFull')}</Link>
              </Button>
            )}
            <Button variant="ghost" size="sm" onClick={copyLink}>
              <LinkIcon /> {t('copyLink')}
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
                  <Button variant="ghost" size="sm" aria-label={t('delete')}>
                    <Trash2Icon /> <span className="sr-only sm:not-sr-only">{t('delete')}</span>
                  </Button>
                }
              />
            )}
          </div>
        </div>
        <EditableTitle value={issue.title} readOnly={readOnly} onSave={(title) => patch({ title })} />
      </div>

      <div className={inPanel ? 'grid gap-6' : 'grid gap-6 lg:grid-cols-[minmax(0,1fr)_18rem]'}>
        <div className="grid content-start gap-4">
          {activeFields.map((f) => (
            <EditableField
              key={f.id}
              field={f}
              value={issue.values[f.key]}
              members={data.members}
              files={files}
              projectKey={project.key}
              readOnly={readOnly}
              onFilesAdded={(added) => setFiles((p) => ({ ...p, ...Object.fromEntries(added.map((a) => [a.id, a])) }))}
              onSave={(v) => patch({ values: { [f.key]: v } })}
            />
          ))}
          {archivedWithData.map((f) => (
            <div key={f.id} className="grid gap-1 opacity-70">
              <div className="text-sm font-medium">
                {f.label} <Badge variant="secondary">{t('archivedField')}</Badge>
              </div>
              <FieldDisplay field={f} value={issue.values[f.key]} members={data.members} files={files} />
            </div>
          ))}
        </div>

        <aside className={inPanel ? 'grid gap-3 rounded-lg border p-3' : 'grid content-start gap-3 rounded-lg border p-3 lg:sticky lg:top-4'}>
          <SideRow label={t('status')}>
            <StatusSelect
              statuses={data.statuses}
              value={issue.statusId}
              onChange={(statusId) => patch({ statusId })}
              disabled={readOnly}
              ariaLabel={t('status')}
            />
          </SideRow>
          <SideRow label={t('assignee')}>
            <MemberSelect
              value={issue.assigneeId}
              onChange={(v) => patch({ assigneeId: v ?? null })}
              members={data.members}
              disabled={readOnly}
              placeholder={t('unassigned')}
              className="sm:w-full"
            />
            {!readOnly && issue.assigneeId !== data.currentUserId && data.members.some((m) => m.id === data.currentUserId) && (
              <Button variant="link" size="sm" className="h-auto justify-self-start p-0" onClick={() => patch({ assigneeId: data.currentUserId })}>
                {t('assignToMe')}
              </Button>
            )}
          </SideRow>
          {(issue.githubIssueUrl || data.github.connected) && (
            <SideRow label="GitHub">
              <GithubLink data={data} readOnly={readOnly} onChanged={refresh} />
            </SideRow>
          )}
          <SideRow label={t('reporter')}>
            <span className="text-sm">{data.reporter?.name}</span>
          </SideRow>
          <SideRow label={t('createdAt')}>
            <span className="text-sm">{format.dateTime(new Date(issue.createdAt), 'dateTime')}</span>
          </SideRow>
          <SideRow label={t('updatedAt')}>
            <span className="text-sm">{format.relativeTime(new Date(issue.updatedAt))}</span>
          </SideRow>
        </aside>
      </div>

      <MentionMembersProvider projectKey={data.project.key}>
        <Comments data={data} readOnly={readOnly} onChanged={refresh} />
      </MentionMembersProvider>

      <section className="grid gap-2">
        <h2 className="font-medium">{t('history')}</h2>
        <ul className="grid gap-1.5">
          {data.activities
            .slice()
            .reverse()
            .map((a) => (
              <ActivityItem key={a.id} a={a} />
            ))}
        </ul>
      </section>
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
        className="inline-flex items-center gap-1.5 text-sm font-medium text-primary hover:underline"
      >
        <CircleDotIcon className="size-4" aria-hidden />
        {tAll('github.issueLink', { number: issue.githubIssueNumber })}
        <ExternalLinkIcon className="size-3" aria-hidden />
      </a>
    )
  }
  if (!data.github.connected) return null
  async function create() {
    setBusy(true)
    try {
      const r = await api<{ number: number }>(`/api/projects/${project.key}/issues/${issue.number}/github`, { method: 'POST' })
      toast.success(tAll('github.created', { number: r.number }))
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

function SideRow({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="grid gap-1">
      <div className="text-xs font-medium text-muted-foreground">{label}</div>
      {children}
    </div>
  )
}

function EditableTitle({ value, readOnly, onSave }: { value: string; readOnly: boolean; onSave: (v: string) => Promise<boolean> }) {
  const t = useTranslations('issues')
  const tAll = useTranslations()
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState(value)
  const [error, setError] = useState<string>()
  if (!editing) {
    return (
      <h1
        className="group text-2xl font-semibold tracking-tight break-words"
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
}: {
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
    const r = buildValuesSchema([field], { mode: 'patch', memberIds: new Set(members.filter((m) => !m.former).map((m) => m.id)) }).safeParse({ [field.key]: v })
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
    <div className="text-sm font-medium">
      {field.label}
      {field.required && <span className="ml-0.5 text-destructive">*</span>}
    </div>
  )

  if (instant && !readOnly) {
    return (
      <div className="grid gap-1.5">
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
      </div>
    )
  }

  if (!editing) {
    return (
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
          className={readOnly ? 'text-sm' : '-mx-2 cursor-text rounded-md px-2 py-1 text-sm hover:bg-accent/50 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none'}
        >
          <FieldDisplay field={field} value={value} members={members} files={files} />
        </div>
      </div>
    )
  }

  return (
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
      <FieldInput field={field} id={`e-${field.key}`} value={draft} onChange={setDraft} members={members} invalid={!!error} autoFocus />
      {error && <p className="text-sm text-destructive">{error}</p>}
      <div className="flex gap-2">
        <Button size="sm" onClick={() => void commit(draft)} disabled={busy}>
          {tAll('common.save')}
        </Button>
        <Button size="sm" variant="ghost" onClick={() => setEditing(false)}>
          {tAll('common.cancel')}
        </Button>
      </div>
    </div>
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
  const [focused, setFocused] = useState<string | null>(null)
  useEffect(() => {
    const go = () => {
      const id = window.location.hash.startsWith('#c-') ? window.location.hash.slice(3) : null
      if (!id) return
      document.getElementById(`c-${id}`)?.scrollIntoView({ block: 'center' })
      setFocused(id)
    }
    const timer = setTimeout(go, 0)
    window.addEventListener('hashchange', go)
    return () => {
      clearTimeout(timer)
      window.removeEventListener('hashchange', go)
    }
  }, [data.comments.length])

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
    <section className="grid gap-3">
      <h2 className="font-medium">{t('comments')}</h2>
      {data.comments.length === 0 ? (
        <p className="text-sm text-muted-foreground">{t('noComments')}</p>
      ) : (
        <ul className="grid gap-3">
          {data.comments.map((c) => {
            const mine = c.author.id === data.currentUserId
            const canDelete = mine || data.role === 'OWNER'
            const edited = new Date(c.updatedAt).getTime() - new Date(c.createdAt).getTime() > 1000
            return (
              <li
                key={c.id}
                id={`c-${c.id}`}
                data-focused={focused === c.id || undefined}
                className="grid scroll-mt-20 gap-1 rounded-lg border bg-card p-3 data-[focused]:ring-2 data-[focused]:ring-primary"
              >
                <div className="flex items-center gap-2 text-sm">
                  <span className="font-medium">{c.author.name}</span>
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
              </li>
            )
          })}
        </ul>
      )}
      {!readOnly && (
        <div className="grid gap-2">
          <MentionTextarea
            value={body}
            rows={3}
            placeholder={t('commentPlaceholder')}
            aria-label={t('comments')}
            onChange={setBody}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
                e.preventDefault()
                void send()
              }
            }}
          />
          <Button className="justify-self-end" size="sm" onClick={send} disabled={busy || !body.trim()}>
            {t('send')}
          </Button>
        </div>
      )}
    </section>
  )
}

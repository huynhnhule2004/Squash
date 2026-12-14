'use client'

import { useTranslations } from 'next-intl'
import { useRouter } from 'next/navigation'
import { useMemo, useRef, useState } from 'react'
import { toast } from 'sonner'
import { ArchiveIcon, ArchiveRestoreIcon, DownloadIcon, LockIcon, PencilIcon, PlusIcon, UploadIcon } from 'lucide-react'
import { Confirm } from '@/components/common/confirm'
import { StatusSelect } from '@/components/fields/status-select'
import { SortableList } from '@/components/common/sortable-list'
import { FieldInput, FieldRow, MemberSelect } from '@/components/fields/field-input'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { api, errorMessage } from '@/lib/client/api'
import type { FieldLike, MemberLike, StatusLike } from '@/lib/fields/types'
import { FieldEditor } from './field-editor'

export type BuilderField = FieldLike & { id: string; archivedAt: string | null }

export function TemplateBuilder({
  projectKey,
  readOnly,
  fields: initialFields,
  statuses,
  members,
}: {
  projectKey: string
  readOnly: boolean
  fields: BuilderField[]
  statuses: StatusLike[]
  members: MemberLike[]
}) {
  const t = useTranslations('template')
  const tTypes = useTranslations('fieldTypes')
  const tAll = useTranslations()
  const router = useRouter()
  const [fields, setFields] = useState(initialFields)
  const [synced, setSynced] = useState(initialFields)
  if (synced !== initialFields) {
    setSynced(initialFields)
    setFields(initialFields)
  }
  const [editing, setEditing] = useState<BuilderField | 'new' | null>(null)
  const [draft, setDraft] = useState<BuilderField | null>(null)
  const fileRef = useRef<HTMLInputElement>(null)
  const base = `/api/projects/${projectKey}`

  const active = fields.filter((f) => !f.archivedAt)
  const archived = fields.filter((f) => f.archivedAt)

  // Xem trước: trường đang sửa thay bằng bản nháp (cập nhật ngay khi sửa — SPEC §4.3)
  const previewFields = useMemo(() => {
    const list = active.map((f) => (draft && f.id === draft.id ? draft : f))
    if (draft && draft.id === '__new') list.push(draft)
    return list
  }, [active, draft])

  async function reorder(next: BuilderField[]) {
    const prev = fields
    setFields([...next, ...archived])
    try {
      await api(`${base}/fields/order`, { method: 'PUT', body: { ids: next.map((f) => f.id) } })
      toast.success(t('orderSaved'))
      router.refresh()
    } catch (e) {
      setFields(prev)
      toast.error(errorMessage(e, tAll))
    }
  }

  async function setArchived(f: BuilderField, value: boolean) {
    try {
      await api(`${base}/fields/${f.id}`, { method: 'PATCH', body: { archived: value } })
      toast.success(value ? t('archived') : t('restored'))
      router.refresh()
    } catch (e) {
      toast.error(errorMessage(e, tAll))
    }
  }

  async function importJson(file: File) {
    try {
      const text = await file.text()
      let body: unknown
      try {
        body = JSON.parse(text)
      } catch {
        toast.error(tAll('errors.templateInvalid'))
        return
      }
      const r = await api<{ addedFields: string[]; skippedFields: string[]; addedStatuses: string[] }>(`${base}/template/import`, { body })
      toast.success(t('importDone', { added: r.addedFields.length, skipped: r.skippedFields.length, statuses: r.addedStatuses.length }), {
        description: r.skippedFields.length ? t('importSkipped', { keys: r.skippedFields.join(', ') }) : undefined,
      })
      router.refresh()
    } catch (e) {
      toast.error(errorMessage(e, tAll))
    }
  }

  const defaultStatus = statuses.find((s) => s.isDefault)

  return (
    <div className="grid gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-muted-foreground">{t('subtitle')}</p>
        <div className="flex gap-2">
          <Button variant="outline" size="sm" asChild>
            <a href={`${base}/template/export`} download>
              <DownloadIcon /> {t('export')}
            </a>
          </Button>
          {!readOnly && (
            <>
              <Button variant="outline" size="sm" onClick={() => fileRef.current?.click()}>
                <UploadIcon /> {t('import')}
              </Button>
              <input
                ref={fileRef}
                type="file"
                accept="application/json,.json"
                hidden
                onChange={(e) => {
                  const f = e.target.files?.[0]
                  if (f) void importJson(f)
                  e.target.value = ''
                }}
              />
            </>
          )}
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <div className="grid min-w-0 grid-cols-1 content-start gap-4">
          <section className="grid min-w-0 grid-cols-1 gap-2">
            <h2 className="text-sm font-medium text-muted-foreground">{t('systemFields')}</h2>
            <ul className="divide-y rounded-lg border bg-card">
              {[t('systemTitle'), t('systemStatus'), t('systemAssignee')].map((label) => (
                <li key={label} className="flex items-center gap-2 px-3 py-2 text-sm">
                  <LockIcon className="size-4 text-muted-foreground" />
                  <span className="font-medium">{label}</span>
                  <Badge variant="secondary" className="ml-auto">
                    {t('systemField')}
                  </Badge>
                </li>
              ))}
            </ul>
          </section>

          <section className="grid min-w-0 grid-cols-1 gap-2">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-sm font-medium text-muted-foreground">{t('customFields')}</h2>
              {!readOnly && (
                <Button size="sm" onClick={() => setEditing('new')}>
                  <PlusIcon /> {t('addField')}
                </Button>
              )}
            </div>
            {active.length === 0 ? (
              <p className="rounded-lg border border-dashed p-6 text-center text-sm text-muted-foreground">{t('noFields')}</p>
            ) : (
              <SortableList
                items={active}
                onReorder={reorder}
                disabled={readOnly}
                className="min-w-0 divide-y rounded-lg border bg-card"
                renderItem={(f, handle) => (
                  <div className="flex items-center gap-2 bg-card px-2 py-2 text-sm">
                    {handle}
                    <div className="min-w-0 flex-1">
                      <div className="truncate font-medium">
                        {f.label}
                        {f.required && <span className="ml-0.5 text-destructive">*</span>}
                      </div>
                      <div className="truncate font-mono text-xs text-muted-foreground">{f.key}</div>
                    </div>
                    <Badge variant="outline" className="hidden sm:inline-flex">
                      {tTypes(f.type.toLowerCase())}
                    </Badge>
                    {!readOnly && (
                      <>
                        <Button size="icon-sm" variant="ghost" aria-label={t('editField')} title={t('editField')} onClick={() => setEditing(f)}>
                          <PencilIcon />
                        </Button>
                        <Confirm
                          title={t('archive')}
                          description={t('archiveConfirm', { label: f.label })}
                          confirmLabel={t('archive')}
                          onConfirm={() => setArchived(f, true)}
                          trigger={
                            <Button size="icon-sm" variant="ghost" aria-label={t('archive')} title={t('archive')}>
                              <ArchiveIcon />
                            </Button>
                          }
                        />
                      </>
                    )}
                  </div>
                )}
              />
            )}
          </section>

          {archived.length > 0 && (
            <section className="grid min-w-0 grid-cols-1 gap-2">
              <h2 className="text-sm font-medium text-muted-foreground">{t('archivedFields')}</h2>
              <ul className="min-w-0 divide-y rounded-lg border bg-muted/30">
                {archived.map((f) => (
                  <li key={f.id} className="flex items-center gap-2 px-3 py-2 text-sm text-muted-foreground">
                    <span className="min-w-0 truncate">{f.label}</span>
                    <span className="min-w-0 truncate font-mono text-xs">{f.key}</span>
                    {!readOnly && (
                      <Button size="sm" variant="ghost" className="ml-auto shrink-0" onClick={() => setArchived(f, false)}>
                        <ArchiveRestoreIcon /> {t('restore')}
                      </Button>
                    )}
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>

        <section className="grid min-w-0 content-start gap-2" aria-label={t('preview')}>
          <h2 className="text-sm font-medium text-muted-foreground">{t('preview')}</h2>
          <div className="grid gap-4 rounded-lg border bg-card p-4 lg:sticky lg:top-4">
            <FieldRow field={{ label: tAll('issues.title'), required: true }} htmlFor="pv-title">
              <Input id="pv-title" disabled />
            </FieldRow>
            <div className="grid gap-4 sm:grid-cols-2">
              <FieldRow field={{ label: t('systemStatus'), required: false }} htmlFor="pv-status">
                <StatusSelect id="pv-status" statuses={statuses} value={defaultStatus?.id} onChange={() => {}} disabled />
              </FieldRow>
              <FieldRow field={{ label: t('systemAssignee'), required: false }} htmlFor="pv-assignee">
                <MemberSelect id="pv-assignee" value={undefined} onChange={() => {}} members={members} disabled className="sm:w-full" />
              </FieldRow>
            </div>
            {previewFields.map((f) => (
              <FieldRow key={f.id} field={f} htmlFor={`pv-${f.id}`}>
                <FieldInput field={f} id={`pv-${f.id}`} value={undefined} onChange={() => {}} members={members} disabled />
              </FieldRow>
            ))}
          </div>
        </section>
      </div>

      {editing && (
        <FieldEditor
          projectKey={projectKey}
          field={editing === 'new' ? null : editing}
          onDraftChange={setDraft}
          onClose={() => {
            setEditing(null)
            setDraft(null)
          }}
          onSaved={() => {
            setEditing(null)
            setDraft(null)
            router.refresh()
          }}
        />
      )}
    </div>
  )
}

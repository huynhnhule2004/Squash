'use client'

import { useTranslations } from 'next-intl'
import { useRouter } from 'next/navigation'
import { useState } from 'react'
import { toast } from 'sonner'
import { PlusIcon, StarIcon, Trash2Icon } from 'lucide-react'
import { ColorPicker } from '@/components/common/color-picker'
import { Confirm } from '@/components/common/confirm'
import { SortableList } from '@/components/common/sortable-list'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { api, errorMessage } from '@/lib/client/api'
import { PALETTE, STATUS_CATEGORIES, type StatusCategory, type StatusLike } from '@/lib/fields/types'

export function StatusesManager({
  projectKey,
  readOnly,
  statuses: initial,
}: {
  projectKey: string
  readOnly: boolean
  statuses: StatusLike[]
}) {
  const t = useTranslations('statuses')
  const tAll = useTranslations()
  const router = useRouter()
  const [items, setItems] = useState(initial)
  // Đồng bộ lại khi server gửi dữ liệu mới (router.refresh) — mẫu "adjust state on prop change" của React.
  const [synced, setSynced] = useState(initial)
  if (synced !== initial) {
    setSynced(initial)
    setItems(initial)
  }
  const [newName, setNewName] = useState('')
  const [newColor, setNewColor] = useState<string>(PALETTE[6])
  const [newCategory, setNewCategory] = useState<StatusCategory>('OPEN')
  const [busy, setBusy] = useState(false)
  const base = `/api/projects/${projectKey}/statuses`

  async function patch(id: string, body: Partial<StatusLike>, success = t('saved')) {
    const prev = items
    setItems((all) =>
      all.map((s) => (s.id === id ? { ...s, ...body } : body.isDefault ? { ...s, isDefault: false } : s)),
    )
    try {
      await api(`${base}/${id}`, { method: 'PATCH', body })
      toast.success(success)
      router.refresh()
    } catch (e) {
      setItems(prev)
      toast.error(errorMessage(e, tAll))
    }
  }

  async function reorder(next: StatusLike[]) {
    const prev = items
    setItems(next)
    try {
      await api(`${base}/order`, { method: 'PUT', body: { ids: next.map((s) => s.id) } })
      router.refresh()
    } catch (e) {
      setItems(prev)
      toast.error(errorMessage(e, tAll))
    }
  }

  async function create(e: React.FormEvent) {
    e.preventDefault()
    if (!newName.trim()) return
    setBusy(true)
    try {
      await api(base, { body: { name: newName.trim(), color: newColor, category: newCategory } })
      toast.success(t('created'))
      setNewName('')
      router.refresh()
    } catch (err) {
      toast.error(errorMessage(err, tAll))
    } finally {
      setBusy(false)
    }
  }

  async function remove(s: StatusLike) {
    try {
      await api(`${base}/${s.id}`, { method: 'DELETE' })
      toast.success(t('deleted'))
      router.refresh()
    } catch (e) {
      toast.error(errorMessage(e, tAll))
    }
  }

  return (
    <div className="grid max-w-3xl gap-4">
      <p className="text-sm text-muted-foreground">{t('subtitle')}</p>
      <SortableList
        items={items}
        onReorder={reorder}
        disabled={readOnly}
        className="divide-y rounded-lg border bg-card"
        renderItem={(s, handle) => (
          <StatusRow
            s={s}
            handle={handle}
            readOnly={readOnly}
            onPatch={(body) => patch(s.id, body)}
            onRemove={() => remove(s)}
          />
        )}
      />
      {!readOnly && (
        <form onSubmit={create} className="flex flex-wrap items-center gap-2 rounded-lg border border-dashed p-3">
          <ColorPicker value={newColor} onChange={setNewColor} />
          <Input
            className="min-w-40 flex-1"
            placeholder={t('newPlaceholder')}
            aria-label={t('name')}
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
          />
          <CategorySelect value={newCategory} onChange={setNewCategory} />
          <Button type="submit" disabled={busy || !newName.trim()}>
            <PlusIcon /> {t('addStatus')}
          </Button>
        </form>
      )}
    </div>
  )
}

function StatusRow({
  s,
  handle,
  readOnly,
  onPatch,
  onRemove,
}: {
  s: StatusLike
  handle: React.ReactNode
  readOnly: boolean
  onPatch: (b: Partial<StatusLike>) => void
  onRemove: () => void
}) {
  const t = useTranslations('statuses')
  const tAll = useTranslations()
  const [name, setName] = useState(s.name)
  const [syncedName, setSyncedName] = useState(s.name)
  if (syncedName !== s.name) {
    setSyncedName(s.name)
    setName(s.name)
  }
  return (
    <div className="flex flex-wrap items-center gap-2 bg-card px-2 py-2">
      {handle}
      <ColorPicker value={s.color} onChange={(c) => onPatch({ color: c })} disabled={readOnly} />
      <Input
        className="h-8 min-w-32 flex-1"
        aria-label={t('name')}
        value={name}
        disabled={readOnly}
        onChange={(e) => setName(e.target.value)}
        onBlur={() => {
          const next = name.trim()
          if (!next) setName(s.name) // tên trống → trả lại tên cũ thay vì để ô rỗng
          else if (next !== s.name) onPatch({ name: next })
        }}
        onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
      />
      <CategorySelect value={s.category} onChange={(c) => onPatch({ category: c })} disabled={readOnly} />
      {s.isDefault ? (
        <Badge>{t('default')}</Badge>
      ) : (
        !readOnly && (
          <Button size="sm" variant="ghost" onClick={() => onPatch({ isDefault: true })} title={t('setDefault')}>
            <StarIcon /> <span className="hidden sm:inline">{t('setDefault')}</span>
          </Button>
        )
      )}
      {!readOnly && !s.isDefault && (
        <Confirm
          title={t('deleteConfirm', { name: s.name })}
          confirmLabel={tAll('common.delete')}
          onConfirm={onRemove}
          trigger={
            <Button size="icon-sm" variant="ghost" aria-label={tAll('common.delete')} title={tAll('common.delete')}>
              <Trash2Icon />
            </Button>
          }
        />
      )}
    </div>
  )
}

function CategorySelect({
  value,
  onChange,
  disabled,
}: {
  value: StatusCategory
  onChange: (c: StatusCategory) => void
  disabled?: boolean
}) {
  const t = useTranslations('statuses')
  return (
    <Select value={value} onValueChange={(v) => onChange(v as StatusCategory)} disabled={disabled}>
      <SelectTrigger size="sm" className="w-36" aria-label={t('category')}>
        <SelectValue>{t(`category${value}`)}</SelectValue>
      </SelectTrigger>
      <SelectContent>
        {STATUS_CATEGORIES.map((c) => (
          <SelectItem key={c} value={c}>
            {t(`category${c}`)}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  )
}

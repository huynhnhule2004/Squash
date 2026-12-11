'use client'

import { useTranslations } from 'next-intl'
import { useState } from 'react'
import { CheckIcon, FilterIcon, SearchIcon, XIcon } from 'lucide-react'
import { ColorBadge } from '@/components/common/color-badge'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Command, CommandGroup, CommandItem, CommandList } from '@/components/ui/command'
import { Input } from '@/components/ui/input'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { fieldDef } from '@/lib/fields/registry'
import type { FieldLike, MemberLike, StatusLike } from '@/lib/fields/types'
import { cn } from '@/lib/utils'
import { useListUrl } from './use-list-url'

type Opt = { value: string; label: React.ReactNode; text: string }

/** Lọc nhiều giá trị (trạng thái, người, option SELECT/MULTISELECT). */
function MultiFilter({
  label,
  options,
  selected,
  onChange,
}: {
  label: string
  options: Opt[]
  selected: string[]
  onChange: (v: string[]) => void
}) {
  // Bản cục bộ: bấm liên tiếp nhanh hơn router.replace vẫn cộng dồn đúng (QA #3); đồng bộ lại khi URL đổi
  const [local, setLocal] = useState(selected)
  const key = selected.join('\u0000')
  const [syncedKey, setSyncedKey] = useState(key)
  if (syncedKey !== key) {
    setSyncedKey(key)
    setLocal(selected)
  }
  const active = local.length > 0
  const toggle = (v: string) => {
    const next = local.includes(v) ? local.filter((x) => x !== v) : [...local, v]
    setLocal(next)
    onChange(next)
  }
  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button variant={active ? 'secondary' : 'outline'} size="sm" className="gap-1">
          {label}
          {active && <Badge variant="outline" className="ml-0.5 px-1.5">{local.length}</Badge>}
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-60 p-0" align="start">
        <Command>
          <CommandList>
            <CommandGroup>
              {options.map((o) => {
                const on = local.includes(o.value)
                return (
                  <CommandItem key={o.value} value={o.text} onSelect={() => toggle(o.value)}>
                    <CheckIcon className={cn('size-4', on ? 'opacity-100' : 'opacity-0')} />
                    {o.label}
                  </CommandItem>
                )
              })}
            </CommandGroup>
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  )
}

export function ListToolbar({
  fields,
  statuses,
  members,
}: {
  fields: FieldLike[]
  statuses: StatusLike[]
  members: MemberLike[]
}) {
  const t = useTranslations('list')
  const tIssues = useTranslations('issues')
  const tCommon = useTranslations('common')
  const { get, getAll, update, clear, sp } = useListUrl()
  const [q, setQ] = useState(get('q') ?? '')
  const [syncedQ, setSyncedQ] = useState(get('q') ?? '')
  if ((get('q') ?? '') !== syncedQ) {
    setSyncedQ(get('q') ?? '')
    setQ(get('q') ?? '')
  }

  const assignees = getAll('assignee')
  const reporters = getAll('reporter')
  const hasAny = [...sp.keys()].some((k) => k !== 'page' && k !== 'sort' && k !== 'order' && k !== 'issue')
  const filterFields = fields.filter((f) => !f.archivedAt && fieldDef(f.type).filter)

  // Người được giao / người tạo: chỉ thành viên hiện tại. Trường USER tuỳ biến: thêm người đã rời còn được chọn (D42).
  const memberOpts = (withNone: boolean, withFormer = false): Opt[] => [
    ...(withNone ? [{ value: 'none', label: <span className="text-muted-foreground">{t('noneAssignee')}</span>, text: t('noneAssignee') }] : []),
    ...members.filter((m) => withFormer || !m.former).map((m) => {
      const name = m.former ? tCommon('formerMember', { name: m.name }) : m.name // D42
      return { value: m.id, label: name, text: name }
    }),
  ]

  return (
    <div className="grid gap-2">
      <form
        className="relative"
        onSubmit={(e) => {
          e.preventDefault()
          update({ q: q.trim() || null })
        }}
      >
        <SearchIcon className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
        <Input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          onBlur={() => (q.trim() || null) !== (get('q') ?? null) && update({ q: q.trim() || null })}
          placeholder={t('searchPlaceholder')}
          aria-label={t('searchPlaceholder')}
          className="pl-8"
          type="search"
        />
      </form>
      <div className="flex flex-wrap items-center gap-1.5">
        <QuickToggle active={get('open') === '1'} onClick={() => update({ open: get('open') === '1' ? null : '1' })}>
          {t('quickOpen')}
        </QuickToggle>
        <QuickToggle
          active={assignees.length === 1 && assignees[0] === 'me'}
          onClick={() => update({ assignee: assignees.length === 1 && assignees[0] === 'me' ? null : 'me' })}
        >
          {t('quickMine')}
        </QuickToggle>
        <QuickToggle
          active={reporters.length === 1 && reporters[0] === 'me'}
          onClick={() => update({ reporter: reporters.length === 1 && reporters[0] === 'me' ? null : 'me' })}
        >
          {t('quickReported')}
        </QuickToggle>
        <span className="mx-1 h-5 w-px bg-border" aria-hidden />
        <FilterIcon className="size-4 text-muted-foreground" aria-label={t('filters')} />
        <MultiFilter
          label={tIssues('status')}
          options={statuses.map((s) => ({ value: s.id, label: <ColorBadge color={s.color}>{s.name}</ColorBadge>, text: s.name }))}
          selected={getAll('status')}
          onChange={(v) => update({ status: v })}
        />
        <MultiFilter label={tIssues('assignee')} options={memberOpts(true)} selected={assignees.filter((a) => a !== 'me')} onChange={(v) => update({ assignee: v })} />
        <MultiFilter label={tIssues('reporter')} options={memberOpts(false)} selected={reporters.filter((a) => a !== 'me')} onChange={(v) => update({ reporter: v })} />
        <DateRangeFilter
          label={tIssues('createdAt')}
          created
          from={get('from')}
          to={get('to')}
          onChange={(from, to) => update({ from, to })}
        />
        {filterFields.map((f) => {
          const kind = fieldDef(f.type).filter
          const param = `f[${f.key}]`
          if (kind === 'options') {
            return (
              <MultiFilter
                key={f.key}
                label={f.label}
                options={f.options.map((o) => ({ value: o.value, label: <ColorBadge color={o.color}>{o.value}</ColorBadge>, text: o.value }))}
                selected={getAll(param)}
                onChange={(v) => update({ [param]: v })}
              />
            )
          }
          if (kind === 'user') {
            return <MultiFilter key={f.key} label={f.label} options={memberOpts(false, true)} selected={getAll(param)} onChange={(v) => update({ [param]: v })} />
          }
          if (kind === 'boolean') {
            const cur = get(param)
            return (
              <MultiFilter
                key={f.key}
                label={f.label}
                options={[
                  { value: '1', label: t('yes'), text: t('yes') },
                  { value: '0', label: t('no'), text: t('no') },
                ]}
                selected={cur ? [cur] : []}
                onChange={(v) => update({ [param]: v.length ? v[v.length - 1] : null })}
              />
            )
          }
          if (kind === 'dateRange') {
            const [from, to] = (get(param) ?? '').split('..')
            return (
              <DateRangeFilter
                key={f.key}
                label={f.label}
                from={from || undefined}
                to={to || undefined}
                onChange={(a, b) => update({ [param]: a || b ? `${a ?? ''}..${b ?? ''}` : null })}
              />
            )
          }
          return null
        })}
        {get('batch') && (
          <Badge variant="secondary" className="gap-1">
            {t('batch')}
            <button type="button" aria-label={t('clearFilters')} onClick={() => update({ batch: null })}>
              <XIcon className="size-3" />
            </button>
          </Badge>
        )}
        {hasAny && (
          <Button variant="ghost" size="sm" onClick={clear}>
            <XIcon /> {t('clearFilters')}
          </Button>
        )}
      </div>
    </div>
  )
}

function QuickToggle({ active, onClick, children }: { active: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <Button variant={active ? 'default' : 'outline'} size="sm" aria-pressed={active} onClick={onClick}>
      {children}
    </Button>
  )
}

function DateRangeFilter({
  label,
  created = false,
  from,
  to,
  onChange,
}: {
  label: string
  /** Ngày tạo bug (hệ thống) → nhãn "Tạo từ ngày"; trường DATE tuỳ biến → nhãn chung "Từ ngày". */
  created?: boolean
  from?: string
  to?: string
  onChange: (from: string | null, to: string | null) => void
}) {
  const t = useTranslations('list')
  const active = !!(from || to)
  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button variant={active ? 'secondary' : 'outline'} size="sm">
          {label}
          {active && <span className="ml-1 text-xs text-muted-foreground">{`${from ?? '…'} → ${to ?? '…'}`}</span>}
        </Button>
      </PopoverTrigger>
      <PopoverContent className="grid w-64 gap-2" align="start">
        <label className="grid gap-1 text-sm">
          {t(created ? 'createdFrom' : 'dateFrom')}
          <Input type="date" value={from ?? ''} onChange={(e) => onChange(e.target.value || null, to ?? null)} />
        </label>
        <label className="grid gap-1 text-sm">
          {t(created ? 'createdTo' : 'dateTo')}
          <Input type="date" value={to ?? ''} onChange={(e) => onChange(from ?? null, e.target.value || null)} />
        </label>
        {active && (
          <Button variant="ghost" size="sm" onClick={() => onChange(null, null)}>
            <XIcon /> {t('clearFilters')}
          </Button>
        )}
      </PopoverContent>
    </Popover>
  )
}

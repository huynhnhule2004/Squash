'use client'

import { useTranslations } from 'next-intl'
import { useState } from 'react'
import { CheckIcon, ChevronLeftIcon, FilterIcon, PlusIcon, SearchIcon, XIcon } from 'lucide-react'
import { ColorBadge } from '@/components/common/color-badge'
import { Button } from '@/components/ui/button'
import { Command, CommandGroup, CommandInput, CommandItem, CommandList } from '@/components/ui/command'
import { Input } from '@/components/ui/input'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { fieldDef } from '@/lib/fields/registry'
import type { FieldLike, MemberLike, StatusLike } from '@/lib/fields/types'
import { cn } from '@/lib/utils'
import { useListUrl } from './use-list-url'

type Opt = { value: string; label: React.ReactNode; text: string }

export type QuickCounts = { open: number; mine: number; reported: number }

// D56: một hàng lọc — ô tìm, lọc nhanh dạng segmented có số đếm, chip lọc viền nét đứt,
// trường của template gom vào "+ Trường khác"; trên mobile cả hàng cuộn ngang.
export function ListToolbar({
  fields,
  statuses,
  members,
  quick,
  projectKey,
}: {
  projectKey?: string
  fields: FieldLike[]
  statuses: StatusLike[]
  members: MemberLike[]
  quick?: QuickCounts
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
  const hasAny = [...sp.keys()].some((k) => !['page', 'sort', 'order', 'issue', 'pageSize'].includes(k))
  const filterFields = fields.filter((f) => !f.archivedAt && fieldDef(f.type).filter)
  const fieldActive = (f: FieldLike) => getAll(`f[${f.key}]`).length > 0

  // Người được giao / người tạo: chỉ thành viên hiện tại. Trường USER tuỳ biến: thêm người đã rời còn được chọn (D42).
  const memberOpts = (withNone: boolean, withFormer = false): Opt[] => [
    ...(withNone ? [{ value: 'none', label: <span className="text-muted-foreground">{t('noneAssignee')}</span>, text: t('noneAssignee') }] : []),
    ...members
      .filter((m) => withFormer || !m.former)
      .map((m) => {
        const name = m.former ? tCommon('formerMember', { name: m.name }) : m.name // D42
        return { value: m.id, label: name, text: name }
      }),
  ]

  const mineOn = assignees.length === 1 && assignees[0] === 'me'
  const reportedOn = reporters.length === 1 && reporters[0] === 'me'

  return (
    <div className="-mx-4 flex items-center gap-2 overflow-x-auto px-4 py-0.5 [scrollbar-width:thin] sm:-mx-1 sm:px-1">
      <form
        className="relative w-52 shrink-0 xl:w-60"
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
          placeholder={projectKey ? t('searchShort', { key: projectKey }) : t('searchPlaceholder')}
          aria-label={t('searchPlaceholder')}
          className="h-8 pl-8 text-[13px]"
          type="search"
        />
      </form>

      <div role="group" aria-label={t('quickFilters')} className="flex shrink-0 items-center rounded-md border bg-muted/60 p-0.5">
        <QuickToggle active={get('open') === '1'} count={quick?.open} onClick={() => update({ open: get('open') === '1' ? null : '1' })}>
          {t('quickOpen')}
        </QuickToggle>
        <QuickToggle active={mineOn} count={quick?.mine} onClick={() => update({ assignee: mineOn ? null : 'me' })}>
          {t('quickMine')}
        </QuickToggle>
        <QuickToggle active={reportedOn} count={quick?.reported} onClick={() => update({ reporter: reportedOn ? null : 'me' })}>
          {t('quickReported')}
        </QuickToggle>
      </div>

      <FilterIcon className="size-4 shrink-0 text-muted-foreground" aria-label={t('filters')} />

      <MultiChip
        label={tIssues('status')}
        options={statuses.map((s) => ({ value: s.id, label: <ColorBadge color={s.color}>{s.name}</ColorBadge>, text: s.name }))}
        selected={getAll('status')}
        onChange={(v) => update({ status: v })}
      />
      <MultiChip
        label={tIssues('assignee')}
        options={memberOpts(true)}
        selected={assignees.filter((a) => a !== 'me')}
        onChange={(v) => update({ assignee: v })}
      />
      <MultiChip
        label={tIssues('reporter')}
        options={memberOpts(false)}
        selected={reporters.filter((a) => a !== 'me')}
        onChange={(v) => update({ reporter: v })}
      />
      <DateChip label={tIssues('createdAt')} created from={get('from')} to={get('to')} onChange={(from, to) => update({ from, to })} />

      {/* Trường template đang lọc → hiện thành chip; chưa lọc → chọn trong "+ Trường khác" */}
      {filterFields.filter(fieldActive).map((f) => (
        <FieldChip key={f.key} field={f} memberOpts={memberOpts(false, true)} />
      ))}
      {filterFields.length > 0 && <MoreFields fields={filterFields} isActive={fieldActive} memberOpts={memberOpts(false, true)} />}

      {get('batch') && (
        <ActiveChip label={t('batch')} onClear={() => update({ batch: null })}>
          <span className="flex h-7 items-center px-2.5">{t('batch')}</span>
        </ActiveChip>
      )}
      {hasAny && (
        <Button variant="ghost" size="sm" className="h-7 shrink-0 text-muted-foreground" onClick={clear}>
          <XIcon /> {t('clearFilters')}
        </Button>
      )}
    </div>
  )
}

function QuickToggle({ active, count, onClick, children }: { active: boolean; count?: number; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onClick}
      className={cn(
        'flex h-7 items-center gap-1.5 rounded-[5px] px-2.5 text-[13px] whitespace-nowrap text-muted-foreground transition-colors outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/50',
        active && 'bg-background font-medium text-foreground shadow-sm dark:bg-input/60',
      )}
    >
      {children}
      {count !== undefined && <span className={cn('text-xs tabular-nums', active ? 'text-primary' : 'text-muted-foreground/80')}>{count}</span>}
    </button>
  )
}

// ——— Chip ———

/** Chip chưa lọc: viền nét đứt "+ Nhãn". Đang lọc: nền cam nhạt "Nhãn: giá trị +n" và nút ×. */
function ChipTrigger({ label, summary, ...props }: { label: string; summary?: React.ReactNode } & React.ComponentProps<'button'>) {
  const t = useTranslations('list')
  if (summary === undefined) {
    return (
      <button
        type="button"
        aria-label={t('filterAdd', { label })}
        className="flex h-7 shrink-0 items-center gap-1 rounded-md border border-dashed px-2.5 text-[13px] whitespace-nowrap text-muted-foreground outline-none hover:border-solid hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/50 data-[state=open]:border-solid data-[state=open]:bg-muted"
        {...props}
      >
        <PlusIcon className="size-3.5" />
        {label}
      </button>
    )
  }
  return (
    <button
      type="button"
      className="flex h-7 max-w-64 items-center gap-1 rounded-l-md py-0 pr-1 pl-2.5 text-[13px] whitespace-nowrap outline-none focus-visible:ring-2 focus-visible:ring-ring/50"
      {...props}
    >
      <span className="text-muted-foreground">{label}:</span>
      <span className="truncate font-medium">{summary}</span>
    </button>
  )
}

function ActiveChip({ label, onClear, children }: { label: string; onClear: () => void; children: React.ReactNode }) {
  const t = useTranslations('list')
  return (
    <span className="flex shrink-0 items-center rounded-md border border-primary/30 bg-primary/10 text-foreground dark:bg-primary/15">
      {children}
      <button
        type="button"
        aria-label={t('removeFilter', { label })}
        onClick={onClear}
        className="mr-0.5 flex size-6 items-center justify-center rounded text-muted-foreground outline-none hover:bg-primary/15 hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/50"
      >
        <XIcon className="size-3.5" />
      </button>
    </span>
  )
}

function summaryOf(options: Opt[], selected: string[]) {
  if (!selected.length) return undefined
  const first = options.find((o) => o.value === selected[0])?.text ?? selected[0]
  return selected.length > 1 ? `${first} +${selected.length - 1}` : first
}

/** Danh sách chọn nhiều — bản cục bộ để bấm liên tiếp nhanh hơn router.replace vẫn cộng dồn đúng (QA #3). */
function MultiBody({ options, selected, onChange }: { options: Opt[]; selected: string[]; onChange: (v: string[]) => void }) {
  const [local, setLocal] = useState(selected)
  const key = selected.join('\u0000')
  const [syncedKey, setSyncedKey] = useState(key)
  if (syncedKey !== key) {
    setSyncedKey(key)
    setLocal(selected)
  }
  const toggle = (v: string) => {
    const next = local.includes(v) ? local.filter((x) => x !== v) : [...local, v]
    setLocal(next)
    onChange(next)
  }
  return (
    <Command>
      {options.length > 8 && <CommandInput />}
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
  )
}

function MultiChip({ label, options, selected, onChange }: { label: string; options: Opt[]; selected: string[]; onChange: (v: string[]) => void }) {
  const summary = summaryOf(options, selected)
  const pop = (
    <Popover>
      <PopoverTrigger asChild>
        <ChipTrigger label={label} summary={summary} />
      </PopoverTrigger>
      <PopoverContent className="w-60 p-0" align="start">
        <MultiBody options={options} selected={selected} onChange={onChange} />
      </PopoverContent>
    </Popover>
  )
  return summary === undefined ? pop : <ActiveChip label={label} onClear={() => onChange([])}>{pop}</ActiveChip>
}

function DateBody({
  created,
  from,
  to,
  onChange,
}: {
  created?: boolean
  from?: string
  to?: string
  onChange: (from: string | null, to: string | null) => void
}) {
  const t = useTranslations('list')
  return (
    <div className="grid gap-2">
      <label className="grid gap-1 text-sm">
        {t(created ? 'createdFrom' : 'dateFrom')}
        <Input type="date" value={from ?? ''} onChange={(e) => onChange(e.target.value || null, to ?? null)} />
      </label>
      <label className="grid gap-1 text-sm">
        {t(created ? 'createdTo' : 'dateTo')}
        <Input type="date" value={to ?? ''} onChange={(e) => onChange(from ?? null, e.target.value || null)} />
      </label>
    </div>
  )
}

function DateChip({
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
  const active = !!(from || to)
  const pop = (
    <Popover>
      <PopoverTrigger asChild>
        <ChipTrigger label={label} summary={active ? `${from ?? '…'} → ${to ?? '…'}` : undefined} />
      </PopoverTrigger>
      <PopoverContent className="w-64" align="start">
        <DateBody created={created} from={from} to={to} onChange={onChange} />
      </PopoverContent>
    </Popover>
  )
  return active ? <ActiveChip label={label} onClear={() => onChange(null, null)}>{pop}</ActiveChip> : pop
}

/** Lọc theo một trường template — dùng chung cho chip đang lọc và menu "+ Trường khác". */
function useFieldFilter(f: FieldLike, memberOpts: Opt[]) {
  const t = useTranslations('list')
  const { get, getAll, update } = useListUrl()
  const kind = fieldDef(f.type).filter
  const param = `f[${f.key}]`
  if (kind === 'dateRange') {
    const [from, to] = (get(param) ?? '').split('..')
    const set = (a: string | null, b: string | null) => update({ [param]: a || b ? `${a ?? ''}..${b ?? ''}` : null })
    return {
      summary: from || to ? `${from || '…'} → ${to || '…'}` : undefined,
      body: <DateBody from={from || undefined} to={to || undefined} onChange={set} />,
      clear: () => update({ [param]: null }),
    }
  }
  const options: Opt[] =
    kind === 'options'
      ? f.options.map((o) => ({ value: o.value, label: <ColorBadge color={o.color}>{o.value}</ColorBadge>, text: o.value }))
      : kind === 'user'
        ? memberOpts
        : [
            { value: '1', label: t('yes'), text: t('yes') },
            { value: '0', label: t('no'), text: t('no') },
          ]
  const selected = getAll(param)
  const onChange = (v: string[]) => update({ [param]: kind === 'boolean' ? (v.length ? v[v.length - 1] : null) : v })
  return {
    summary: summaryOf(options, selected),
    body: <MultiBody options={options} selected={selected} onChange={onChange} />,
    clear: () => update({ [param]: null }),
  }
}

function FieldChip({ field, memberOpts }: { field: FieldLike; memberOpts: Opt[] }) {
  const { summary, body, clear } = useFieldFilter(field, memberOpts)
  const isDate = fieldDef(field.type).filter === 'dateRange'
  return (
    <ActiveChip label={field.label} onClear={clear}>
      <Popover>
        <PopoverTrigger asChild>
          <ChipTrigger label={field.label} summary={summary ?? ''} />
        </PopoverTrigger>
        <PopoverContent className={cn(isDate ? 'w-64' : 'w-60 p-0')} align="start">
          {body}
        </PopoverContent>
      </Popover>
    </ActiveChip>
  )
}

function MoreFields({ fields, isActive, memberOpts }: { fields: FieldLike[]; isActive: (f: FieldLike) => boolean; memberOpts: Opt[] }) {
  const t = useTranslations('list')
  const [open, setOpen] = useState(false)
  const [pick, setPick] = useState<string | null>(null)
  const field = fields.find((f) => f.key === pick)
  return (
    <Popover
      open={open}
      onOpenChange={(o) => {
        setOpen(o)
        if (!o) setPick(null)
      }}
    >
      <PopoverTrigger asChild>
        <ChipTrigger label={t('moreFields')} />
      </PopoverTrigger>
      <PopoverContent className="w-60 p-0" align="start">
        {field ? (
          <PickedField field={field} memberOpts={memberOpts} onBack={() => setPick(null)} />
        ) : (
          <Command>
            {fields.length > 8 && <CommandInput />}
            <CommandList>
              <CommandGroup>
                {fields.map((f) => (
                  <CommandItem key={f.key} value={f.label} onSelect={() => setPick(f.key)}>
                    <CheckIcon className={cn('size-4', isActive(f) ? 'opacity-100' : 'opacity-0')} />
                    {f.label}
                  </CommandItem>
                ))}
              </CommandGroup>
            </CommandList>
          </Command>
        )}
      </PopoverContent>
    </Popover>
  )
}

function PickedField({ field, memberOpts, onBack }: { field: FieldLike; memberOpts: Opt[]; onBack: () => void }) {
  const { body } = useFieldFilter(field, memberOpts)
  const isDate = fieldDef(field.type).filter === 'dateRange'
  return (
    <div>
      <button type="button" onClick={onBack} className="flex w-full items-center gap-1 border-b px-2 py-1.5 text-xs font-medium text-muted-foreground hover:text-foreground">
        <ChevronLeftIcon className="size-3.5" /> {field.label}
      </button>
      <div className={cn(isDate && 'p-3')}>{body}</div>
    </div>
  )
}

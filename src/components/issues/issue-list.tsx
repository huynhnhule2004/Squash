'use client'

// Danh sách bug (SPEC §4.5): bảng TanStack (server-side sort/filter/phân trang 50), ẩn/hiện + thứ tự + độ rộng cột
// lưu localStorage, sửa inline Trạng thái / Người được giao / SELECT, chọn nhiều để đổi hàng loạt, panel chi tiết bên phải.
import {
  columnOrderingFeature,
  columnResizingFeature,
  columnSizingFeature,
  columnVisibilityFeature,
  createColumnHelper,
  rowSelectionFeature,
  tableFeatures,
  useTable,
  type ColumnOrderState,
  type ColumnSizingState,
  type ColumnVisibilityState,
  type RowSelectionState,
} from '@tanstack/react-table'
import { useFormatter, useTranslations } from 'next-intl'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { toast } from 'sonner'
import {
  ArrowDownIcon,
  ArrowUpIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  Columns3Icon,
  FileUpIcon,
  InboxIcon,
  PlusIcon,
  SearchXIcon,
} from 'lucide-react'
import { ColorBadge } from '@/components/common/color-badge'
import { FieldDisplay } from '@/components/fields/field-display'
import { MemberSelect } from '@/components/fields/field-input'
import type { UploadedFile } from '@/components/fields/images-input'
import { StatusSelect } from '@/components/fields/status-select'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { api, errorMessage } from '@/lib/client/api'
import { fieldDef } from '@/lib/fields/registry'
import type { FieldLike, MemberLike, StatusLike } from '@/lib/fields/types'
import { cn } from '@/lib/utils'
import type { ListIssuesQuery } from '@/lib/validators/list'
import { ExportMenu } from './export-menu'
import { IssuePanel } from './issue-panel'
import { LogBugDialog } from './log-bug-dialog'
import { ListToolbar } from './list-filters'
import { useListUrl } from './use-list-url'

export type ListItem = {
  id: string
  number: number
  code: string
  title: string
  statusId: string
  assigneeId: string | null
  reporterId: string
  values: Record<string, unknown>
  createdAt: string
  updatedAt: string
}

type ListData = {
  fields: (FieldLike & { id: string; archivedAt: string | null })[]
  statuses: StatusLike[]
  members: MemberLike[]
  total: number
  page: number
  pageSize: number
  files: Record<string, UploadedFile>
  items: ListItem[]
}

const features = tableFeatures({
  columnVisibilityFeature,
  columnOrderingFeature,
  columnSizingFeature,
  columnResizingFeature,
  rowSelectionFeature,
})
const col = createColumnHelper<typeof features, ListItem>()

const NONE = '__none'

function loadPrefs(key: string): { visibility?: ColumnVisibilityState; order?: ColumnOrderState; sizing?: ColumnSizingState } {
  try {
    const raw = localStorage.getItem(`squash:cols:${key}`)
    return raw ? JSON.parse(raw) : {}
  } catch {
    return {}
  }
}
function savePrefs(key: string, prefs: object) {
  try {
    localStorage.setItem(`squash:cols:${key}`, JSON.stringify(prefs))
  } catch {
    // localStorage không dùng được (private mode) — bỏ qua
  }
}

export function IssueList({
  projectKey,
  isOwner,
  readOnly,
  currentUserId,
  query,
  data,
}: {
  projectKey: string
  projectName: string
  isOwner: boolean
  readOnly: boolean
  currentUserId: string
  query: ListIssuesQuery
  data: ListData
}) {
  const t = useTranslations('list')
  const tIssues = useTranslations('issues')
  const tAll = useTranslations()
  const format = useFormatter()
  const router = useRouter()
  const { get, update, pending } = useListUrl()

  // Cập nhật lạc quan cho sửa inline
  const [items, setItems] = useState(data.items)
  const [syncedItems, setSyncedItems] = useState(data.items)
  if (syncedItems !== data.items) {
    setSyncedItems(data.items)
    setItems(data.items)
  }

  const activeFields = useMemo(() => data.fields.filter((f) => !f.archivedAt), [data.fields])
  const statusById = useMemo(() => new Map(data.statuses.map((s) => [s.id, s])), [data.statuses])
  const memberById = useMemo(() => new Map(data.members.map((m) => [m.id, m])), [data.members])

  const sort = query.sort ?? 'number'
  const order = query.order ?? 'desc'

  const patchIssue = useCallback(
    async (item: ListItem, body: Record<string, unknown>, optimistic: Partial<ListItem>) => {
      const prev = items
      setItems((all) => all.map((i) => (i.id === item.id ? { ...i, ...optimistic, values: { ...i.values, ...(optimistic.values ?? {}) } } : i)))
      try {
        await api(`/api/projects/${projectKey}/issues/${item.number}`, { method: 'PATCH', body })
        router.refresh()
      } catch (e) {
        setItems(prev) // hoàn tác
        toast.error(errorMessage(e, tAll))
      }
    },
    [items, projectKey, router, tAll],
  )

  const SortHeader = useCallback(
    ({ id, label }: { id: string; label: string }) => {
      const active = sort === id
      return (
        <button
          type="button"
          className="flex w-full items-center gap-1 truncate text-left font-medium hover:text-foreground"
          onClick={() => update({ sort: id === 'number' && active && order === 'asc' ? null : id, order: active && order === 'desc' ? 'asc' : active ? null : 'desc' })}
          aria-label={`${label} — ${active && order === 'asc' ? t('sortDesc') : t('sortAsc')}`}
        >
          <span className="truncate">{label}</span>
          {active && (order === 'asc' ? <ArrowUpIcon className="size-3 shrink-0" /> : <ArrowDownIcon className="size-3 shrink-0" />)}
        </button>
      )
    },
    [sort, order, update, t],
  )

  const columns = useMemo(() => {
    const cols = col.columns([
      col.display({
        id: 'select',
        size: 36,
        enableResizing: false,
        enableHiding: false,
        header: ({ table }) => (
          <Checkbox
            aria-label={tIssues('selectAll')}
            checked={table.getIsAllRowsSelected() ? true : table.getIsSomeRowsSelected() ? 'indeterminate' : false}
            onCheckedChange={(c) => table.toggleAllRowsSelected(c === true)}
            onClick={(e) => e.stopPropagation()}
          />
        ),
        cell: ({ row }) => (
          <Checkbox
            aria-label={t('selectRow', { code: row.original.code })}
            checked={row.getIsSelected()}
            onCheckedChange={(c) => row.toggleSelected(c === true)}
            onClick={(e) => e.stopPropagation()}
          />
        ),
      }),
      col.accessor('number', {
        id: 'number',
        size: 90,
        enableHiding: false,
        header: () => <SortHeader id="number" label={tAll('export.colId')} />,
        cell: ({ row }) => (
          <Link
            href={`/p/${projectKey}/${row.original.number}`}
            className="font-mono text-xs text-muted-foreground hover:text-foreground hover:underline"
            onClick={(e) => e.stopPropagation()}
          >
            {row.original.code}
          </Link>
        ),
      }),
      col.accessor('title', {
        id: 'title',
        size: 320,
        enableHiding: false,
        header: () => <SortHeader id="title" label={tIssues('title')} />,
        cell: ({ row }) => <span className="line-clamp-2 font-medium">{row.original.title}</span>,
      }),
      col.accessor('statusId', {
        id: 'status',
        size: 150,
        header: () => <SortHeader id="status" label={tIssues('status')} />,
        cell: ({ row }) => {
          const s = statusById.get(row.original.statusId)
          if (readOnly) return s ? <ColorBadge color={s.color}>{s.name}</ColorBadge> : null
          return (
            <div onClick={(e) => e.stopPropagation()}>
              <StatusSelect
                size="sm"
                className="h-7 border-transparent bg-transparent shadow-none hover:border-input dark:bg-transparent"
                statuses={data.statuses}
                value={row.original.statusId}
                ariaLabel={`${tIssues('status')} ${row.original.code}`}
                onChange={(statusId) => patchIssue(row.original, { statusId }, { statusId })}
              />
            </div>
          )
        },
      }),
      col.accessor('assigneeId', {
        id: 'assignee',
        size: 160,
        header: () => <SortHeader id="assignee" label={tIssues('assignee')} />,
        cell: ({ row }) => {
          if (readOnly) return <span>{row.original.assigneeId ? memberById.get(row.original.assigneeId)?.name : ''}</span>
          return (
            <div onClick={(e) => e.stopPropagation()}>
              <MemberSelect
                value={row.original.assigneeId}
                members={data.members}
                placeholder={tIssues('unassigned')}
                className="h-7 w-full border-transparent bg-transparent shadow-none hover:border-input sm:w-full dark:bg-transparent"
                onChange={(v) => patchIssue(row.original, { assigneeId: v ?? null }, { assigneeId: v ?? null })}
              />
            </div>
          )
        },
      }),
      // Mọi trường đều có cột; trường tắt "Hiện ở danh sách" chỉ ẩn MẶC ĐỊNH, bật lại được ở menu "Cột" (D45)
      ...activeFields
        .map((f) =>
          col.display({
            id: `f.${f.key}`,
            size: f.type === 'TEXTAREA' ? 240 : f.type === 'IMAGES' ? 120 : 150,
            header: () =>
              fieldDef(f.type).sortable ? <SortHeader id={`f.${f.key}`} label={f.label} /> : <span className="truncate font-medium">{f.label}</span>,
            cell: ({ row }) => {
              const v = row.original.values[f.key]
              if (f.type === 'SELECT' && !readOnly) {
                const cur = typeof v === 'string' ? f.options.find((o) => o.value === v) : undefined
                return (
                  <div onClick={(e) => e.stopPropagation()}>
                    <Select
                      value={cur?.value ?? NONE}
                      onValueChange={(nv) => {
                        const val = nv === NONE ? '' : nv
                        void patchIssue(row.original, { values: { [f.key]: val } }, { values: { [f.key]: val || undefined } })
                      }}
                    >
                      <SelectTrigger
                        size="sm"
                        aria-label={`${f.label} ${row.original.code}`}
                        className="h-7 w-full border-transparent bg-transparent shadow-none hover:border-input dark:bg-transparent"
                      >
                        <SelectValue>{cur ? <ColorBadge color={cur.color}>{cur.value}</ColorBadge> : null}</SelectValue>
                      </SelectTrigger>
                      <SelectContent>
                        {!f.required && (
                          <SelectItem value={NONE}>
                            <span className="text-muted-foreground">{tAll('common.none')}</span>
                          </SelectItem>
                        )}
                        {f.options.map((o) => (
                          <SelectItem key={o.value} value={o.value}>
                            <ColorBadge color={o.color}>{o.value}</ColorBadge>
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                )
              }
              return <FieldDisplay field={f} value={v} members={data.members} files={data.files} compact />
            },
          }),
        ),
      col.accessor('createdAt', {
        id: 'createdAt',
        size: 120,
        header: () => <SortHeader id="createdAt" label={tIssues('createdAt')} />,
        cell: ({ row }) => (
          <span className="text-xs text-muted-foreground" title={format.dateTime(new Date(row.original.createdAt), 'dateTime')}>
            {format.dateTime(new Date(row.original.createdAt), 'date')}
          </span>
        ),
      }),
    ])
    return cols
  }, [activeFields, data.members, data.statuses, data.files, statusById, memberById, readOnly, projectKey, patchIssue, SortHeader, t, tIssues, tAll, format])

  // Tuỳ chọn cột theo người dùng (localStorage — SPEC §4.5)
  const [visibility, setVisibility] = useState<ColumnVisibilityState>({})
  const [colOrder, setColOrder] = useState<ColumnOrderState>([])
  const [sizing, setSizing] = useState<ColumnSizingState>({})
  const [prefsLoaded, setPrefsLoaded] = useState(false)
  useEffect(() => {
    const p = loadPrefs(projectKey)
    // eslint-disable-next-line react-hooks/set-state-in-effect -- đọc localStorage chỉ được sau khi mount (tránh lệch hydration)
    setVisibility(p.visibility ?? {})
    setColOrder(p.order ?? [])
    setSizing(p.sizing ?? {})
    setPrefsLoaded(true)
  }, [projectKey])
  useEffect(() => {
    if (prefsLoaded) savePrefs(projectKey, { visibility, order: colOrder, sizing })
  }, [prefsLoaded, projectKey, visibility, colOrder, sizing])

  // Mặc định theo showInList của trường; lựa chọn của người dùng (localStorage) ghi đè
  const effectiveVisibility = useMemo<ColumnVisibilityState>(
    () => ({ ...Object.fromEntries(activeFields.filter((f) => !f.showInList).map((f) => [`f.${f.key}`, false])), ...visibility }),
    [activeFields, visibility],
  )

  const [selection, setSelection] = useState<RowSelectionState>({})
  const [syncedPage, setSyncedPage] = useState(data.items)
  if (syncedPage !== data.items) {
    setSyncedPage(data.items)
    setSelection({})
  }

  const table = useTable({
    features,
    columns,
    data: items,
    getRowId: (r) => r.id,
    state: { columnVisibility: effectiveVisibility, columnOrder: colOrder, columnSizing: sizing, rowSelection: selection },
    // updater của TanStack nhận state hiệu lực → lưu lại toàn bộ để giữ đúng lựa chọn bật / tắt
    onColumnVisibilityChange: (u) => setVisibility(typeof u === 'function' ? u(effectiveVisibility) : u),
    onColumnOrderChange: setColOrder,
    onColumnSizingChange: setSizing,
    onRowSelectionChange: setSelection,
    columnResizeMode: 'onChange',
    enableRowSelection: !readOnly,
  })

  const selectedNumbers = items.filter((i) => selection[i.id]).map((i) => i.number)
  const pages = Math.max(1, Math.ceil(data.total / data.pageSize))
  const panelNumber = Number(get('issue')) || null
  const outOfRange = data.total > 0 && data.items.length === 0 // vd ?page=999 (QA #14)
  const hasFilters = !!(query.q || query.status || query.open || query.assignee || query.reporter || query.from || query.to || query.batch || (query.f && Object.keys(query.f).length))

  function moveColumn(id: string, dir: -1 | 1) {
    const current = table.getAllLeafColumns().map((c) => c.id)
    const base = colOrder.length ? [...colOrder, ...current.filter((c) => !colOrder.includes(c))] : current
    const i = base.indexOf(id)
    const j = i + dir
    if (i < 0 || j < 0 || j >= base.length) return
    const next = [...base]
    ;[next[i], next[j]] = [next[j], next[i]]
    setColOrder(next)
  }

  // Kéo thả tiêu đề cột để đổi thứ tự (SPEC §4.5) — HTML5 drag & drop; cột cố định (chọn / ID / tiêu đề) không kéo được
  const FIXED = new Set(['select', 'number', 'title'])
  const [dragCol, setDragCol] = useState<string | null>(null)
  const [overCol, setOverCol] = useState<string | null>(null)
  function dropColumn(from: string, to: string) {
    if (from === to || FIXED.has(to)) return
    const current = table.getAllLeafColumns().map((c) => c.id)
    const base = colOrder.length ? [...colOrder, ...current.filter((c) => !colOrder.includes(c))] : current
    const next = base.filter((c) => c !== from)
    next.splice(next.indexOf(to) + (base.indexOf(from) < base.indexOf(to) ? 1 : 0), 0, from)
    setColOrder(next)
  }

  async function bulk(body: { statusId?: string; assigneeId?: string | null }) {
    try {
      const r = await api<{ updated: number }>(`/api/projects/${projectKey}/issues/bulk`, {
        method: 'PATCH',
        body: { numbers: selectedNumbers, ...body },
      })
      toast.success(tIssues('bulkDone', { count: r.updated }))
      setSelection({})
      router.refresh()
    } catch (e) {
      toast.error(errorMessage(e, tAll))
    }
  }

  return (
    <div className="mx-auto grid w-full max-w-[1600px] gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-xl font-semibold tracking-tight">{tIssues('backToList')}</h1>
        <div className="flex flex-wrap gap-2">
          {isOwner && !readOnly && (
            <Button variant="outline" size="sm" asChild>
              <Link href={`/p/${projectKey}/import`}>
                <FileUpIcon /> {t('import')}
              </Link>
            </Button>
          )}
          <ExportMenu projectKey={projectKey} fields={activeFields} />
          {!readOnly && (
            <LogBugDialog
              projectKey={projectKey}
              members={data.members}
              currentUserId={currentUserId}
              onCreated={(n) => update({ issue: String(n) }, { keepPage: true })}
            />
          )}
        </div>
      </div>

      <ListToolbar fields={data.fields} statuses={data.statuses} members={data.members} />

      {selectedNumbers.length > 0 && (
        <div className="flex flex-wrap items-center gap-2 rounded-md border bg-muted/50 px-3 py-2 text-sm" role="region" aria-label={tIssues('selected', { count: selectedNumbers.length })}>
          <span className="font-medium">{tIssues('selected', { count: selectedNumbers.length })}</span>
          <StatusSelect
            size="sm"
            className="w-44"
            statuses={data.statuses}
            value={undefined}
            placeholder={tIssues('changeStatus')}
            ariaLabel={tIssues('changeStatus')}
            onChange={(statusId) => bulk({ statusId })}
          />
          <MemberSelect
            value={undefined}
            members={data.members}
            placeholder={tIssues('changeAssignee')}
            className="h-7 w-44 sm:w-44"
            onChange={(v) => bulk({ assigneeId: v ?? null })}
          />
          <Button variant="ghost" size="sm" onClick={() => setSelection({})}>
            {tIssues('clearSelection')}
          </Button>
        </div>
      )}

      {outOfRange ? (
        <EmptyState icon={<SearchXIcon className="size-10 text-muted-foreground" />} title={t('noResultsTitle')} description={t('page', { page: data.page, pages })}>
          <Button variant="outline" onClick={() => update({ page: null }, { keepPage: true })}>
            {t('firstPage')}
          </Button>
        </EmptyState>
      ) : data.total === 0 ? (
        hasFilters ? (
          <EmptyState icon={<SearchXIcon className="size-10 text-muted-foreground" />} title={t('noResultsTitle')} description={t('noResultsDescription')}>
            <Button variant="outline" onClick={() => router.replace(`/p/${projectKey}`)}>
              {t('clearFilters')}
            </Button>
          </EmptyState>
        ) : (
          <EmptyState icon={<InboxIcon className="size-10 text-muted-foreground" />} title={t('emptyTitle')} description={t('emptyDescription')}>
            {!readOnly && (
              <Button asChild>
                <Link href={`/p/${projectKey}/new`}>
                  <PlusIcon /> {tIssues('logBug')}
                </Link>
              </Button>
            )}
            {isOwner && !readOnly && (
              <Button variant="outline" asChild>
                <Link href={`/p/${projectKey}/import`}>
                  <FileUpIcon /> {t('import')}
                </Link>
              </Button>
            )}
          </EmptyState>
        )
      ) : (
        <>
          <div className="flex items-center justify-between gap-2 text-sm text-muted-foreground">
            <span>
              {t('total', { count: data.total })}
              {pending && <span className="ml-2 animate-pulse">{t('loading')}</span>}
            </span>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="ghost" size="sm">
                  <Columns3Icon /> {t('columns')}
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="max-h-96 w-64 overflow-y-auto">
                <DropdownMenuLabel>{t('showColumns')}</DropdownMenuLabel>
                {table
                  .getAllLeafColumns()
                  .filter((c) => c.getCanHide())
                  .map((c) => (
                    <div key={c.id} className="flex items-center">
                      <DropdownMenuCheckboxItem
                        className="flex-1"
                        checked={c.getIsVisible()}
                        onCheckedChange={(v) => c.toggleVisibility(!!v)}
                        onSelect={(e) => e.preventDefault()}
                      >
                        {columnLabel(c.id, activeFields, tIssues)}
                      </DropdownMenuCheckboxItem>
                      <Button variant="ghost" size="icon-xs" aria-label={t('moveLeft')} onClick={() => moveColumn(c.id, -1)}>
                        <ChevronLeftIcon />
                      </Button>
                      <Button variant="ghost" size="icon-xs" aria-label={t('moveRight')} onClick={() => moveColumn(c.id, 1)}>
                        <ChevronRightIcon />
                      </Button>
                    </div>
                  ))}
                <DropdownMenuSeparator />
                <DropdownMenuItem
                  onSelect={() => {
                    setVisibility({})
                    setColOrder([])
                    setSizing({})
                  }}
                >
                  {t('resetColumns')}
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>

          {/* Ẩn (giữ chỗ) tới khi đọc xong tuỳ chọn cột từ localStorage — tránh chớp bố cục mặc định (QA #22) */}
          <div className={cn('overflow-x-auto rounded-lg border bg-card', !prefsLoaded && 'invisible')}>
            <table className="w-full table-fixed border-collapse text-sm" style={{ minWidth: table.getTotalSize() }}>
              <thead className="bg-muted/50 text-xs text-muted-foreground">
                {table.getHeaderGroups().map((hg) => (
                  <tr key={hg.id}>
                    {hg.headers.map((h) => (
                      <th
                        key={h.id}
                        className={cn(
                          'relative border-b px-2 py-2 text-left',
                          !FIXED.has(h.column.id) && 'cursor-grab active:cursor-grabbing',
                          overCol === h.column.id && dragCol && dragCol !== h.column.id && 'bg-primary/10',
                          dragCol === h.column.id && 'opacity-50',
                        )}
                        style={{ width: h.getSize() }}
                        scope="col"
                        data-col={h.column.id}
                        draggable={!FIXED.has(h.column.id) && !h.column.getIsResizing()}
                        onDragStart={(e) => {
                          setDragCol(h.column.id)
                          e.dataTransfer.effectAllowed = 'move'
                          e.dataTransfer.setData('text/plain', h.column.id)
                        }}
                        onDragOver={(e) => {
                          if (!dragCol || FIXED.has(h.column.id)) return
                          e.preventDefault()
                          setOverCol(h.column.id)
                        }}
                        onDragLeave={() => setOverCol((c) => (c === h.column.id ? null : c))}
                        onDrop={(e) => {
                          e.preventDefault()
                          const from = e.dataTransfer.getData('text/plain') || dragCol
                          if (from) dropColumn(from, h.column.id)
                          setDragCol(null)
                          setOverCol(null)
                        }}
                        onDragEnd={() => {
                          setDragCol(null)
                          setOverCol(null)
                        }}
                      >
                        <table.FlexRender header={h} />
                        {h.column.getCanResize() && (
                          <div
                            role="separator"
                            aria-orientation="vertical"
                            onMouseDown={h.getResizeHandler()}
                            onTouchStart={h.getResizeHandler()}
                            onDoubleClick={() => h.column.resetSize()}
                            className={cn(
                              'absolute top-0 right-0 h-full w-1.5 cursor-col-resize touch-none select-none hover:bg-primary/40',
                              h.column.getIsResizing() && 'bg-primary/60',
                            )}
                          />
                        )}
                      </th>
                    ))}
                  </tr>
                ))}
              </thead>
              <tbody>
                {table.getRowModel().rows.map((row) => (
                  <tr
                    key={row.id}
                    data-state={row.getIsSelected() ? 'selected' : undefined}
                    className={cn(
                      'cursor-pointer border-b last:border-b-0 hover:bg-accent/40 data-[state=selected]:bg-accent/60',
                      panelNumber === row.original.number && 'bg-accent/60',
                    )}
                    onClick={() => update({ issue: String(row.original.number) }, { keepPage: true })}
                  >
                    {row.getVisibleCells().map((cell) => (
                      <td key={cell.id} className="overflow-hidden px-2 py-1.5 align-middle" style={{ width: cell.column.getSize() }}>
                        <table.FlexRender cell={cell} />
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {pages > 1 && (
            <nav className="flex items-center justify-end gap-2 text-sm" aria-label={t('page', { page: data.page, pages })}>
              <Button variant="outline" size="sm" disabled={data.page <= 1} onClick={() => update({ page: data.page - 1 > 1 ? String(data.page - 1) : null }, { keepPage: true })}>
                <ChevronLeftIcon /> {t('prev')}
              </Button>
              <span>{t('page', { page: data.page, pages })}</span>
              <Button variant="outline" size="sm" disabled={data.page >= pages} onClick={() => update({ page: String(data.page + 1) }, { keepPage: true })}>
                {t('next')} <ChevronRightIcon />
              </Button>
            </nav>
          )}
        </>
      )}

      <IssuePanel
        projectKey={projectKey}
        number={panelNumber}
        currentUserId={currentUserId}
        onClose={() => update({ issue: null }, { keepPage: true })}
        onChanged={() => router.refresh()}
      />
    </div>
  )
}

function columnLabel(id: string, fields: FieldLike[], t: (k: string) => string) {
  if (id === 'status') return t('status')
  if (id === 'assignee') return t('assignee')
  if (id === 'createdAt') return t('createdAt')
  if (id.startsWith('f.')) return fields.find((f) => f.key === id.slice(2))?.label ?? id
  return id
}

function EmptyState({
  icon,
  title,
  description,
  children,
}: {
  icon: React.ReactNode
  title: string
  description: string
  children?: React.ReactNode
}) {
  return (
    <div className="flex flex-col items-center gap-2 rounded-lg border border-dashed px-6 py-16 text-center">
      {icon}
      <h2 className="font-medium">{title}</h2>
      <p className="max-w-md text-sm text-muted-foreground">{description}</p>
      {children && <div className="mt-2 flex flex-wrap justify-center gap-2">{children}</div>}
    </div>
  )
}

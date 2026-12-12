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
  MoreHorizontalIcon,
  PlusIcon,
  SearchXIcon,
  XIcon,
  CircleDotIcon,
} from 'lucide-react'
import { ColorBadge } from '@/components/common/color-badge'
import { FieldDisplay } from '@/components/fields/field-display'
import { MemberSelect } from '@/components/fields/field-input'
import type { UploadedFile } from '@/components/fields/images-input'
import { StatusSelect } from '@/components/fields/status-select'
import { LazySelectCell } from './lazy-select-cell'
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
import { ListToolbar, type QuickCounts } from './list-filters'
import { MemberAvatar } from '@/components/common/member-avatar'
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
  /** D59: issue GitHub đã liên kết */
  githubIssueNumber?: number | null
  githubIssueUrl?: string | null
  createdAt: string
  updatedAt: string
}

/** D59: icon nhỏ cạnh mã bug → mở issue GitHub (chỉ nhận link https://github.com/). */
function GithubMark({ item, label }: { item: ListItem; label: string }) {
  if (!item.githubIssueNumber || !item.githubIssueUrl || !/^https:\/\/github\.com\//.test(item.githubIssueUrl)) return null
  return (
    <a
      href={item.githubIssueUrl}
      target="_blank"
      rel="noopener noreferrer"
      onClick={(e) => e.stopPropagation()}
      title={label}
      aria-label={label}
      className="inline-flex items-center gap-0.5 rounded px-1 font-mono text-[11px] text-muted-foreground hover:bg-accent hover:text-foreground"
    >
      <CircleDotIcon className="size-3" aria-hidden />#{item.githubIssueNumber}
    </a>
  )
}

type ListData = {
  fields: (FieldLike & { id: string; archivedAt: string | null })[]
  statuses: StatusLike[]
  members: MemberLike[]
  total: number
  quick?: QuickCounts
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

// Kiểu nút Select khi đang mở trong ô bảng (giống LazySelectCell để không nhảy giao diện)
/** Giữ tham chiếu cũ khi giá trị mới có cùng nội dung (so JSON) — dữ liệu nhỏ: trường, trạng thái, thành viên. */
function useStable<T>(value: T): T {
  const [state, setState] = useState({ seen: value, kept: value })
  if (state.seen !== value) {
    const kept = JSON.stringify(state.kept) === JSON.stringify(value) ? state.kept : value
    setState({ seen: value, kept })
    return kept
  }
  return state.kept
}

const INLINE_TRIGGER =
  'h-7 w-full border-transparent bg-transparent px-1.5 text-[13px] shadow-none hover:bg-muted focus-visible:bg-muted dark:bg-transparent dark:hover:bg-muted [&>svg:last-child]:opacity-0 hover:[&>svg:last-child]:opacity-100 focus-visible:[&>svg:last-child]:opacity-100 data-[state=open]:[&>svg:last-child]:opacity-100'

export function IssueList({
  projectKey,
  isOwner,
  readOnly,
  currentUserId,
  query,
  data,
  pinned,
}: {
  projectKey: string
  projectName: string
  isOwner: boolean
  readOnly: boolean
  currentUserId: string
  query: ListIssuesQuery
  data: ListData
  /** Bài ghim (server component) — đặt dưới tiêu đề trang. */
  pinned?: React.ReactNode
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

  // D62: router.refresh() trả mảng mới dù nội dung không đổi → giữ tham chiếu cũ để `columns` không tạo lại
  // (tạo lại = TanStack gắn lại mọi ô của bảng: chậm và mất focus sau khi sửa nhanh)
  const fields = useStable(data.fields)
  const statuses = useStable(data.statuses)
  const members = useStable(data.members)
  const files = useStable(data.files)
  const activeFields = useMemo(() => fields.filter((f) => !f.archivedAt), [fields])
  const statusById = useMemo(() => new Map(statuses.map((s) => [s.id, s])), [statuses])
  const memberById = useMemo(() => new Map(members.map((m) => [m.id, m])), [members])

  const sort = query.sort ?? 'number'
  const order = query.order ?? 'desc'

  // D62: không phụ thuộc `items` — nếu đổi theo items, `columns` tạo lại sau mỗi lần sửa và TanStack gắn lại
  // TOÀN BỘ ô của bảng (mỗi hàm cell là một component) → chậm + mất focus.
  const patchIssue = useCallback(
    async (item: ListItem, body: Record<string, unknown>, optimistic: Partial<ListItem>) => {
      setItems((all) => all.map((i) => (i.id === item.id ? { ...i, ...optimistic, values: { ...i.values, ...(optimistic.values ?? {}) } } : i)))
      try {
        await api(`/api/projects/${projectKey}/issues/${item.number}`, { method: 'PATCH', body })
        router.refresh()
      } catch (e) {
        setItems((all) => all.map((i) => (i.id === item.id ? item : i))) // hoàn tác đúng dòng này
        toast.error(errorMessage(e, tAll))
      }
    },
    [projectKey, router, tAll],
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
        size: 40,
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
        size: 124,
        enableHiding: false,
        header: () => <SortHeader id="number" label={tAll('export.colId')} />,
        cell: ({ row }) => (
          <span className="flex items-center gap-1 whitespace-nowrap">
            <Link
              href={`/p/${projectKey}/${row.original.number}`}
              className="font-mono text-xs text-muted-foreground hover:text-foreground hover:underline"
              onClick={(e) => e.stopPropagation()}
            >
              {row.original.code}
            </Link>
            <GithubMark item={row.original} label={tAll('github.openIssue', { number: row.original.githubIssueNumber ?? 0 })} />
          </span>
        ),
      }),
      col.accessor('title', {
        id: 'title',
        size: 400,
        enableHiding: false,
        header: () => <SortHeader id="title" label={tIssues('title')} />,
        cell: ({ row }) => <TruncatedTitle text={row.original.title} />,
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
              <LazySelectCell
                ariaLabel={`${tIssues('status')} ${row.original.code}`}
                display={s ? <ColorBadge color={s.color}>{s.name}</ColorBadge> : null}
              >
                {(lazy) => (
                  <StatusSelect
                    {...lazy}
                    size="sm"
                    className={INLINE_TRIGGER}
                    statuses={statuses}
                    value={row.original.statusId}
                    ariaLabel={`${tIssues('status')} ${row.original.code}`}
                    onChange={(statusId) => patchIssue(row.original, { statusId }, { statusId })}
                  />
                )}
              </LazySelectCell>
            </div>
          )
        },
      }),
      col.accessor('assigneeId', {
        id: 'assignee',
        size: 160,
        header: () => <SortHeader id="assignee" label={tIssues('assignee')} />,
        cell: ({ row }) => {
          const m = row.original.assigneeId ? memberById.get(row.original.assigneeId) : undefined
          if (readOnly) {
            return m ? (
              <span className="flex min-w-0 items-center gap-1.5">
                <MemberAvatar id={m.id} name={m.name} image={m.image} />
                <span className="truncate">{m.name}</span>
              </span>
            ) : (
              <Dash />
            )
          }
          return (
            <div onClick={(e) => e.stopPropagation()}>
              <LazySelectCell
                ariaLabel={`${tIssues('assignee')} ${row.original.code}`}
                display={
                  m ? (
                    <>
                      <MemberAvatar id={m.id} name={m.name} image={m.image} />
                      <span className="truncate">{m.former ? tAll('common.formerMember', { name: m.name }) : m.name}</span>
                    </>
                  ) : (
                    <>
                      <span aria-hidden className="size-5 shrink-0 rounded-full border border-dashed border-muted-foreground/50" />
                      <span className="text-muted-foreground">{tIssues('unassigned')}</span>
                    </>
                  )
                }
              >
                {(lazy) => (
                  <MemberSelect
                    {...lazy}
                    value={row.original.assigneeId}
                    members={members}
                    placeholder={tIssues('unassigned')}
                    className={`${INLINE_TRIGGER} sm:w-full`}
                    avatars
                    ariaLabel={`${tIssues('assignee')} ${row.original.code}`}
                    onChange={(v) => patchIssue(row.original, { assigneeId: v ?? null }, { assigneeId: v ?? null })}
                  />
                )}
              </LazySelectCell>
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
                    <LazySelectCell
                      ariaLabel={`${f.label} ${row.original.code}`}
                      display={cur ? <ColorBadge color={cur.color}>{cur.value}</ColorBadge> : null}
                    >
                      {(lazy) => (
                        <Select
                          defaultOpen={lazy.defaultOpen}
                          onOpenChange={lazy.onOpenChange}
                          value={cur?.value ?? NONE}
                          onValueChange={(nv) => {
                            const val = nv === NONE ? '' : nv
                            void patchIssue(row.original, { values: { [f.key]: val } }, { values: { [f.key]: val || undefined } })
                          }}
                        >
                          <SelectTrigger
                            size="sm"
                            aria-label={`${f.label} ${row.original.code}`}
                            className={INLINE_TRIGGER}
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
                      )}
                    </LazySelectCell>
                  </div>
                )
              }
              if (fieldDef(f.type).isEmpty(v)) return <Dash />
              return <FieldDisplay field={f} value={v} members={members} files={files} compact />
            },
          }),
        ),
      col.accessor('createdAt', {
        id: 'createdAt',
        size: 120,
        header: () => <SortHeader id="createdAt" label={tIssues('createdAt')} />,
        cell: ({ row }) => (
          <span className="text-xs text-muted-foreground tabular-nums" title={format.dateTime(new Date(row.original.createdAt), 'dateTime')}>
            {format.dateTime(new Date(row.original.createdAt), 'date')}
          </span>
        ),
      }),
    ])
    return cols
  }, [activeFields, members, statuses, files, statusById, memberById, readOnly, projectKey, patchIssue, SortHeader, t, tIssues, tAll, format])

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

  // D56: cột dính bên trái (chọn / ID / tiêu đề) — tính offset theo độ rộng thật của cột
  const STICKY = ['select', 'number', 'title']
  const leftOf = (id: string) => {
    let x = 0
    for (const c of STICKY) {
      if (c === id) return x
      x += table.getColumn(c)?.getSize() ?? 0
    }
    return 0
  }
  const stickyStyle = (id: string): React.CSSProperties | undefined => (STICKY.includes(id) ? { left: leftOf(id) } : undefined)
  const hideable = table.getAllLeafColumns().filter((c) => c.getCanHide())
  const visibleCount = hideable.filter((c) => c.getIsVisible()).length
  const from = (data.page - 1) * data.pageSize + 1
  const to = Math.min(data.total, data.page * data.pageSize)
  const goPage = (p: number) => update({ page: p > 1 ? String(p) : null }, { keepPage: true })

  return (
    <div className={cn('mx-auto grid w-full max-w-[1600px] gap-3', selectedNumbers.length > 0 && 'pb-16')}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex min-w-0 items-baseline gap-2">
          <h1 className="text-xl font-semibold tracking-tight">{tIssues('backToList')}</h1>
          <span className="rounded-md bg-muted px-1.5 py-0.5 text-xs text-muted-foreground tabular-nums">
            {t('total', { count: data.total })}
            {pending && <span className="ml-1 animate-pulse">…</span>}
          </span>
        </div>
        <div className="flex items-center gap-2">
          {data.total > 0 && !outOfRange && (
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="ghost" size="sm" className="hidden md:inline-flex">
                  <Columns3Icon /> {t('columns')}
                  <span className="text-xs text-muted-foreground tabular-nums">{t('columnsCount', { visible: visibleCount, total: hideable.length })}</span>
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="max-h-96 w-64 overflow-y-auto">
                <DropdownMenuLabel>{t('showColumns')}</DropdownMenuLabel>
                {hideable.map((c) => (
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
          )}
          <div className="hidden items-center gap-2 sm:flex">
            {isOwner && !readOnly && (
              <Button variant="outline" size="sm" asChild>
                <Link href={`/p/${projectKey}/import`}>
                  <FileUpIcon /> {t('import')}
                </Link>
              </Button>
            )}
            <ExportMenu projectKey={projectKey} fields={activeFields} />
          </div>
          {/* Mobile: Import / Export gộp vào một menu */}
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="outline" size="icon-sm" className="sm:hidden" aria-label={t('export')}>
                <MoreHorizontalIcon />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              {isOwner && !readOnly && (
                <DropdownMenuItem asChild>
                  <Link href={`/p/${projectKey}/import`}>
                    <FileUpIcon /> {t('import')}
                  </Link>
                </DropdownMenuItem>
              )}
              <DropdownMenuItem asChild>
                <a href={`/api/projects/${projectKey}/export?format=xlsx`} download>
                  {t('exportXlsx')}
                </a>
              </DropdownMenuItem>
              <DropdownMenuItem asChild>
                <a href={`/api/projects/${projectKey}/export?format=csv`} download>
                  {t('exportCsv')}
                </a>
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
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

      {pinned}

      <ListToolbar fields={data.fields} statuses={data.statuses} members={data.members} quick={data.quick} projectKey={projectKey} />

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
          {/* Desktop / tablet: bảng. Ẩn (giữ chỗ) tới khi đọc xong tuỳ chọn cột từ localStorage — tránh chớp bố cục (QA #22) */}
          <div
            className={cn(
              'hidden max-h-[calc(100dvh-15rem)] min-h-64 overflow-auto rounded-lg border bg-card md:block',
              !prefsLoaded && 'invisible',
              pending && 'opacity-70 transition-opacity',
            )}
          >
            <table className="w-full table-fixed border-separate border-spacing-0 text-[13px]" style={{ minWidth: table.getTotalSize() }}>
              <thead className="sticky top-0 z-20 text-xs text-muted-foreground">
                {table.getHeaderGroups().map((hg) => (
                  <tr key={hg.id}>
                    {hg.headers.map((h) => {
                      const sticky = STICKY.includes(h.column.id)
                      return (
                        <th
                          key={h.id}
                          className={cn(
                            'relative h-8 border-b bg-muted px-2 text-left font-medium',
                            sticky && 'sticky z-10',
                            h.column.id === 'title' && 'border-r',
                            !FIXED.has(h.column.id) && 'cursor-grab active:cursor-grabbing',
                            overCol === h.column.id && dragCol && dragCol !== h.column.id && 'bg-accent',
                            dragCol === h.column.id && 'opacity-50',
                          )}
                          style={{ width: h.getSize(), ...stickyStyle(h.column.id) }}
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
                      )
                    })}
                  </tr>
                ))}
              </thead>
              <tbody>
                {table.getRowModel().rows.map((row) => {
                  const active = row.getIsSelected() || panelNumber === row.original.number
                  return (
                    <tr
                      key={row.id}
                      tabIndex={0}
                      data-state={row.getIsSelected() ? 'selected' : undefined}
                      aria-selected={active}
                      className="group/row cursor-pointer outline-none"
                      onClick={() => update({ issue: String(row.original.number) }, { keepPage: true })}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' && e.target === e.currentTarget) update({ issue: String(row.original.number) }, { keepPage: true })
                      }}
                    >
                      {row.getVisibleCells().map((cell) => {
                        const sticky = STICKY.includes(cell.column.id)
                        return (
                          <td
                            key={cell.id}
                            className={cn(
                              'h-[34px] overflow-hidden border-b px-2 py-0 align-middle group-last/row:border-b-0',
                              // nền đặc cho cột dính (không lộ chữ cột cuộn bên dưới)
                              active ? 'bg-accent' : 'bg-card group-hover/row:bg-muted',
                              'group-focus-visible/row:bg-muted group-focus-visible/row:shadow-[inset_0_1px_0_var(--ring),inset_0_-1px_0_var(--ring)]',
                              sticky && 'sticky z-[1]',
                              cell.column.id === 'title' && 'border-r',
                            )}
                            style={{ width: cell.column.getSize(), ...stickyStyle(cell.column.id) }}
                          >
                            <table.FlexRender cell={cell} />
                          </td>
                        )
                      })}
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>

          {/* Mobile: danh sách thẻ */}
          <ul className="grid gap-2 md:hidden" aria-label={t('cardsLabel')}>
            {items.map((i) => {
              const s = statusById.get(i.statusId)
              const m = i.assigneeId ? memberById.get(i.assigneeId) : undefined
              const extras = activeFields.filter((f) => f.type === 'SELECT' && f.showInList).slice(0, 2)
              return (
                <li key={i.id}>
                  <button
                    type="button"
                    onClick={() => update({ issue: String(i.number) }, { keepPage: true })}
                    className={cn(
                      'grid w-full gap-1.5 rounded-lg border bg-card p-3 text-left outline-none focus-visible:ring-2 focus-visible:ring-ring/50',
                      panelNumber === i.number && 'border-primary/40 bg-accent',
                    )}
                  >
                    <span className="flex items-center gap-2">
                      <span className="font-mono text-xs text-muted-foreground">{i.code}</span>
                      {i.githubIssueNumber && (
                        <span className="inline-flex items-center gap-0.5 font-mono text-[11px] text-muted-foreground">
                          <CircleDotIcon className="size-3" aria-hidden />#{i.githubIssueNumber}
                        </span>
                      )}
                      {s && <ColorBadge color={s.color}>{s.name}</ColorBadge>}
                      {extras.map((f) => {
                        const o = f.options.find((x) => x.value === i.values[f.key])
                        return o ? (
                          <ColorBadge key={f.key} color={o.color}>
                            {o.value}
                          </ColorBadge>
                        ) : null
                      })}
                      {m && <MemberAvatar id={m.id} name={m.name} image={m.image} className="ml-auto" />}
                    </span>
                    <span className="line-clamp-2 text-sm font-medium">{i.title}</span>
                    <span className="text-xs text-muted-foreground tabular-nums">{format.dateTime(new Date(i.createdAt), 'date')}</span>
                  </button>
                </li>
              )
            })}
          </ul>

          <nav className="flex flex-wrap items-center justify-between gap-2 text-[13px] text-muted-foreground" aria-label={t('page', { page: data.page, pages })}>
            <span className="flex items-center gap-2">
              <span className="tabular-nums">{t('rangeOf', { from, to, total: data.total })}</span>
              <span aria-hidden>·</span>
              <Select value={String(data.pageSize)} onValueChange={(v) => update({ pageSize: v === '50' ? null : v })}>
                <SelectTrigger size="sm" aria-label={t('pageSize')} className="h-7 border-transparent px-1.5 shadow-none hover:bg-muted dark:bg-transparent">
                  <SelectValue>{t('perPage', { count: data.pageSize })}</SelectValue>
                </SelectTrigger>
                <SelectContent>
                  {[25, 50, 100].map((n) => (
                    <SelectItem key={n} value={String(n)}>
                      {t('perPage', { count: n })}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </span>
            {pages > 1 && (
              <span className="flex items-center gap-1">
                <Button variant="ghost" size="icon-sm" disabled={data.page <= 1} aria-label={t('prev')} onClick={() => goPage(data.page - 1)}>
                  <ChevronLeftIcon />
                </Button>
                {pageList(data.page, pages).map((p, idx) =>
                  p === null ? (
                    <span key={`gap${idx}`} className="px-1">
                      …
                    </span>
                  ) : (
                    <Button
                      key={p}
                      variant={p === data.page ? 'outline' : 'ghost'}
                      size="icon-sm"
                      className="tabular-nums"
                      aria-label={t('goPage', { page: p })}
                      aria-current={p === data.page ? 'page' : undefined}
                      onClick={() => goPage(p)}
                    >
                      {p}
                    </Button>
                  ),
                )}
                <Button variant="ghost" size="icon-sm" disabled={data.page >= pages} aria-label={t('next')} onClick={() => goPage(data.page + 1)}>
                  <ChevronRightIcon />
                </Button>
              </span>
            )}
          </nav>
        </>
      )}

      {/* Chọn nhiều → thanh nổi ở đáy */}
      {selectedNumbers.length > 0 && (
        <div
          role="region"
          aria-label={tIssues('selected', { count: selectedNumbers.length })}
          className="fixed inset-x-3 bottom-[calc(1rem+env(safe-area-inset-bottom))] z-40 mx-auto flex max-w-fit flex-wrap items-center gap-2 rounded-xl border bg-popover px-3 py-2 text-sm shadow-lg"
        >
          <span className="font-medium tabular-nums">{tIssues('selected', { count: selectedNumbers.length })}</span>
          <span className="h-5 w-px bg-border" aria-hidden />
          <StatusSelect
            size="sm"
            className="w-40"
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
            avatars
            onChange={(v) => bulk({ assigneeId: v ?? null })}
          />
          <Button variant="ghost" size="icon-sm" aria-label={tIssues('clearSelection')} onClick={() => setSelection({})}>
            <XIcon />
          </Button>
        </div>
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

/** Số trang hiển thị: 1 … 4 5 6 … 20 (null = dấu …). */
function pageList(page: number, pages: number): (number | null)[] {
  if (pages <= 7) return Array.from({ length: pages }, (_, i) => i + 1)
  const set = new Set([1, pages, page - 1, page, page + 1].filter((p) => p >= 1 && p <= pages))
  const sorted = [...set].sort((a, b) => a - b)
  const out: (number | null)[] = []
  sorted.forEach((p, i) => {
    if (i && p - sorted[i - 1] > 1) out.push(null)
    out.push(p)
  })
  return out
}

function Dash() {
  const t = useTranslations('list')
  return (
    <span className="text-muted-foreground/60" aria-label={t('emptyCell')}>
      —
    </span>
  )
}

/** Tiêu đề cắt 1 dòng; chỉ gắn tooltip (title) khi chữ bị cắt thật. */
function TruncatedTitle({ text }: { text: string }) {
  const [cut, setCut] = useState(false)
  return (
    <span
      className="block truncate font-medium"
      title={cut ? text : undefined}
      onMouseEnter={(e) => setCut(e.currentTarget.scrollWidth > e.currentTarget.clientWidth)}
    >
      {text}
    </span>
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

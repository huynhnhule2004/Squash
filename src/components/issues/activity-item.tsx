'use client'

import { useFormatter, useTranslations } from 'next-intl'

export type ActivityRow = {
  id: string
  type: string
  data: Record<string, unknown>
  createdAt: string | Date
  actor: { id: string; name: string }
  /** D59: sự kiện từ GitHub (actor.name = tên GitHub) */
  fromGithub?: boolean
}

const str = (v: unknown) => (v === null || v === undefined || v === '' ? null : String(v))

/** Giá trị trường DATE trong lịch sử được lưu dạng text (dd/MM/yyyy hoặc YYYY-MM-DD) → ngày UTC để định dạng lại theo locale (D26/D38). */
function parseStoredDate(v: string | null): Date | null {
  if (!v) return null
  const vi = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(v)
  const iso = /^(\d{4})-(\d{2})-(\d{2})$/.exec(v)
  const [y, mo, d] = vi ? [vi[3], vi[2], vi[1]] : iso ? [iso[1], iso[2], iso[3]] : []
  if (!y) return null
  const date = new Date(Date.UTC(Number(y), Number(mo) - 1, Number(d)))
  return Number.isNaN(date.getTime()) ? null : date
}

/** Câu lịch sử dựng lúc render theo locale (skill i18n): "đổi Priority từ Low → High". */
export function ActivityItem({ a }: { a: ActivityRow }) {
  const t = useTranslations('activity')
  const format = useFormatter()
  const empty = t('empty')
  const fmtValue = (v: unknown) => {
    const s = str(v)
    if (a.type === 'FIELD_CHANGED' && a.data.type === 'DATE') {
      const d = parseStoredDate(s)
      if (d) return format.dateTime(d, 'date', { timeZone: 'UTC' })
    }
    return s
  }
  // IMAGES: hiện số tệp (formatText không có URL lúc ghi lịch sử)
  const isImages = a.type === 'FIELD_CHANGED' && a.data.type === 'IMAGES' && typeof a.data.toCount === 'number'
  const fileCount = (n: unknown) => (typeof n === 'number' && n > 0 ? t('files', { count: n }) : null)
  const from = (isImages ? fileCount(a.data.fromCount) : fmtValue(a.data.from)) ?? empty
  const to = (isImages ? fileCount(a.data.toCount) : fmtValue(a.data.to)) ?? empty
  let text: string
  switch (a.type) {
    case 'FIELD_CHANGED':
      text = t('FIELD_CHANGED', { actor: a.actor.name, field: str(a.data.label) ?? str(a.data.field) ?? '', from, to })
      break
    case 'STATUS_CHANGED':
      text = t('STATUS_CHANGED', { actor: a.actor.name, from, to })
      break
    case 'ASSIGNED':
      text = !a.data.to
        ? t('UNASSIGNED', { actor: a.actor.name, from })
        : !a.data.from
          ? t('ASSIGNED', { actor: a.actor.name, to })
          : t('REASSIGNED', { actor: a.actor.name, from, to })
      break
    case 'TITLE_CHANGED':
      text = t('TITLE_CHANGED', { actor: a.actor.name, from, to })
      break
    case 'GITHUB_LINKED':
      text = t('GITHUB_LINKED', { actor: a.actor.name, number: String(a.data.number ?? '') })
      break
    case 'GITHUB_SYNC_FAILED':
      text = t('GITHUB_SYNC_FAILED', { reason: str(a.data.reason) ?? '' })
      break
    case 'CREATED':
    case 'COMMENTED':
    case 'IMPORTED':
    case 'DELETED':
      text = t(a.type, { actor: a.actor.name })
      break
    default:
      text = a.type
  }
  const at = new Date(a.createdAt)
  return (
    <li className="relative flex gap-2 text-sm">
      <span className="absolute top-[7px] -left-4 size-[7px] rounded-full bg-muted-foreground/50 ring-2 ring-background" aria-hidden />
      <div className="min-w-0">
        <span className="break-words">{text}</span>{' '}
        {a.fromGithub && <span className="rounded border px-1 py-px text-[11px] text-muted-foreground">{t('viaGithub')}</span>}{' '}
        <time dateTime={at.toISOString()} title={format.dateTime(at, 'dateTime')} className="text-xs text-muted-foreground">
          · {format.relativeTime(at)}
        </time>
      </div>
    </li>
  )
}

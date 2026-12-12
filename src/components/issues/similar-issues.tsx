'use client'

// D48 — cảnh báo bug trùng khi đang gõ tiêu đề: debounce 400ms, chỉ gợi ý, không chặn lưu.
import { useTranslations } from 'next-intl'
import { useEffect, useState } from 'react'
import { ExternalLinkIcon, TriangleAlertIcon } from 'lucide-react'
import { ColorBadge } from '@/components/common/color-badge'
import { api } from '@/lib/client/api'

type Similar = { number: number; code: string; title: string; status: { name: string; color: string } }

const DEBOUNCE_MS = 400

export function SimilarIssues({ projectKey, title }: { projectKey: string; title: string }) {
  const t = useTranslations('issues')
  const [items, setItems] = useState<Similar[]>([])
  const q = title.trim()

  useEffect(() => {
    // lỗi mạng / quá ngắn → im lặng: đây chỉ là gợi ý, không được làm phiền việc log bug
    const ctrl = new AbortController()
    const timer = setTimeout(async () => {
      if (q.length < 6) {
        setItems([])
        return
      }
      try {
        const r = await api<{ items: Similar[] }>(
          `/api/projects/${projectKey}/issues/similar?title=${encodeURIComponent(q)}`,
          { signal: ctrl.signal },
        )
        setItems(r.items)
      } catch {
        if (!ctrl.signal.aborted) setItems([])
      }
    }, DEBOUNCE_MS)
    return () => {
      clearTimeout(timer)
      ctrl.abort()
    }
  }, [projectKey, q])

  if (!items.length) return null
  return (
    <div
      role="status"
      aria-live="polite"
      className="grid gap-2 rounded-lg border border-warning/60 bg-warning/15 p-3 text-sm"
    >
      <div className="flex items-center gap-1.5 font-medium text-warning-foreground dark:text-warning">
        <TriangleAlertIcon className="size-4" aria-hidden />
        {t('similarTitle', { count: items.length })}
      </div>
      <ul className="grid gap-1 rounded-md bg-background/80 p-1">
        {items.map((s) => (
          <li key={s.number}>
            <a
              href={`/p/${projectKey}/${s.number}`}
              target="_blank"
              rel="noopener noreferrer"
              className="group flex min-w-0 items-center gap-2 rounded px-2 py-1.5 hover:bg-muted"
            >
              <span className="shrink-0 font-mono text-xs text-muted-foreground">{s.code}</span>
              <span className="min-w-0 flex-1 truncate group-hover:underline">{s.title}</span>
              <ColorBadge color={s.status.color} className="shrink-0">
                {s.status.name}
              </ColorBadge>
              <span className="flex shrink-0 items-center gap-1 text-xs font-medium">
                {t('viewSimilar')}
                <ExternalLinkIcon className="size-3 text-muted-foreground" aria-hidden />
              </span>
            </a>
          </li>
        ))}
      </ul>
      <p className="text-xs text-muted-foreground">{t('similarHint')}</p>
    </div>
  )
}

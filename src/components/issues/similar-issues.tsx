'use client'

// D48 — cảnh báo bug trùng khi đang gõ tiêu đề: debounce 400ms, chỉ gợi ý, không chặn lưu.
import { useTranslations } from 'next-intl'
import { useEffect, useState } from 'react'
import { CopyIcon, ExternalLinkIcon } from 'lucide-react'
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
      className="grid gap-1.5 rounded-md border border-amber-300/70 bg-amber-50 p-2.5 text-sm dark:border-amber-500/40 dark:bg-amber-950/40"
    >
      <div className="flex items-center gap-1.5 font-medium text-amber-900 dark:text-amber-200">
        <CopyIcon className="size-4" aria-hidden />
        {t('similarTitle', { count: items.length })}
      </div>
      <ul className="grid gap-1">
        {items.map((s) => (
          <li key={s.number}>
            <a
              href={`/p/${projectKey}/${s.number}`}
              target="_blank"
              rel="noopener noreferrer"
              className="group flex min-w-0 items-center gap-2 rounded px-1 py-0.5 hover:bg-amber-100 dark:hover:bg-amber-900/40"
            >
              <span className="shrink-0 font-mono text-xs text-muted-foreground">{s.code}</span>
              <span className="min-w-0 flex-1 truncate group-hover:underline">{s.title}</span>
              <ColorBadge color={s.status.color} className="shrink-0">
                {s.status.name}
              </ColorBadge>
              <ExternalLinkIcon className="size-3 shrink-0 text-muted-foreground" aria-hidden />
            </a>
          </li>
        ))}
      </ul>
      <p className="text-xs text-muted-foreground">{t('similarHint')}</p>
    </div>
  )
}

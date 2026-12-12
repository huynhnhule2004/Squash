import type { CSSProperties } from 'react'
import { badgeVars } from '@/lib/color-badge'
import { cn } from '@/lib/utils'

// D56: ô vuông chữ cái của dự án — màu cố định theo key (cùng key → cùng màu trên mọi máy).
const PALETTE = ['#ea580c', '#dc2626', '#db2777', '#9333ea', '#4f46e5', '#2563eb', '#0891b2', '#059669', '#65a30d', '#ca8a04']

export function projectColor(key: string): string {
  let h = 0
  for (const ch of key) h = (h * 31 + ch.charCodeAt(0)) >>> 0
  return PALETTE[h % PALETTE.length]
}

export function ProjectAvatar({ name, projectKey, className }: { name: string; projectKey: string; className?: string }) {
  const letter = (name.trim()[0] ?? projectKey[0] ?? '?').toLocaleUpperCase('vi')
  return (
    <span
      aria-hidden
      style={badgeVars(projectColor(projectKey)) as CSSProperties}
      className={cn(
        'flex size-5 shrink-0 items-center justify-center rounded-[5px] border text-[11px] leading-none font-semibold',
        'border-[var(--b-bd)] bg-[var(--b-bg)] text-[var(--b-fg)] dark:border-[var(--b-bd-d)] dark:bg-[var(--b-bg-d)] dark:text-[var(--b-fg-d)]',
        className,
      )}
    >
      {letter}
    </span>
  )
}

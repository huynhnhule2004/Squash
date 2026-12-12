import type { CSSProperties } from 'react'
import { badgeVars } from '@/lib/color-badge'
import { cn } from '@/lib/utils'

/** Badge viên thuốc + chấm màu (D56): chữ / nền / viền tính từ màu người dùng để đọc được ở cả sáng và tối. */
export function ColorBadge({
  color,
  children,
  className,
  title,
}: {
  color: string
  children: React.ReactNode
  className?: string
  title?: string
}) {
  return (
    <span
      title={title}
      style={badgeVars(color) as CSSProperties}
      className={cn(
        'inline-flex h-5 max-w-full items-center gap-1.5 rounded-full border px-2 text-xs font-medium whitespace-nowrap',
        'border-[var(--b-bd)] bg-[var(--b-bg)] text-[var(--b-fg)]',
        'dark:border-[var(--b-bd-d)] dark:bg-[var(--b-bg-d)] dark:text-[var(--b-fg-d)]',
        className,
      )}
    >
      <span className="size-1.5 shrink-0 rounded-full bg-[var(--b-dot)] dark:bg-[var(--b-dot-d)]" aria-hidden />
      <span className="truncate">{children}</span>
    </span>
  )
}

export function ColorDot({ color, className }: { color: string; className?: string }) {
  return (
    <span
      className={cn('inline-block size-2.5 shrink-0 rounded-full bg-[var(--b-dot)] dark:bg-[var(--b-dot-d)]', className)}
      style={badgeVars(color) as CSSProperties}
      aria-hidden
    />
  )
}

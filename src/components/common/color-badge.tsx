import { cn } from '@/lib/utils'

/** Badge nền nhạt + chấm màu: đọc được ở cả light và dark (skill ui-screen). Màu là dữ liệu người dùng. */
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
      className={cn(
        'inline-flex max-w-full items-center gap-1.5 rounded-md border px-1.5 py-0.5 text-xs font-medium whitespace-nowrap',
        className,
      )}
      style={{ backgroundColor: `${color}1f`, borderColor: `${color}55` }}
    >
      <span className="size-2 shrink-0 rounded-full" style={{ backgroundColor: color }} aria-hidden />
      <span className="truncate text-foreground">{children}</span>
    </span>
  )
}

export function ColorDot({ color, className }: { color: string; className?: string }) {
  return <span className={cn('inline-block size-2.5 shrink-0 rounded-full', className)} style={{ backgroundColor: color }} aria-hidden />
}

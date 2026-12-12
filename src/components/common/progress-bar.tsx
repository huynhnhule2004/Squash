import { cn } from '@/lib/utils'

/** Thanh tiến trình (D57). `indeterminate` = chưa đếm được → vệt chạy qua lại. */
export function ProgressBar({
  value,
  indeterminate,
  label,
  className,
  tone = 'default',
}: {
  value: number
  indeterminate?: boolean
  label: string
  className?: string
  tone?: 'default' | 'success' | 'error'
}) {
  const v = Math.max(0, Math.min(100, Math.round(value)))
  return (
    <div
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={indeterminate ? undefined : v}
      className={cn('relative h-2 w-full overflow-hidden rounded-full bg-muted', className)}
    >
      {indeterminate ? (
        <div className="absolute inset-y-0 w-1/3 animate-[squash-indeterminate_1.2s_ease-in-out_infinite] rounded-full bg-primary" />
      ) : (
        <div
          className={cn(
            'h-full rounded-full transition-[width] duration-500 ease-out',
            tone === 'success' ? 'bg-green-600' : tone === 'error' ? 'bg-destructive' : 'bg-primary',
          )}
          style={{ width: `${Math.max(v, v > 0 ? 2 : 0)}%` }}
        />
      )}
    </div>
  )
}

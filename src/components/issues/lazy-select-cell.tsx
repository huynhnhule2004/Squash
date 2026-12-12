'use client'

// Ô sửa nhanh trong bảng bug (trạng thái / người được giao / SELECT) — tăng tốc danh sách (D62).
// Radix Select render toàn bộ danh sách lựa chọn (vào fragment ẩn) ngay cả khi đóng → 50 dòng × vài cột
// = hàng nghìn phần tử thừa. Ô này chỉ vẽ nút nhẹ trông giống hệt; bấm (chuột / Enter / Space) mới gắn
// Select thật và mở ngay, đóng lại thì trả về nút nhẹ và giữ focus.
import { useEffect, useRef, useState } from 'react'
import { ChevronDownIcon } from 'lucide-react'
import { cn } from '@/lib/utils'

// Sửa xong → bảng làm mới (router.refresh) và TanStack có thể gắn lại cả ô → mất focus.
// Ghi nhớ ô vừa đóng (theo aria-label, duy nhất trong bảng) vài giây để ô gắn lại tự lấy lại focus.
const pending = {
  label: null as string | null,
  until: 0,
  set(label: string) {
    this.label = label
    this.until = Date.now() + 3000
  },
  clear(label: string) {
    if (this.label === label) this.label = null
  },
  wants(label: string) {
    return this.label === label && this.until > Date.now()
  },
}

export type LazySelectProps = { defaultOpen: true; onOpenChange: (open: boolean) => void }

export function LazySelectCell({
  display,
  ariaLabel,
  className,
  children,
}: {
  /** Nội dung đang chọn (badge / avatar + tên) */
  display: React.ReactNode
  ariaLabel: string
  className?: string
  /** Select thật, nhận defaultOpen + onOpenChange */
  children: (p: LazySelectProps) => React.ReactNode
}) {
  // idle → active (Select thật đang mở) → closed (vừa đóng: trả focus về nút nhẹ) → idle
  const [mode, setMode] = useState<'idle' | 'active' | 'closed'>('idle')
  const btnRef = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    if (mode === 'active') return
    if (mode !== 'closed' && !pending.wants(ariaLabel)) return
    // Radix giữ focus trong danh sách tới khi nó gỡ xong (hiệu ứng đóng) rồi thả về <body> vì nút cũ đã mất
    // → chờ danh sách biến mất rồi mới lấy lại focus; chỉ lấy khi focus đang "trôi" (body / trong danh sách)
    let tries = 0
    const id = setInterval(() => {
      const btn = btnRef.current
      const a = document.activeElement
      const floating = !a || a === document.body || !!a.closest('[data-slot=select-content]')
      if (!btn || !pending.wants(ariaLabel) || ++tries > 40 || (!floating && a !== btn)) return clearInterval(id)
      if (document.querySelector('[data-slot=select-content]')) return
      // không xoá cờ: bảng làm mới có thể gắn lại ô thêm lần nữa → ô mới cũng lấy lại focus (cờ tự hết hạn sau 3s)
      btn.focus()
      clearInterval(id)
    }, 50)
    return () => clearInterval(id)
  }, [mode, ariaLabel])

  if (mode === 'active')
    return children({
      defaultOpen: true,
      // chờ Radix chạy xong việc đóng rồi mới gỡ Select
      onOpenChange: (o) => {
        if (o) return
        pending.set(ariaLabel)
        setTimeout(() => setMode('closed'), 0)
      },
    })

  return (
    <button
      ref={btnRef}
      type="button"
      aria-label={ariaLabel}
      aria-haspopup="listbox"
      data-slot="lazy-select"
      onClick={() => setMode('active')}
      onBlur={(e) => {
        // người dùng tự chuyển sang chỗ khác → thôi giữ focus (blur do nút bị gỡ thì relatedTarget = null)
        if (e.relatedTarget) pending.clear(ariaLabel)
        if (mode === 'closed') setMode('idle')
      }}
      className={cn(
        'group/lazy flex h-7 w-full min-w-0 items-center justify-between gap-1.5 rounded-[min(var(--radius-md),10px)] border border-transparent px-1.5 text-left text-[13px] whitespace-nowrap outline-none select-none hover:bg-muted focus-visible:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50',
        className,
      )}
    >
      <span className="flex min-w-0 items-center gap-1.5 truncate">{display}</span>
      <ChevronDownIcon
        aria-hidden
        className="pointer-events-none size-4 shrink-0 text-muted-foreground opacity-0 group-hover/lazy:opacity-100 group-focus-visible/lazy:opacity-100"
      />
    </button>
  )
}

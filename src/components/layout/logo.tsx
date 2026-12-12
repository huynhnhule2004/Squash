import Link from 'next/link'
import { BugIcon } from 'lucide-react'

export function Logo({ compact = false }: { compact?: boolean }) {
  return (
    <Link href="/" className="flex items-center gap-2 rounded-md text-[15px] font-semibold tracking-tight focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none">
      <span className="flex size-7 items-center justify-center rounded-md bg-primary text-primary-foreground">
        <BugIcon className="size-4" />
      </span>
      <span className={compact ? 'sr-only sm:not-sr-only' : undefined}>Squash</span>
    </Link>
  )
}

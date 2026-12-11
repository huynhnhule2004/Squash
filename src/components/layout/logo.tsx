import Link from 'next/link'
import { BugIcon } from 'lucide-react'

export function Logo() {
  return (
    <Link href="/" className="flex items-center gap-2 font-semibold tracking-tight">
      <span className="flex size-7 items-center justify-center rounded-md bg-primary text-primary-foreground">
        <BugIcon className="size-4" />
      </span>
      Squash
    </Link>
  )
}

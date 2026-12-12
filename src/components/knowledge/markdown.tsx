'use client'

import Link from 'next/link'
import { Fragment } from 'react'
import { parseMarkdown, type Inline } from '@/lib/markdown/parse'
import { useMentionMembers, withMentions } from './mention-textarea'

/** D50: dựng markdown tối giản thành React — không HTML thô. */
function InlineNodes({ nodes }: { nodes: Inline[] }) {
  const members = useMentionMembers()
  return (
    <>
      {nodes.map((n, i) => {
        switch (n.t) {
          case 'text':
            return <Fragment key={i}>{withMentions(n.v, members)}</Fragment>
          case 'br':
            return <br key={i} />
          case 'bold':
            return (
              <strong key={i} className="font-semibold">
                <InlineNodes nodes={n.c} />
              </strong>
            )
          case 'italic':
            return (
              <em key={i}>
                <InlineNodes nodes={n.c} />
              </em>
            )
          case 'code':
            return (
              <code key={i} className="rounded bg-muted px-1 py-0.5 font-mono text-[0.85em]">
                {n.v}
              </code>
            )
          case 'link':
            return (
              <a
                key={i}
                href={n.href}
                target="_blank"
                rel="noopener noreferrer"
                className="text-primary underline underline-offset-2 break-all"
              >
                {n.v}
              </a>
            )
          case 'bug':
            return (
              <Link key={i} href={`/p/${n.key}/${n.number}`} className="inline-flex items-center rounded border bg-muted px-1.5 font-mono text-[0.8em] leading-6 text-primary hover:border-primary/40">
                {n.v}
              </Link>
            )
        }
      })}
    </>
  )
}

export function Markdown({ source, projectKey }: { source: string; projectKey: string }) {
  const blocks = parseMarkdown(source, projectKey)
  return (
    <div className="grid gap-4 text-[15px] leading-7 break-words" data-testid="post-body">
      {blocks.map((b, i) =>
        b.t === 'p' ? (
          <p key={i}>
            <InlineNodes nodes={b.c} />
          </p>
        ) : b.t === 'ul' ? (
          <ul key={i} className="ml-5 list-disc space-y-1">
            {b.items.map((it, j) => (
              <li key={j}>
                <InlineNodes nodes={it} />
              </li>
            ))}
          </ul>
        ) : (
          <ol key={i} className="ml-5 list-decimal space-y-1">
            {b.items.map((it, j) => (
              <li key={j}>
                <InlineNodes nodes={it} />
              </li>
            ))}
          </ol>
        ),
      )}
    </div>
  )
}

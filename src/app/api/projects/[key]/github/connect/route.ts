import { NextResponse } from 'next/server'
import { handler } from '@/lib/api'
import { githubCallbackUrl } from '@/lib/github/urls'
import * as github from '@/lib/services/github'
import { githubConnectQuery } from '@/lib/validators/github'

type P = { key: string }

/** D59 — GET ?mode=install|pick → chuyển sang GitHub (cài app / xác minh bản cài có sẵn). Chỉ Owner. */
export const GET = handler<P>(async ({ req, user, params, searchParams }) => {
  const { mode } = githubConnectQuery.parse(searchParams)
  const url = await github.githubConnectUrl(user, params.key, mode, githubCallbackUrl(req.nextUrl.origin))
  return NextResponse.redirect(url)
})

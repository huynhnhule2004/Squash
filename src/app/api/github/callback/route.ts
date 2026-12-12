import { NextResponse, type NextRequest } from 'next/server'
import { isAppError } from '@/lib/errors'
import { squashOrigin } from '@/lib/github/urls'
import * as github from '@/lib/services/github'
import { currentUser } from '@/lib/session'

/**
 * D59 — GitHub chuyển về sau khi cài app / cấp quyền OAuth (?code&state[&installation_id&setup_action]).
 * Luôn chuyển hướng về trang cài đặt GitHub của dự án (lỗi → ?error=<lý do>), không trả JSON.
 */
export async function GET(req: NextRequest) {
  const origin = squashOrigin(req.nextUrl.origin)
  const user = await currentUser()
  if (!user) return NextResponse.redirect(`${origin}/login`)
  const sp = req.nextUrl.searchParams
  const state = sp.get('state')
  const key = github.githubStateProjectKey(state)
  const back = (q: string) => NextResponse.redirect(key ? `${origin}/p/${key}/settings/github?${q}` : `${origin}/`)
  if (sp.get('error')) return back('error=denied')
  try {
    const r = await github.githubCallback(user, { state, code: sp.get('code') })
    const res = back(`verified=${r.count}`)
    res.cookies.set(github.GITHUB_ALLOWED_COOKIE, r.cookie, {
      httpOnly: true,
      sameSite: 'lax',
      secure: origin.startsWith('https://'),
      path: '/',
      maxAge: 600,
    })
    return res
  } catch (e) {
    if (!isAppError(e)) console.error('[github] callback lỗi:', e)
    const reason = isAppError(e) ? (typeof e.details?.reason === 'string' ? e.details.reason : e.code) : 'UNKNOWN'
    return back(`error=${encodeURIComponent(reason)}`)
  }
}

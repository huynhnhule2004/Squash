import { NextResponse } from 'next/server'
import { handler } from '@/lib/api'
import * as templates from '@/lib/services/templates'

type P = { key: string }

export const GET = handler<P>(async ({ user, params }) => {
  const t = await templates.exportTemplate(user, params.key)
  const key = params.key.toUpperCase().replace(/[^A-Z0-9]/g, '')
  return new NextResponse(JSON.stringify(t, null, 2), {
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Content-Disposition': `attachment; filename="${key}-template.json"`,
    },
  })
})

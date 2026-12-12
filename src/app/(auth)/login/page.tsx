import type { Metadata } from 'next'
import { getTranslations } from 'next-intl/server'
import { LoginForm } from '@/components/auth/auth-forms'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { googleEnabled } from '@/lib/auth'
import { passwordAuthEnabled } from '@/lib/services/users'

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('auth')
  return { title: t('loginTitle') }
}

// Lỗi OAuth Auth.js trả về qua ?error= → key i18n.
function oauthErrorKey(error: string | undefined, code?: string) {
  if (!error) return undefined
  if (error === 'AccessDenied') return 'auth.accessDenied'
  if (error === 'CredentialsSignin') return code === 'rate_limited' ? 'auth.tooManyAttempts' : 'auth.invalidCredentials'
  return 'auth.oauthError'
}

export default async function LoginPage({ searchParams }: PageProps<'/login'>) {
  const sp = await searchParams
  const callbackUrl = typeof sp.callbackUrl === 'string' ? sp.callbackUrl : undefined
  const error = typeof sp.error === 'string' ? sp.error : undefined
  const code = typeof sp.code === 'string' ? sp.code : undefined
  const t = await getTranslations('auth')

  return (
    <Card className="border-0 bg-transparent shadow-none ring-0 sm:border sm:bg-card sm:shadow-sm sm:ring-1">
      <CardHeader className="px-0 sm:px-6">
        <CardTitle className="text-2xl font-semibold tracking-tight">{t('loginTitle')}</CardTitle>
        <CardDescription>{t('loginSubtitle')}</CardDescription>
      </CardHeader>
      <CardContent className="px-0 sm:px-6">
        <LoginForm
          callbackUrl={callbackUrl}
          googleEnabled={googleEnabled()}
          passwordEnabled={passwordAuthEnabled()}
          oauthErrorKey={oauthErrorKey(error, code)}
        />
      </CardContent>
    </Card>
  )
}

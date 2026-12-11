import { cookies, headers } from 'next/headers'
import { getRequestConfig } from 'next-intl/server'
import { getUserLocale } from './locale'
import { LOCALE_COOKIE, defaultLocale, isLocale, localeFromAcceptLanguage, type Locale } from './config'

// D21: User.locale → cookie NEXT_LOCALE → Accept-Language → 'vi'.
async function resolveLocale(): Promise<Locale> {
  const fromUser = await getUserLocale()
  if (fromUser) return fromUser
  const fromCookie = (await cookies()).get(LOCALE_COOKIE)?.value
  if (isLocale(fromCookie)) return fromCookie
  return localeFromAcceptLanguage((await headers()).get('accept-language')) ?? defaultLocale
}

export default getRequestConfig(async () => {
  const locale = await resolveLocale()
  return {
    locale,
    messages: (await import(`../../messages/${locale}.json`)).default,
    timeZone: 'Asia/Ho_Chi_Minh',
    // mốc "bây giờ" chung cho relativeTime ở server + client (tránh lệch hydration)
    now: new Date(),
    // D26: vi → dd/MM/yyyy, en → MMM d, yyyy (dùng format.dateTime(d, 'date') / 'dateTime')
    formats: {
      dateTime:
        locale === 'en'
          ? {
              date: { month: 'short', day: 'numeric', year: 'numeric' },
              dateTime: { month: 'short', day: 'numeric', year: 'numeric', hour: '2-digit', minute: '2-digit' },
            }
          : {
              date: { day: '2-digit', month: '2-digit', year: 'numeric' },
              dateTime: { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' },
            },
    },
  }
})

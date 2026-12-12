// D59: URL gốc của Squash cho callback GitHub — ưu tiên AUTH_URL (đứng sau proxy / đường hầm), không có thì origin của request.
export function squashOrigin(fallback: string): string {
  return (process.env.AUTH_URL || fallback).replace(/\/+$/, '')
}

export function githubCallbackUrl(fallback: string): string {
  return `${squashOrigin(fallback)}/api/github/callback`
}

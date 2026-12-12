// Lỗi nghiệp vụ có mã ổn định + key i18n (D25). Dịch ở tầng trả JSON / hiển thị.
const STATUS = {
  VALIDATION: 400,
  UNAUTHORIZED: 401,
  FORBIDDEN: 403,
  NOT_FOUND: 404,
  CONFLICT: 409,
  EMAIL_TAKEN: 409,
  KEY_TAKEN: 409,
  PROJECT_ARCHIVED: 409,
  LAST_OWNER: 409,
  STATUS_IN_USE: 409,
  STATUS_DEFAULT: 409,
  FIELD_HAS_DATA: 409,
  OPTION_IN_USE: 409,
  ALREADY_MEMBER: 409,
  PAYLOAD_TOO_LARGE: 413,
  UNSUPPORTED_MEDIA: 415,
  GITHUB_NOT_CONFIGURED: 409,
  GITHUB_NOT_CONNECTED: 409,
  GITHUB_ALREADY_LINKED: 409,
  GITHUB_FAILED: 502,
  IMPORT_RUNNING: 409,
  TOO_MANY_JOBS: 429,
  PASSWORD_CHANGE_REQUIRED: 403,
  INTERNAL: 500,
} as const

export type ErrorCode = keyof typeof STATUS

export type FieldErrors = Record<string, { key: string; params?: Record<string, string | number> }>

export class AppError extends Error {
  constructor(
    public readonly code: ErrorCode,
    public readonly messageKey: string,
    public readonly params?: Record<string, string | number>,
    public readonly fields?: FieldErrors,
    /** Dữ liệu thêm cho client (vd số bug đang dùng option) — không dịch. */
    public readonly details?: Record<string, unknown>,
  ) {
    super(messageKey)
    this.name = 'AppError'
  }

  get status() {
    return STATUS[this.code]
  }

  static notFound() {
    return new AppError('NOT_FOUND', 'errors.notFound')
  }
  static unauthorized() {
    return new AppError('UNAUTHORIZED', 'errors.unauthorized')
  }
  static forbidden() {
    return new AppError('FORBIDDEN', 'errors.forbidden')
  }
  static validation(fields: FieldErrors) {
    return new AppError('VALIDATION', 'errors.validation', undefined, fields)
  }
  static archived() {
    return new AppError('PROJECT_ARCHIVED', 'errors.projectArchived')
  }
}

export function isAppError(e: unknown): e is AppError {
  return e instanceof AppError
}

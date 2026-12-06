import type { H3Event } from 'h3'

export const CSRF_HEADER = 'csrf-protection'

export function requireCsrfHeader(event: H3Event) {
  if (getRequestHeader(event, CSRF_HEADER) !== '1') {
    throw createError({ status: 403, statusText: 'CSRF header missing' })
  }
}

import { readSession } from "~~/server/utils/session"

export default defineEventHandler(async (event): Promise<AuthMe> => {
  setResponseHeader(event, 'Cache-Control', 'no-store')
  // Checked here, not by path in server/middleware/csrf.ts: the router also serves this handler at
  // /auth/me/, which an exact path match would miss.
  requireCsrfHeader(event)

  const sessionId = getCookie(event, '__Host-session')
  const session = sessionId ? await readSession(sessionId) : null

  if (!session) {
    if (sessionId) {
      deleteCookie(event, '__Host-session', { secure: true, path: '/' })
    }

    return { user: null }
  }

  if (!session.user) return { user: null }

  return { user: session.user, endsAt: new Date(session.endsAt).toISOString() }
})

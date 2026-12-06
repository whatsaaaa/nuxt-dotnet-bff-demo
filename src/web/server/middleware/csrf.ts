import { requireCsrfHeader } from "../utils/csrf"

export default defineEventHandler((event) => {
  const queryStart = event.path.indexOf('?')
  const path = queryStart === -1 ? event.path : event.path.slice(0, queryStart)

  if (path !== '/api' && !path.startsWith('/api/')) return

  requireCsrfHeader(event)
})

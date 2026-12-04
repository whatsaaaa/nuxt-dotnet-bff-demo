export function logAuthFailure(what: string, reason: string, fields: Record<string, unknown> = {}) {
  const line: Record<string, string> = { reason }
  for (const [name, value] of Object.entries(fields)) {
    if (typeof value === 'string') line[name] = value.replace(/[^\x20-\x7E]/g, '?').slice(0, 200)
  }
  console.error(what, line)
}

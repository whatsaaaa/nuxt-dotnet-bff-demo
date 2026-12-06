const MAX_KEYS = 50_000

interface RateWindow {
  count: number
  resetAt: number // milliseconds
}
const windows = new Map<string, RateWindow>()


export function rateLimitKey(address: string): string {
  const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/i.exec(address)

  if (mapped) return mapped[1]!
  if (!address.includes(':')) return address

  const [head = '', tail] = address.toLowerCase().split('::')
  const left = head ? head.split(':') : []
  const right = tail ? tail.split(':') : []
  const groups = tail === undefined ? left : [...left, ...Array(Math.max(0, 8 - left.length - right.length)).fill('0'), ...right]

  return groups.slice(0, 4).map((group) => group.replace(/^0+(?=.)/, '')).join(':') + '::/64'
}

export function takeRequest(key: string, limit: number, windowSeconds: number, now = Date.now()) {
  let current = windows.get(key)

  if (!current || current.resetAt <= now) {
    windows.delete(key)

    // The map is in resetAt order: every window has the same length, and a renewed key is deleted
    // above and inserted again at the end below. So the purge can stop at the first window that has
    // not expired. Keep both true when changing this function.
    if (windows.size >= MAX_KEYS) {
      for (const [k, w] of windows) {
        if (w.resetAt > now) break
        windows.delete(k)
      }
    }

    if (windows.size >= MAX_KEYS) windows.delete(windows.keys().next().value!)

    current = { count: 0, resetAt: now + windowSeconds * 1000 }
    windows.set(key, current)
  }

  current.count += 1

  return { allowed: current.count <= limit, retryAfter: Math.ceil((current.resetAt - now) / 1000) }
}

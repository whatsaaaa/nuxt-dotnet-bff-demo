const LOGIN_TTL = 600

export interface LoginAttempt {
  codeVerifier: string
  state: string
  returnTo: string
}

export interface SessionData {
  accessToken: string
  refreshToken?: string
  idToken?: string
  expiresAt: number, // when the access token expires (ms)
  endsAt: number // when the session ends (ms)
  user?: SessionUser
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/
const isId = (id: unknown): id is string => typeof id === 'string' && UUID.test(id)

const MAX_MARKS = 10_000
const ended = new Map<string, number>()
const hasEnded = (key: string) => (ended.get(key) ?? 0) > Date.now()

function markEnded(key: string) {
  const now = Date.now()

  if (ended.size >= MAX_MARKS) {
    for (const [k, until] of ended) {
      if (until <= now) ended.delete(k)
    }
  }

  if (ended.size >= MAX_MARKS) ended.delete(ended.keys().next().value!)

  ended.set(key, now + LOGIN_TTL * 1000)
}

const safe = <T>(work: Promise<T>) =>
  work.catch((error) => {
    const detail = typeof error?.code === 'string' ? error.code : String(error?.message)
    throw new Error(`Session store failed: ${detail.slice(0, 200)}`)
  })

const store = () => {
  const storage = useStorage('sessions')

  return {
    getItem: <T extends object>(key: string) => safe(storage.getItem<T>(key)),
    setItem: (key: string, value: object, opts: { ttl: number }) => safe(storage.setItem(key, value, opts)),
    removeItem: (key: string) => safe(storage.removeItem(key)),
  }
}

export async function saveLoginAttempt(id: string, attempt: LoginAttempt) {
  const record = { ...attempt, expiresAt: Date.now() + LOGIN_TTL * 1000 }

  await store().setItem(`login:${id}`, record, { ttl: LOGIN_TTL })
}

export async function takeLoginAttempt(id: string): Promise<LoginAttempt | null> {
  const key = `login:${id}`

  if (!isId(id) || hasEnded(key)) return null

  markEnded(key)

  const record = await store().getItem<LoginAttempt & { expiresAt: number }>(key)

  if (!record) {
    ended.delete(key)
    return null
  }

  await store().removeItem(key)

  return record && record.expiresAt > Date.now() ? record : null
}

export async function createSession(tokens: Omit<SessionData, 'endsAt'>, maxAge: number) {
  if (!Number.isInteger(maxAge) || maxAge <= 0) {
    throw new Error('sessionMaxAge must be a whole number of seconds')
  }

  const id = crypto.randomUUID()
  const data: SessionData = { ...tokens, endsAt: Date.now() + maxAge * 1000 }

  await store().setItem(`session:${id}`, data, { ttl: maxAge })

  return id
}

export async function readSession(id: string): Promise<SessionData | null> {
  const key = `session:${id}`

  if (!isId(id) || hasEnded(key)) return null

  const data = await store().getItem<SessionData>(key)

  if (data && !(data.endsAt > Date.now())) {
    await removeSession(id)
    return null
  }

  return data
}

export async function updateSession(id: string, data: SessionData): Promise<boolean> {
  const key = `session:${id}`

  if (!isId(id) || hasEnded(key)) return false

  const secondsLeft = Math.ceil((data.endsAt - Date.now()) / 1000)

  if (!(secondsLeft > 0)) {
    await removeSession(id)
    return false
  }

  await store().setItem(key, data, { ttl: secondsLeft })

  return true
}

export async function removeSession(id: string) {
  if (!isId(id)) return

  markEnded(`session:${id}`)

  await store().removeItem(`session:${id}`)
}

export async function takeSession(id: string): Promise<SessionData | null> {
  if (!isId(id)) return null

  const key = `session:${id}`

  markEnded(key)

  const data = await store().getItem<SessionData>(key)

  await store().removeItem(key)

  return data
}

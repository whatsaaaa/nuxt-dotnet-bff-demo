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
}

const store = () => useStorage('sessions')

export async function saveLoginAttempt(id: string, attempt: LoginAttempt) {
  const record = { ...attempt, expiresAt: Date.now() + LOGIN_TTL * 1000 }

  await store().setItem(`login:${id}`, record, { ttl: LOGIN_TTL })
}

export async function takeLoginAttempt(id: string): Promise<LoginAttempt | null> {
  const key = `login:${id}`
  const record = await store().getItem<LoginAttempt & { expiresAt: number }>(key)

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

export async function getSession(id: string): Promise<SessionData | null> {
  const data = await store().getItem<SessionData>(`session:${id}`)

  if (data && !(data.endsAt > Date.now())) {
    await removeSession(id)
    return null
  }

  return data
}

export async function updateSession(id: string, data: SessionData) {
  const secondsLeft = Math.ceil((data.endsAt - Date.now()) / 1000)
  if (!(secondsLeft > 0)) return removeSession(id)
  await store().setItem(`session:${id}`, data, { ttl: secondsLeft })
}

export async function removeSession(id: string) {
  await store().removeItem(`session:${id}`)
}

export async function takeSession(id: string): Promise<SessionData | null> {
  const key = `session:${id}`
  const data = await store().getItem<SessionData>(key)

  await store().removeItem(key)

  return data
}

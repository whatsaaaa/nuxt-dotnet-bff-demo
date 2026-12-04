const LOGIN_TTL = 600
const SESSION_TTL = 60 * 60 * 24 * 30

export interface LoginAttempt {
  codeVerifier: string
  state: string
  returnTo: string
}

export interface SessionData {
  accessToken: string
  refreshToken?: string
  idToken?: string
  expiresAt: number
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

export async function createSession(data: SessionData) {
  const id = crypto.randomUUID()

  await store().setItem(`session:${id}`, data, { ttl: SESSION_TTL })

  return id
}

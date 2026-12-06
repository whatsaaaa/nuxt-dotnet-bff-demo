export interface SessionUser {
  sub: string
  name?: string
  preferred_username?: string
  email?: string
}

export type AuthMe =
  | { user: SessionUser, endsAt: string }
  | { user: null }

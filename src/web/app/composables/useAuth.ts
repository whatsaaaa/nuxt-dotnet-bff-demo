export function useAuth() {
  const nuxtApp = useNuxtApp()
  const state = useState<AuthMe>('auth', () => ({ user: null }))

  const user = computed(() => state.value.user)
  const loggedIn = computed(() => state.value.user !== null)
  const endsAt = computed(() => (state.value.user ? state.value.endsAt : null))

  async function refresh() {
    try {
      // Accept JSON, so an error comes back as JSON. Otherwise, during SSR, Nuxt renders its HTML
      // error page in-process, which runs the auth plugin and this call again, and the page hangs.
      state.value = await nuxtApp.$api<AuthMe>('/auth/me', { headers: { accept: 'application/json' } })
    } catch (error: any) {
      console.error('Session check failed', error?.statusCode ?? error?.message)
    }
  }

  return { user, loggedIn, endsAt, refresh }
}

export default defineNuxtPlugin({
  name: 'auth',
  dependsOn: ['api'],
  async setup(nuxtApp) {
    const auth = useAuth()

    if (import.meta.server) {
      await auth.refresh()
      return
    }

    const router = useRouter()
    let checking = false

    document.addEventListener('visibilitychange', async () => {
      if (document.visibilityState !== 'visible' || checking) return

      checking = true

      try {
        await auth.refresh()
      } finally {
        checking = false
      }

      const route = router.currentRoute.value

      if (route.meta.auth && !auth.loggedIn.value) {
        await nuxtApp.runWithContext(() => navigateTo(loginUrl(route.fullPath), { external: true }))
      }
    })
  },
})

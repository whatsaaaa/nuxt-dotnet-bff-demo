export default defineNuxtPlugin({
  name: 'api',
  setup(nuxtApp) {
    const router = useRouter()
    const headers: Record<string, string> = { ['csrf-protection']: '1' }

    if (import.meta.server) {
      const page = useRequestHeaders(['cookie', 'accept-language', 'x-forwarded-for'])

      if (page.cookie) headers.cookie = page.cookie
      if (page['accept-language']) headers['accept-language'] = page['accept-language']

      const address = useRequestEvent()?.node.req.socket.remoteAddress
      const forwardedFor = [page['x-forwarded-for'], address].filter(Boolean).join(', ')

      if (forwardedFor) headers['x-forwarded-for'] = forwardedFor
    }

    const api = $fetch.create({
      headers,
      async onResponseError({ response }) {
        if (response.status !== 401 || response.headers.has('www-authenticate')) return

        const returnTo = router.currentRoute.value.fullPath

        await nuxtApp.runWithContext(() => navigateTo(loginUrl(returnTo), { external: true }))
      }
    })

    return { provide: { api } }
  },
})

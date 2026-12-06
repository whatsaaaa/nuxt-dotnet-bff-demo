// Only saves a round trip to a page that would fail: the proxy's 401 and the API's checks are what
// protect the data, so never treat this as the guard.
export default defineNuxtRouteMiddleware((to) => {
  if (!to.meta.auth || useAuth().loggedIn.value) return

  return navigateTo(loginUrl(to.fullPath), { external: true })
})

export default defineNuxtRouteMiddleware((to) => {
  if (!to.meta.auth || useAuth().loggedIn.value) return

  return navigateTo(loginUrl(to.fullPath), { external: true })
})

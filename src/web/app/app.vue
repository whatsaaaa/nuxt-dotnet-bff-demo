<script setup lang="ts">
useHead({
  titleTemplate: (title) => (title ? `${title} | Nuxt BFF demo` : 'Nuxt BFF demo'),
  htmlAttrs: { lang: 'en' },
})

const route = useRoute()
const {user, loggedIn } = useAuth()
</script>

<template>
  <header>
    <nav>
      <NuxtLink to="/">Home</NuxtLink>
      <NuxtLink to="/account">Account</NuxtLink>
    </nav>
    <form v-if="loggedIn" method="post" action="/auth/logout">
      <span>{{ user?.name ?? user?.preferred_username }}</span>
      <button type="submit">Sign out</button>
    </form>
    <a v-else :href="loginUrl(route.fullPath)">Sign in</a>
  </header>

  <main>
    <NuxtRouteAnnouncer />
    <NuxtPage />
  </main>
</template>

<style>
:root {
  color-scheme: light dark;
  font-family: system-ui, sans-serif;
  line-height: 1.5;
}

body {
  margin: 0;
}

header {
  display: flex;
  flex-wrap: wrap;
  gap: 1rem;
  align-items: center;
  justify-content: space-between;
  max-width: 40rem;
  margin: 0 auto;
  padding: 1rem;
}

a {
  color: LinkText;
}

header nav {
  display: flex;
  gap: 1rem;
}

header nav a {
  text-decoration: none;
  text-underline-offset: 0.3em;
  text-decoration-thickness: 2px;
}

header nav a:hover,
header nav a[aria-current='page'] {
  text-decoration-line: underline;
}

header nav a[aria-current='page'] {
  color: inherit;
}

header form {
  display: flex;
  gap: 0.75rem;
  align-items: center;
  margin: 0;
}

main {
  max-width: 40rem;
  margin: 0 auto;
  padding: 3rem 1rem;
}

h1 {
  font-size: 2rem;
  line-height: 1.2;
  margin: 0 0 1rem;
}
</style>

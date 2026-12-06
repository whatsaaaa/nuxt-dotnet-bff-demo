<script setup lang="ts">
useHead({
  title: 'Nuxt BFF demo',
  htmlAttrs: { lang: 'en' },
})

const { data: hello } = await useApi('/api/v1/hello')
</script>

<template>
  <main>
    <NuxtRouteAnnouncer />
    <h1>Nuxt BFF demo - {{ useAuth().user.value?.name }}</h1>
    <p>
      A Backend-for-Frontend: this Nuxt server signs you in with Keycloak, keeps your tokens
      server-side and calls the .NET API on your behalf. Your browser only ever holds a session
      cookie.
    </p>
    <p>
      Sign-in works. The page does not know yet whether you are signed in, so it shows both Sign in
      and Sign out: that is stage 7 of the exercise in the README.
    </p>
    <p>
      <a href="/auth/login">Sign in</a>
    </p>
    <form method="post" action="/auth/logout">
      <button type="submit">Sign out</button>
    </form>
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

main {
  max-width: 40rem;
  margin: 0 auto;
  padding: 4rem 1rem;
}

h1 {
  font-size: 2rem;
  line-height: 1.2;
  margin: 0 0 1rem;
}
</style>

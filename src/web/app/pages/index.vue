<script setup lang="ts">
useHead({ title: 'Home' })

const { user } = useAuth()
</script>

<template>
  <h1>Nuxt BFF demo</h1>
  <p>
    A Backend-for-Frontend: this Nuxt server signs you in with Keycloak, keeps your tokens
    server-side and calls the .NET API on your behalf. Your browser only ever holds a session
    cookie.
  </p>
  <p v-if="user">Signed in as {{ user.preferred_username ?? user.sub }}.</p>
  <p v-else>You are not signed in. The Account page needs a signed-in user.</p>
</template>

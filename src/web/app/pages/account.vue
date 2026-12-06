<script setup lang="ts">
definePageMeta({ auth: true })

const { user, endsAt } = useAuth()
const { data: hello } = await useApi('/api/v1/hello')
</script>

<template>
  <h1>Account</h1>
  <dl>
    <dt>Name</dt>
    <dd>{{ user?.name }}</dd>
    <dt>Username</dt>
    <dd>{{ user?.preferred_username }}</dd>
    <dt>Email</dt>
    <dd>{{ user?.email }}</dd>
    <dt>Session ends</dt>
    <dd><time :datetime="endsAt ?? undefined">{{ endsAt }}</time></dd>
    <dt>Subject, as the API sees it</dt>
    <dd>{{ hello?.subject }}</dd>
  </dl>
</template>

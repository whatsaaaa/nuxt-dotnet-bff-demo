<script setup lang="ts">
definePageMeta({ auth: true })
useHead({ title: 'Account' })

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
    <dd>
      <NuxtTime
        v-if="endsAt"
        :datetime="endsAt"
        locale="en"
        time-zone="UTC"
        time-zone-name="short"
        year="numeric"
        month="long"
        day="numeric"
        hour="numeric"
        minute="2-digit"
      />
    </dd>
    <dt>Subject, as the API sees it</dt>
    <dd>{{ hello?.subject }}</dd>
  </dl>
</template>

<style scoped>
dl {
  display: grid;
  grid-template-columns: max-content minmax(0, 1fr);
  gap: 0.5rem 1.5rem;
  margin: 0;
}

dt {
  font-weight: 600;
}

dd {
  margin: 0;
  overflow-wrap: anywhere;
}

@media (max-width: 30rem) {
  dl {
    grid-template-columns: minmax(0, 1fr);
    row-gap: 0;
  }

  dd + dt {
    margin-top: 0.75rem;
  }
}
</style>

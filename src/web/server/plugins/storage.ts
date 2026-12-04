import redisDriver from 'unstorage/drivers/redis'

export default defineNitroPlugin(() => {
  const { redis } = useRuntimeConfig()

  if (redis.url) {
    useStorage().mount('sessions', redisDriver({ url: redis.url }))
  } else {
    throw new Error('NUXT_REDIS_URL is required')
  }
})

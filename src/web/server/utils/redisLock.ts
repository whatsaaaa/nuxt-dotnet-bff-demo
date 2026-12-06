import type { Redis } from 'ioredis'

// Deletes the lock only if it still holds this owner's token, so an owner whose lock expired never
// releases the next holder's.
const RELEASE = `if redis.call('get', KEYS[1]) == ARGV[1] then return redis.call('del', KEYS[1]) else return 0 end`

// The ioredis client of the sessions mount (server/plugins/storage.ts): the lock lives in the same
// Redis as the sessions and needs no connection of its own.
function sessionsRedis(): Redis {
  const client = useStorage().getMount('sessions').driver.getInstance?.()

  if (!client) throw new Error('The sessions mount has no Redis client')

  return client as Redis
}

// Takes a lock shared by every Nuxt instance on this Redis. It expires on its own after ttlMs, so a
// crashed owner cannot hold it forever. Returns the release function, or null when it is held.
export async function tryRedisLock(key: string, ttlMs: number): Promise<(() => Promise<void>) | null> {
  const client = sessionsRedis()
  const owner = crypto.randomUUID()

  if ((await client.set(key, owner, 'PX', ttlMs, 'NX')) !== 'OK') return null

  return async () => {
    await client.eval(RELEASE, 1, key, owner)
  }
}

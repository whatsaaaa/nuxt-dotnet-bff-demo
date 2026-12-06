import type { H3Event } from 'h3'

export function clientAddress(event: H3Event, trustedProxyHops: number): string {
  const peer = event.node.req.socket.remoteAddress || 'unknown'

  if (!(trustedProxyHops > 0)) return peer

  const chain = (getRequestHeader(event, 'x-forwarded-for') ?? '')
    .split(',')
    .map((entry) => entry.trim())
    .filter(Boolean)

  return chain.at(-trustedProxyHops) ?? peer
}

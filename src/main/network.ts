import { net } from 'electron'

const POLL_INTERVAL_MS = 3000

export function isOnline(): boolean {
  return net.isOnline()
}

export function watchNetwork(onChange: (online: boolean) => void): () => void {
  let last = isOnline()
  const timer = setInterval(() => {
    const current = isOnline()
    if (current === last) return
    last = current
    onChange(current)
  }, POLL_INTERVAL_MS)
  return () => clearInterval(timer)
}

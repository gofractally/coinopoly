// One clock per seat and per table. Only chat consumes a slot. Cancelling
// an offer or pressing Accept changes the existing offer, without a new post.
export function messageClock(now = () => performance.now()) {
  const until = new Map()
  const remaining = (seat) => Math.max(0, Math.ceil((until.get(seat) || 0) - now()))
  function take(seat) {
    if (remaining(seat) > 0) return false
    until.set(seat, now() + 3000)
    return true
  }
  async function deliver(seat, signal) {
    for (;;) {
      signal?.throwIfAborted()
      if (take(seat)) return
      await new Promise((resolve, reject) => {
        const id = setTimeout(() => {
          signal?.removeEventListener('abort', cancel)
          resolve()
        }, remaining(seat))
        function cancel() {
          clearTimeout(id)
          reject(signal.reason)
        }
        signal?.addEventListener('abort', cancel, { once: true })
      })
    }
  }
  return { remaining, take, deliver, posted: (seat) => until.set(seat, now() + 3000) }
}

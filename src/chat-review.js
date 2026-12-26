// The client plugin supplies a fixed system policy. Pass only the current
// message to its caller. An unavailable review is distinct from a rejection.
export async function reviewChat(text, invoke, {timeoutMs=30000, signal, onReason}={}) {
  if (typeof text !== 'string' || !text.trim() || text.length > 360)
    throw Error('Invalid chat message')
  if (typeof invoke !== 'function') throw Error('Chat review unavailable')
  if (!Number.isInteger(timeoutMs) || timeoutMs <= 0 || timeoutMs > 2147483647)
    throw Error('Invalid chat review timeout')
  if (signal?.aborted) throw Error('Chat review cancelled')

  const stop = new AbortController()
  const cancel = () => stop.abort(Error('Chat review cancelled'))
  const timer = setTimeout(() => stop.abort(Error('Chat review timed out')), timeoutMs)
  signal?.addEventListener('abort', cancel, {once:true})
  let reply
  try {
    const interrupted = new Promise((_, reject) => {
      stop.signal.addEventListener('abort', () => reject(stop.signal.reason), {once:true})
    })
    // A provider may still resolve after cancellation. Discard any late verdict.
    // Convert a synchronous bridge failure to a rejection too, so a
    // simultaneous account change cannot leave an unhandled cancellation.
    const request = async () => invoke(text, stop.signal)
    reply = await Promise.race([request(), interrupted])
    stop.signal.throwIfAborted()
  } catch {
    // Provider errors can echo submitted text or details of a connection.
    throw stop.signal.reason || Error('Chat review unavailable')
  } finally {
    clearTimeout(timer)
    signal?.removeEventListener('abort', cancel)
  }

  if (typeof reply === 'string' && reply.length <= 32) {
    const verdict = /^[ \t\r\n]*(ALLOW|BLOCK(?::(LINK|LANGUAGE|CONTACT|PRODUCT|BULLYING|SUGGESTIVE|POLICY))?)[ \t\r\n]*$/.exec(reply)
    if(verdict) {
      const categories={LINK:'a link',LANGUAGE:'language unsuitable for children',CONTACT:'personal contact or private details',
        PRODUCT:'an ad or an unrelated product',BULLYING:'bullying or threats',SUGGESTIVE:'suggestive content',POLICY:'a custom policy violation'}
      if(verdict[2])onReason?.('AI flagged '+categories[verdict[2]]+'.')
      return verdict[1] === 'ALLOW'
    }
  }
  throw Error('Invalid chat review verdict')
}

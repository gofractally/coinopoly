// Clipboard/file transport only. CP1 and CPLAN1 remain the protocol formats.
// Version 2 carries the original JSON bytes in a zlib stream with URL-safe
// base64. Never normalize the SDP, credentials, or signed fields.
const invalid = 'Paste a complete Cryptopoly invite or answer.'
const maxLength = 64000
// Both legacy prefixes leave room for at most 15,998 base64 quartets.
const maxBytes = 15998 * 3

function parts(code) {
  if (typeof code !== 'string' || code.length >= maxLength) throw Error(invalid)
  const match = /^(CP(?:LAN)?)([12])\.(.+)$/.exec(code.replace(/\s+/g, ''))
  if (!match) throw Error(invalid)
  return match
}
const fromBase64 = value => Uint8Array.from(atob(value), c => c.charCodeAt(0))
const base64 = bytes => btoa(Array.from(bytes, b => String.fromCharCode(b)).join(''))
const url64 = bytes => base64(bytes).replaceAll('+','-').replaceAll('/','_').replace(/=+$/, '')

export async function compressManual(code) {
  const [original, kind, version, body] = parts(code)
  if (version !== '1' || !globalThis.CompressionStream || !globalThis.DecompressionStream)
    return original
  const raw = fromBase64(body)
  const stream = new Blob([raw]).stream().pipeThrough(new CompressionStream('deflate'))
  const compressed = new Uint8Array(await new Response(stream).arrayBuffer())
  const compact = kind + '2.' + url64(compressed)
  return compact.length < original.length ? compact : original
}

export async function expandManual(code) {
  const [original, kind, version, body] = parts(code)
  if (version === '1') return original
  if (!globalThis.DecompressionStream) throw Error('This browser cannot open compact connection codes.')
  try {
    const packed = fromBase64(body.replaceAll('-','+').replaceAll('_','/'))
    if (url64(packed) !== body) throw Error(invalid)
    // Limit the output as it arrives. A small input can expand far beyond
    // the protocol's 64 KB limit, so never buffer an unbounded response.
    const stream = new Blob([packed]).stream().pipeThrough(new DecompressionStream('deflate'))
    const reader = stream.getReader()
    const raw = new Uint8Array(maxBytes)
    let size = 0
    for (;;) {
      const { done, value } = await reader.read()
      if (done) break
      if (size + value.length > raw.length) {
        await reader.cancel()
        throw Error(invalid)
      }
      raw.set(value,size)
      size += value.length
    }
    if (!size) throw Error(invalid)
    return kind + '1.' + base64(raw.subarray(0,size))
  } catch {
    throw Error(invalid)
  }
}

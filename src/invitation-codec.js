// PSSZ MessageEnvelope as published by Home. The fields after the record
// width use record-relative offsets. Body is the schema's opaque byte list.
// tests/invitation-schema.mjs compares every type with Home's actual codec.
const app = 'oply'
const writer = new TextEncoder()
const reader = new TextDecoder('utf-8', { fatal: true })
const types = ['invite', 'accept', 'decline', 'cancel', 'verify', 'verified', 'signal']
function requireWire(value) {
  if (!value) throw new Error('Invalid Coinopoly invitation envelope.')
}
export function encodeEnvelope(type, body, id) {
  const call = type === 'verify' || type === 'verified'
  requireWire(types.includes(type) && body instanceof Uint8Array && body.length > 0)
  requireWire(call ? typeof id === 'bigint' && id >= 0n && id < 1n << 64n : id === undefined)
  const width = call ? 21 : 17
  const start = width + app.length + type.length
  const end = start + body.length
  requireWire(end + (call ? 12 : 4) <= 4096)
  const bytes = new Uint8Array(end + (call ? 12 : 4))
  const view = new DataView(bytes.buffer)
  view.setUint32(0, width, true)
  view.setUint32(4, width, true)
  view.setUint32(8, width + app.length, true)
  view.setUint32(12, 1, true)
  bytes[16] = Number(type === 'signal')
  view.setUint32(17, start, true)
  if (call) {
    view.setUint32(21, end, true)
    view.setBigUint64(4 + end, id, true)
  }
  bytes.set(writer.encode(app + type), 4 + width)
  bytes.set(body, 4 + start)
  return bytes
}
export function decodeEnvelope(bytes) {
  requireWire(bytes instanceof Uint8Array && bytes.length >= 4 + 17 + app.length + 6 + 1 && bytes.length <= 4096)
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  const width = view.getUint32(0, true)
  const start = view.getUint32(17, true) + 4
  requireWire((width === 17 || width === 21) && start <= bytes.length)
  const type = reader.decode(bytes.subarray(width + 4 + app.length, start))
  const id = width === 21 ? view.getBigUint64(bytes.length - 8, true) : undefined
  const body = bytes.slice(start, bytes.length - (width === 21 ? 8 : 0))
  const canonical = encodeEnvelope(type, body, id)
  requireWire(canonical.length === bytes.length && canonical.every((b, i) => b === bytes[i]))
  return { app, type, version: 1, sealed: type === 'signal', body, id }
}

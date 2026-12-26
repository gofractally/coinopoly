// Browser port of compact.test.mjs. Keep the original suite available for Node.
import test from 'node:test'
import assert from 'node:assert/strict'
const base64 = bytes => btoa(Array.from(bytes,b=>String.fromCharCode(b)).join(''))
const decode = value => Uint8Array.from(atob(value.replaceAll('-', '+').replaceAll('_', '/')), c=>c.charCodeAt(0))
const stream = async (bytes,codec) => {
  const body = new Blob([bytes]).stream().pipeThrough(codec)
  return new Uint8Array(await new Response(body).arrayBuffer())
}
import { compressManual, expandManual } from '../src/compact.js'

const mockCode = (kind, type) => {
  // SDP repeats session and media attributes. Include real line endings and a
  // Unicode name to detect transformations that alter the connection transcript.
  const sdp = [
    'v=0', 'o=- 1203040608050000000 2 IN IP4 127.0.0.1', 's=-', 't=0 0',
    ...['audio 9 UDP/TLS/RTP/SAVPF 111','application 9 UDP/DTLS/SCTP webrtc-datachannel'].flatMap((media,i) => [
      'm='+media, 'c=IN IP4 0.0.0.0', 'a=mid:'+i,
      'a=ice-ufrag:vgA+', 'a=ice-pwd:a8Uwm7reYniTPSi69D5akA',
      'a=fingerprint:sha-256 '+Array.from({length:32},(_,j)=>j.toString(16).padStart(2,'0')).join(':'),
      'a=candidate:1 1 udp 2122260223 sample-host.local 51500 typ host generation 0',
    ]), '',
  ].join('\r\n')
  const bytes = new TextEncoder().encode(JSON.stringify({name:'Renée 雪',description:{type,sdp}}))
  return kind+'1.'+base64(bytes)
}
const zip = async bytes => {
  const packed = await stream(bytes,new CompressionStream('deflate'))
  return 'CP2.' + base64(packed).replaceAll('+','-').replaceAll('/','_').replace(/=+$/,'')
}

test('manual invites and answers shrink, survive copy wrapping and round-trip byte for byte', async () => {
  for (const kind of ['CP','CPLAN']) for (const type of ['offer','answer']) {
    const code = mockCode(kind,type)
    const result = await compressManual(code)
    assert.ok(result.startsWith(kind+'2.'))
    assert.ok(result.length < 0.7*code.length)
    const packed = result.split('.')[1]
    assert.match(packed,/^[A-Za-z0-9_-]+$/)
    assert.deepEqual(await stream(decode(packed),new DecompressionStream('deflate')),decode(code.split('.')[1]))
    assert.equal(await expandManual(result.replace(/.{48}/g, '$&\r\n')),code)
    assert.equal(await expandManual(' '+code+'\n'),code)
    assert.equal(await compressManual(result),result)
  }
})

test('leave legacy codes intact when compression cannot help', async () => {
  const short='CP1.e30='
  assert.equal(await compressManual(short),short)
  const code=mockCode('CPLAN','offer')
  const previous=globalThis.CompressionStream
  try {
    globalThis.CompressionStream=undefined
    assert.equal(await compressManual(code),code)
    assert.equal(await expandManual(code),code)
  } finally { globalThis.CompressionStream=previous }
})

test('reject damaged, unknown, noncanonical or over-limit compact codes', async () => {
  const text=await compressManual(mockCode('CP','answer'))
  for (const bad of [null, '', 'CP3.abcd', 'CP2.', 'CP2.***', text+'=', text.slice(0,-5),
    'CPLAN2.'+'a'.repeat(64000), await zip(''), await zip(new Uint8Array(47995)),await zip(new Uint8Array(500000))])
    await assert.rejects(expandManual(bad),/complete Coinopoly/)
  const max = await zip(new Uint8Array(47994))
  assert.equal((await expandManual(max)).length,63996)
  assert.equal((await expandManual(max.replace('CP2.','CPLAN2.'))).length,63999)
})

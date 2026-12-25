// Cross-check the committed schema and the browser wire codec with the real
// Home dock and psio used by the PsiBase source checkout. No running node.
import { readFile, writeFile } from 'node:fs/promises'
import assert from 'node:assert/strict'
import { resolve } from 'node:path'
const { build } = await import(process.env.ESBUILD_MODULE || 'esbuild')
const root = process.argv[2]
if (!root) throw Error('Pass the PsiBase source checkout path as the first argument.')
const result = await build({
  bundle: true,
  write: false,
  format: 'esm',
  platform: 'node',
  stdin: {
    resolveDir: resolve(root),
    contents: `export * from './packages/user/Home/ui/src/peer-schema-codec.ts'
      export { generateSchema, bytes } from './external/psio/js/src/types.ts'`,
  },
})
const { MessageEnvelope, MessageSchema, schemaCodec, generateSchema, bytes } = await import(
  'data:text/javascript;base64,' + Buffer.from(result.outputFiles[0].contents).toString('base64')
)
const file = new URL('../ui/message-schema', import.meta.url)
const types = ['invite', 'accept', 'decline', 'cancel', 'verify', 'verified', 'signal']
const schema = MessageSchema.encode({
  app: 'cryptopoly',
  version: 1,
  messages: types.map((name) => ({
    name,
    sealed: name === 'signal',
    inside: '',
    schema: generateSchema({ ['message.' + name]: bytes }).encode(),
  })),
  calls: [{ name: 'handshake', request: 'verify', reply: 'verified' }],
})
if (process.argv.includes('--write')) await writeFile(file, schema)
assert.deepEqual(new Uint8Array(await readFile(file)), schema)
assert.equal(schemaCodec.published(schema)?.app, 'cryptopoly')
console.log('Home accepted the published /message-schema.')
const { encodeEnvelope, decodeEnvelope } = await import('../src/invitation-codec.js')
for (const type of types)
  for (const n of [1, 125, 127, 128, 2000, 3900]) {
    const id = type === 'verified' || type === 'verify' ? 81234567891234567n : undefined
    const body = new Uint8Array(n).fill(223)
    const frame = encodeEnvelope(type, body, id)
    const fromHome = MessageEnvelope.encode({
      app: 'cryptopoly',
      type,
      version: 1,
      sealed: type === 'signal',
      body: bytes.encode(body),
      id: id ?? null,
    })
    assert.deepEqual(frame, fromHome)
    assert.equal(schemaCodec.header(frame)?.type, type)
    assert.deepEqual(decodeEnvelope(fromHome).body, body)
  }
console.log('Every invitation envelope matches the Home dock codec byte-for-byte.')

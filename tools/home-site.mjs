// Assemble a site-only App Store folder from a verified release and a
// separately reproduced Home practice frame. Never edit the verified ZIP.
import { cp, mkdir, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createHash } from 'node:crypto'

const [frame, archive, out] = process.argv.slice(2)
if (!out) throw Error('Usage: node BUILT/source/tools/home-site.mjs FRAME VERIFIED_ZIP NEW_FOLDER')
const release = fileURLToPath(new URL('../../', import.meta.url))
const schema = await readFile(join(release,'source/ui/message-schema'))
const site = join(out,'site')
await mkdir(out)
for (const path of ['site','appstore','client','profile.json','psibase.json','terms-of-service.md'])
  await cp(join(release,path),join(out,path),{recursive:true})

// The earlier Cargo exporter keeps the peer schema only in the source
// snapshot. Newer exporters include it on the site. Both must serve the
// same bytes, as Home checks these before routing a named invitation.
const published = join(site,'message-schema')
try {
  await writeFile(published,schema,{flag:'wx'})
} catch (e) {
  if (e.code !== 'EEXIST') throw e
}
if (!schema.length || !(await readFile(published)).equals(schema))
  throw Error('Peer schema does not match the verified source')
console.log('Home peer schema SHA-256', createHash('sha256').update(schema).digest('hex'))
await cp(frame,join(site,'__offline__'),{recursive:true})
await cp(archive,join(out,'appstore/Cryptopoly-AI.zip'))

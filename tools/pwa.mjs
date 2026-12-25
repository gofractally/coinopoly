// Build the wallet-free PWA from the same engine and board as the native
// release, using PsiDE's own web compiler. No CDN, runtime installer or bundler.
import { createHash } from 'node:crypto'
import { mkdir, writeFile } from 'node:fs/promises'
import { resolve, join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { sdkImport } from './lab.mjs'

const root = fileURLToPath(new URL('../', import.meta.url))
const hash = (bytes) => createHash('sha256').update(bytes).digest('base64')
const types = {
  js: 'text/javascript',
  css: 'text/css',
  webmanifest: 'application/manifest+json',
  png: 'image/png',
  html: 'text/html',
  txt: 'text/plain',
}
export const playPolicy =
  "default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; media-src 'self' blob: data:; worker-src 'self'; manifest-src 'self'; connect-src 'self'; base-uri 'none'; form-action 'none'"
const meta = `<meta name="cryptopoly-offline" content="solo">
  <link rel="manifest" href="./manifest.webmanifest">
  <link rel="icon" type="image/png" sizes="192x192" href="./icon-192.png">
  <link rel="apple-touch-icon" href="./icon-180.png">
  <meta name="apple-mobile-web-app-title" content="Cryptopoly">
  <meta name="mobile-web-app-capable" content="yes">
  <meta name="apple-mobile-web-app-capable" content="yes">
  <meta name="apple-mobile-web-app-status-bar-style" content="default">`

export async function buildPwa(sdk, project) {
  const { build } = await sdkImport(sdk, 'engine.mjs')
  const files = new Map()
  if (!project) {
    const { readTree } = await sdkImport(sdk, 'host.mjs')
    project = await readTree(root)
  }
  const get = (file) => {
    const value = project.get(file)
    if (!value) throw Error('Missing PWA asset ' + file)
    return Buffer.from(value)
  }
  const inputs = new Map([...project].filter(([key]) => key.startsWith('src/')))
  inputs.set(
    'pside.json',
    Buffer.from(JSON.stringify({ name: 'Cryptopoly', entry: 'src/main.js' })),
  )
  inputs.set('release/psibase.json', Buffer.from('{"account":"cryptopoly"}'))
  const template = get('ui/index.html')
    .toString()
    .replace('/ui/main.tsx', '/src/main.js')
    .replace(
      '<head>',
      `<head>
  <meta http-equiv="Content-Security-Policy" content="${playPolicy}">`,
    )
    .replace('#0b0b19', '#0f0f1d')
    .replace(
      '<title>Cryptopoly · Blockchain board game</title>',
      meta + '\n  <title>Cryptopoly</title>',
    )
  inputs.set('index.html', Buffer.from(template))
  const result = await build(inputs)
  for (const path of ['app.js', 'app.css', 'index.html']) {
    files.set(path, Buffer.from(result.files.get('site/' + path)))
  }
  files.set(
    'THIRD-PARTY.txt',
    Buffer.concat([
      get('THIRD_PARTY.txt'),
      Buffer.from('\n'),
      result.files.get('site/THIRD-PARTY.txt'),
    ]),
  )
  for (const path of ['manifest.webmanifest', 'icon-180.png', 'icon-192.png', 'icon-512.png'])
    files.set(path, get('pwa/' + path))
  const integrity = Object.fromEntries([...files].map(([p, v]) => [p, 'sha256-' + hash(v)]))
  const worker = get('pwa/worker.js').toString()
  const version = hash(JSON.stringify(integrity) + worker)
  files.set(
    'sw.js',
    Buffer.from('const BUILD = ' + JSON.stringify({ version, files: integrity }) + ';\n' + worker),
  )
  return files
}

export function mountPwa(assets, files) {
  for (const [path, data] of files)
    assets.set('/play/' + path, [types[path.split('.').pop()], data])
  assets.set('/play/', assets.get('/play/index.html'))
}
if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const [sdk, out] = process.argv.slice(2)
  if (!sdk || !out) throw Error('Usage: node tools/pwa.mjs PSIDE_SDK NEW_OUTPUT_DIR')
  const files = await buildPwa(sdk)
  await mkdir(resolve(out))
  for (const [path, bytes] of files) await writeFile(join(out, path), bytes)
  console.log('Wrote', files.size, 'offline assets to', out)
}

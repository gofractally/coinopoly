// Build the self-contained, wallet-free edition for file:// use.
// Set ESBUILD_MODULE to an absolute esbuild module path if it is external.
import { readFile, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
const { build } = await import(process.env.ESBUILD_MODULE || 'esbuild')
const project = fileURLToPath(new URL('../', import.meta.url))
const out = resolve(process.argv[2] || '../Cryptopoly.html')
const bundle = await build({
  absWorkingDir: project,
  entryPoints: ['src/main.js'],
  target: 'es2022',
  format: 'iife',
  outfile: 'bundle.js',
  bundle: true,
  minify: true,
  write: false,
})
let html = await readFile(resolve(project, 'ui/index.html'), 'utf8')
for (const f of bundle.outputFiles) {
  if (f.path.endsWith('.js'))
    html = html.replace(
      /<script type="module"[^>]*><\/script>/,
      () => '<script>' + f.text.replace(/<\/script/gi, '<\\/script') + '</script>',
    )
  if (f.path.endsWith('.css'))
    html = html.replace('</head>', () => '<style>' + f.text + '</style></head>')
}
if (!html.includes('<style>') || !html.includes('<script>'))
  throw Error('Expected one inline stylesheet and script')
const notices = await readFile(resolve(project, 'THIRD_PARTY.txt'), 'utf8')
html = html.replace('</body>', () => '<pre hidden>' +
  notices.replaceAll('&', '&amp;').replaceAll('<', '&lt;') + '</pre></body>')
await writeFile(out, html, { flag: 'wx' })
console.log(out)

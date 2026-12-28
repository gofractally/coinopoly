// Older PsiDE Cargo exporters do not emit the optional Home worker. Compile
// its two dedicated entries from the release source with the same web SDK.
import {createHash} from 'node:crypto'
import {mkdir, writeFile} from 'node:fs/promises'
import {join} from 'node:path'
import {fileURLToPath} from 'node:url'
import {sdkImport} from './lab.mjs'

const [sdk, out] = process.argv.slice(2)
if(!sdk || !out) throw Error('Usage: node tools/home-offline.mjs PSIDE_SDK NEW_OUTPUT_DIR')
const {readTree}=await sdkImport(sdk,'host.mjs')
const {build}=await sdkImport(sdk,'engine.mjs')
const src=await readTree(fileURLToPath(new URL('../',import.meta.url)))
const digest=b=>createHash('sha256').update(b).digest('base64')
async function compile(entry) {
  const inputs=new Map([...src].filter(([key])=>key.startsWith('src/') || key===entry || key==='pwa/worker.js'))
  const template=Buffer.from(src.get('ui/index.html')).toString()
    .replace('/ui/main.tsx','/'+entry)
    .replace('</head>','<meta name="pside-offline" content="local"></head>')
  inputs.set('index.html',Buffer.from(template))
  inputs.set('app.toml',Buffer.from('account = "oply"\n[pages]\nentry = '+JSON.stringify(entry)+'\n'))
  inputs.set('release/psibase.json',Buffer.from('{"account":"oply"}'))
  return (await build(inputs)).files
}
const frame=await compile('ui/offline.ts')
const worker=await compile('ui/offline-worker.js')
const code=Buffer.from(worker.get('site/app.js')).toString()
const files={}
await mkdir(out)
for(const name of ['index.html','app.js','app.css','THIRD-PARTY.txt']){
  const body=frame.get('site/'+name)
  files[name]='sha256-'+digest(body)
  await writeFile(join(out,name),body)
}
const version=digest(JSON.stringify(files)+code)
await writeFile(join(out,'sw.js'),'const BUILD = '+JSON.stringify({version,files})+';\n'+code)
console.log('Home offline frame', version)

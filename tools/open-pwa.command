#!/bin/zsh
# Keep the installation on one loopback origin, even without a PsiDE SDK.
set -eu
cd "${0:A:h}"
export PATH="/opt/homebrew/bin:/usr/local/bin:$PATH"
if ! command -v node >/dev/null; then
  print -u2 "Install Node.js 22 or later to run this local server."
  exit 1
fi
if [[ ! -f Cryptopoly-PWA.zip || "$(/usr/bin/shasum -a 256 < Cryptopoly-PWA.zip | /usr/bin/cut -d ' ' -f1)" != "__PWA_DIGEST__" ]]; then
  print -u2 "Keep the matching Cryptopoly-PWA.zip next to this launcher."
  exit 1
fi
node --input-type=module <<'NODE'
import {createServer} from 'node:http'
import {execFileSync, spawn} from 'node:child_process'
const host='127.0.0.1:4875'
const url='http://'+host+'/play/'
const types={html:'text/html',png:'image/png',webmanifest:'application/manifest+json',css:'text/css',js:'text/javascript',txt:'text/plain'}
const paths=['index.html','app.js','app.css','manifest.webmanifest','sw.js','icon-180.png','icon-192.png','icon-512.png','THIRD-PARTY.txt']
const files=new Map(paths.map(file=>['/play/'+file,{
  data:execFileSync('/usr/bin/unzip',['-p','Cryptopoly-PWA.zip',file],{maxBuffer:8388608}),
  type:types[file.split('.').pop()]
}]))
files.set('/play/',files.get('/play/index.html'))
function open() {
  console.log('Play Cryptopoly at '+url)
  if(process.env.CRYPTOPOLY_OPEN!=='0') spawn('/usr/bin/open',[url],{stdio:'ignore'}).on('error',()=>console.warn('Open the address above in your browser.'))
}
const server=createServer((req,res)=>{
  if(req.headers.host!==host || req.method!=='GET') return res.writeHead(403).end()
  const file=files.get(req.url)
  if(!file) return res.writeHead(404).end()
  res.writeHead(200,{'Cache-Control':'no-store','Content-Type':file.type,'X-Content-Type-Options':'nosniff','X-Frame-Options':'DENY'}).end(file.data)
})
server.on('error',async error=>{
  if(error.code==='EADDRINUSE') {
    try {
      const r=await fetch(url+'sw.js',{redirect:'error',signal:AbortSignal.timeout(2500)})
      if(r.ok && files.get('/play/sw.js').data.equals(Buffer.from(await r.arrayBuffer()))) return open()
    }catch{}
    console.error('Another server is using port 4875. Close it before starting this version of Cryptopoly.')
  } else console.error(error.message)
  process.exitCode=1
})
server.listen(4875,'127.0.0.1',()=>{
  open()
  console.log('Install the app and open it once. After “Offline ready” appears in the app, you can stop this server with Control-C.')
})
NODE

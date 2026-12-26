// Offline listing and local fixture selector. Only the sandbox serves this.
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
const escape = (v) =>
  String(v).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
const format = (s) =>
  s
    .trim()
    .split(/\n\s*\n/)
    .map((group) => {
      const html = escape(group).replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>')
      if (html.startsWith('## ')) return '<h3>' + html.slice(3) + '</h3>'
      if (html.startsWith('- '))
        return '<ul><li>' + html.slice(2).replaceAll('\n- ', '</li><li>') + '</li></ul>'
      return '<p>' + html + '</p>'
    })
    .join('')
export async function addStore(assets, src) {
  const data = (file) => readFile(join(src, 'appstore', file))
  const summary = JSON.parse(await data('profile.json')).summary
  const listing = format((await data('listing.md')).toString())
  const terms = format((await data('terms.md')).toString())
  const shots = [
    'The 40-space circuit and opening dice in solo practice',
    'Four-player WebRTC waiting room with table chat',
    'BitShares, Hive and EOS holdings in Shares practice',
    'Buying four Hive shares with a live pool quote',
    'Net winnings after a ranked game and the free OPLY faucet',
    'The Rocket to the Moon Chance card',
  ]
  for (const f of ['icon', 'banner'])
    assets.set('/' + f + '.svg', ['image/svg+xml', await data(f + '.svg')])
  for (const i of shots.keys()) {
    const name = 'screenshot-' + (i + 1) + '.webp'
    assets.set('/' + name, ['image/webp', await data('screenshots/' + name)])
  }
  assets.set('/store.css', [
    'text/css',
    (await readFile(join(src, 'src/fonts.css'))).toString() +
      `
  *{box-sizing:border-box}body{margin:0;background:radial-gradient(ellipse at 50% 0,#201a3d,transparent 750px),#0d0d1c;color:#f7f6ff;font:500 16px/1.55 Body,system-ui,sans-serif}main{width:min(1110px,92%);margin:auto;padding:28px 0 65px}
  header,.identity,.players,nav{display:flex;align-items:center;gap:12px}header{justify-content:space-between;margin-bottom:20px;color:#c6c4e0;font-size:14px}
  header strong{font:700 16px Space,system-ui;color:white}header i{display:inline-block;width:8px;height:8px;border-radius:100%;background:#53e1c2;box-shadow:0 0 16px #53e1c2;margin-right:7px}
  article{background:#171333 url(/banner.svg) center right/100% 100% no-repeat;padding:4.8%;border:1px solid #a894fb44;border-radius:27px;min-height:min(37.5vw,460px);display:flex;flex-direction:column;justify-content:center}
  .identity{font:700 14px Space;color:#d4ccff}.identity img{width:43px;border-radius:24%}h1{font:900 clamp(29px,4.45vw,54px)/1.08 Display,system-ui;margin:20px 0 9px;text-transform:uppercase;letter-spacing:-.02em}
  article p{max-width:45%;font-size:18px;line-height:1.4;color:#e2def5;margin:4px 0 22px}
  a{color:#e4dcff;text-decoration:none}a:focus-visible,summary:focus-visible{outline:3px solid #ffd16a;outline-offset:3px}
  nav a,.players a{font-weight:800;border-radius:13px;border:1px solid #a98eff4a;padding:10px 21px;background:#2c254d}nav a:first-child{color:white;background:linear-gradient(#a079ff,#7047e3);box-shadow:0 4px #5435ac}
  a:hover{filter:brightness(1.2)}h2{font:700 25px Space,system-ui;margin:0 0 13px}h3{font-size:18px;color:white;margin:1.5em 0 .4em}
  section,details{margin:30px auto 0}#table{background:#1c1b32;border-radius:21px;padding:24px 28px;display:flex;align-items:center;gap:24px;justify-content:space-between;border:1px solid #ffffff12}
  #table p{margin:0;color:#c0beda;font-size:14px;max-width:460px}#table h2{font-size:21px;margin-bottom:6px}
  .players{flex-wrap:wrap;gap:8px;flex:none}.players a{font:700 14px Space,system-ui;padding:11px 15px;background:#1c2d39;color:#72f2da;border-color:#68e6cd3d}
  .shots{display:flex;gap:15px;overflow:auto;scroll-snap-type:x mandatory;padding:0 0 12px;scrollbar-color:#493b71 transparent}.shots a{flex:0 0 43%;scroll-snap-align:start}
  .shots img{border:1px solid #393352;border-radius:15px;display:block;width:100%;height:auto}
  section.copy,details{max-width:810px;margin-left:0;color:#c7c6dc}summary{cursor:pointer;color:#ac98ff;font-weight:700}li+li{margin-top:8px}
  @media(max-width:930px){#table{align-items:flex-start;flex-direction:column;gap:14px}.shots a{flex-basis:72%}article{background-size:100% auto;min-height:unset}article p{font-size:16px}nav a{font-size:14px;padding:8px 14px}}
  @media(max-width:670px){main{padding-top:16px}header{font-size:12px;gap:5px}header strong{font-size:14px}article{background-size:115% auto;background-position:100% top;padding:6%}article p{max-width:100%;margin:9px 0 19px}.identity{font-size:12px;max-width:43%}.identity img{width:35px}h1{margin-top:25vw;font-size:clamp(22px,9vw,48px)}#table{padding:19px}.players{display:grid;grid-template-columns:1fr 1fr;width:100%}.players a{text-align:center}.shots a{flex-basis:92%}section{margin-top:22px}}
  `,
  ])
  assets.set('/', [
    'text/html',
    `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Coinopoly · PsiDE Games</title><link rel="icon" href="/icon.svg"><link rel="stylesheet" href="/store.css"></head>
  <body><main><header><strong>PsiDE &nbsp; / &nbsp; Games</strong><span><i></i> Local test ledger</span></header>
  <article><div class="identity"><img src="/icon.svg" alt="">@cryptopoly</div><h1>Coinopoly</h1><p>${escape(summary)}</p><nav><a href="http://home.oply.localhost:4916/@cryptopoly/">Play in Home</a><a href="#table">Multiplayer</a></nav></article>
  <section id="table"><div><h2>Start a private table</h2><p>Open a tab for each player. Choose Invite in the host’s tab and enter the other names, separated by commas. All funds here are disposable test tokens.</p></div><div class="players">${['alice', 'bob', 'carol', 'door'].map((name) => `<a target="_blank" rel="noopener" href="http://home.${name==='alice'?'oply':name}.localhost:4916/@cryptopoly/">@${name} ↗</a>`).join('')}</div></section>
  <section><h2>Inside the game</h2><div class="shots">${shots.map((alt, i) => `<a href="/screenshot-${i + 1}.webp" target="_blank" rel="noopener"><img src="/screenshot-${i + 1}.webp" alt="${alt}" width="1280" height="800"></a>`).join('')}</div></section>
  <section class="copy"><h2>How it plays</h2>${listing}</section><details><summary>Test terms and privacy</summary>${terms}</details></main></body></html>`,
  ])
}

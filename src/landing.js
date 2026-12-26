import { lunarMap } from './lunar.js'
import { icon } from './icons.js'
import { portraits } from './sprites.js'
import { PIECES } from './engine.js'

// A title illustration, with the same lunar relief and rocket as the board.
// The title screen never needs a WebGL context, dice seeds or a game timer.
function skyline(canvas) {
  const c = canvas.getContext('2d')
  c.scale(2, 2)
  let seed = 42
  const random = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296
  const glow = c.createRadialGradient(370, 206, 93, 370, 206, 316)
  glow.addColorStop(0, '#9467ffcc')
  glow.addColorStop(.56, '#6237e03a')
  glow.addColorStop(1, '#32137900')
  c.fillStyle = glow
  c.fillRect(0, 0, 740, 420)
  for (let i=0; i<205; i++) {
    const x=random()*740, y=random()*334
    c.fillStyle = i%6 ? '#c2b7ff' : '#7dfff1'
    c.globalAlpha = .22+random()*.74
    const w = .6 + random()**3*2
    c.fillRect(x,y,w,w)
    if (i%13===0) {
      c.fillRect(x-3,y,7,1)
      c.fillRect(x,y-4,1,9)
    }
  }
  c.globalAlpha = 1
  for (let i=0; i<3; i++) {
    c.beginPath()
    c.ellipse(370,196,292+i*23,77+i*16,-.36,0,2*Math.PI)
    c.lineWidth=i===0?1.25:.8
    c.strokeStyle=['#a699f07a','#90bafc47','#c0b0fc36'][i]
    c.stroke()
  }
  c.drawImage(lunarMap(true),226,46,288,288)
  for (let j=0; j<3; j++) {
    for (let x=16; x<724;) {
      const w=10+Math.floor(random()*24)
      const y=340-(30+random()*115)*(1-Math.abs(x-370)/530)+j*24
      c.fillStyle = ['#4d3393','#291f5c','#14132e'][j]
      c.fillRect(x,y,w,406-y)
      if (random()>.48) {
        c.fillRect(x+3,y-7,w-6,9)
        c.fillRect(x+w/2,y-19,1.5,17)
        c.fillStyle='#fb739f'
        c.fillRect(x+w/2,y-20,2.4,2.4)
      }
      c.fillStyle = ['#8d8bff','#d2a3fa','#55f9f5','#e974a7','#ffc49a'][Math.floor(random()*5)]
      for(let a=x+3; a<x+w-2; a+=5)
        for(let b=y+5; b<367; b+=7)
          if(random()>.53) c.fillRect(a,b,2,3)
      x+=w+2
    }
  }
  c.globalCompositeOperation='destination-in'
  const fade=c.createLinearGradient(0,0,0,420)
  fade.addColorStop(0,'#fff0')
  fade.addColorStop(.11,'#fff')
  fade.addColorStop(.64,'#fff')
  fade.addColorStop(.95,'#fff0')
  c.fillStyle=fade
  c.fillRect(0,0,740,420)
}

export function welcome(node, piece) {
  node.innerHTML = `
    <section class="launch-art" aria-label="Coinopoly">
      <div class="launch-sky">
        <canvas width="1480" height="840" aria-hidden="true"></canvas>
        <div class="launch-rocket" aria-hidden="true"><img src="${portraits[3]}" alt=""></div>
        <h1>COINOPOLY</h1>
      </div>
      <div class="launch-pawns">
        <h2>Choose your piece</h2>
        <div role="group" aria-label="Your game piece">${PIECES.map((name,id)=>
          `<button data-do="pickPawn" data-id="${id}" aria-pressed="${piece===id}"><img src="${portraits[id]}" alt="">${name}</button>`
        ).join('')}</div>
      </div>
    </section>
    <section class="launch-menu" aria-labelledby="launch-title">
      <div class="launch-head"><h2 id="launch-title">Choose a game</h2><span>1–4 players</span></div>
      <div id="launch-save" role="status"></div>
      <div class="launch-solo">
        <div class="launch-count" role="group" aria-label="Computer opponents">
          <span>Computer opponents</span>
          ${[1,2,3].map(n=>`<button data-do="pickCount" data-id="${n}" aria-pressed="${n===3}">${n}</button>`).join('')}
        </div>
        <button class="primary" data-do="mode-solo">${icon('bot',22)}Play solo${icon('arrow-right',20)}</button>
      </div>
      <div id="launch-modes"></div>
    </section>`
  skyline(node.querySelector('canvas'))
}

export function choice(action, symbol, label, note) {
  return `<button class="launch-mode" data-do="${action}"><i>${icon(symbol,23)}</i>
    <span><strong>${label}</strong><small>${note}</small></span>${icon('chevron-right',18)}</button>`
}

export function gameModes({ connected, local, manual, ranked, oply }) {
  const modes=[]
  if (connected) {
    modes.push(choice('playFriends','user-round-plus','Invite friends',oply?'Practice, free OPLY or a wallet game':ranked?'Practice, ranked OPLY or a wallet game':'Invite up to three accounts by name'))
    modes.push(choice('findGame','globe','Public lobby','Host a table or join with a room code'))
  }
  if (local) modes.push(choice('playLocal','radio','Local network','Host or join a game on the same Wi-Fi'))
  if (manual && !connected) {
    modes.push(choice('playHost','radio-tower','Host a game','Create an invitation for a friend'))
    modes.push(choice('playGuest','link-2','Join a game','Paste an invitation from the host'))
  }
  if (!modes.length) modes.push(choice('tryIPO','chart-pie','Shares practice','Start with BitShares, Hive and EOS'))
  return modes.join('')
}

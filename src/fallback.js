import { lastPrice } from './share-prices.js'
import { shareFlashes } from './share-flash.js'
import { portraits as avatars } from './sprites.js'
// Canvas fallback for machines without a usable WebGL2 context. The table
// surface is cached separately from the projected dice and moving pieces.
import { BOARD } from './engine.js'
import { arenaArt, tileArt, pipArt, colors, canvas, moonFlight } from './art.js'
import { sound } from './audio.js'

const pi = Math.PI
const box = (c, x, y, w, h, r, color) => {
  c.beginPath()
  c.roundRect(x, y, w, h, r)
  c.fillStyle = color
  c.fill()
}
function animate(duration, draw) {
  if (!(duration > 0)) {
    draw(1)
    return Promise.resolve()
  }
  return new Promise((resolve) => {
    const start = performance.now()
    function tick(now) {
      const t = Math.max(0, Math.min(1, (now - start) / duration))
      draw(t)
      if (t === 1) resolve()
      else requestAnimationFrame(tick)
    }
    requestAnimationFrame(tick)
  })
}

// Positions are expressed in tile units.
const edgeLength = BOARD.length / 4
const side = edgeLength + 1
const field = side - 2
function coord(i) {
  const n = i % edgeLength
  const edge = Math.floor(i / edgeLength)
  return {
    x: [0, n, edgeLength, edgeLength - n][edge] + 0.5,
    y: [edgeLength - n, 0, n, edgeLength][edge] + 0.5,
  }
}
function slot(i, positions) {
  const group = positions.map((v, j) => (v === positions[i] ? j : -1)).filter((j) => j >= 0)
  const n = group.length,
    index = group.indexOf(i)
  const { x, y } = coord(positions[i])
  return {
    x: x + (n === 1 || (n === 3 && index === 2) ? 0 : ((index % 2) - 0.5) * 0.42),
    y: y - 0.145 + (n > 2 ? (Math.floor(index / 2) - 0.5) * 0.325 : 0),
    size: n === 1 ? 0.64 : n === 2 ? 0.5 : 0.36,
  }
}

// Rotate each of the six cube faces, then project its two in-plane axes
// onto the canvas. The endpoint rotations place the authenticated face up.
const targets = [null, [0, 0], [pi / 2, 0], [0, -pi / 2], [0, pi / 2], [-pi / 2, 0], [pi, 0]]
const cube = [
  [
    [0, 0, 1],
    [1, 0, 0],
    [0, 1, 0],
  ],
  [
    [0, 1, 0],
    [1, 0, 0],
    [0, 0, -1],
  ],
  [
    [1, 0, 0],
    [0, 1, 0],
    [0, 0, 1],
  ],
  [
    [-1, 0, 0],
    [0, -1, 0],
    [0, 0, 1],
  ],
  [
    [0, -1, 0],
    [1, 0, 0],
    [0, 0, 1],
  ],
  [
    [0, 0, -1],
    [1, 0, 0],
    [0, -1, 0],
  ],
]
function drawDie(c, images, index, before, face, t, tilt, size) {
  const sign = index ? 1 : -1
  const u = 1 - (1 - t) ** 2
  const ax = targets[before][0] * (1 - u) + (targets[face][0] + 4 * pi) * u
  const ay = targets[before][1] * (1 - u) + (targets[face][1] + 2 * pi * sign) * u
  const az = sign * (0.29 + u * 2 * pi)
  const rotation = ([x, y, z]) => {
    ;[y, z] = [y * Math.cos(ax) - z * Math.sin(ax), z * Math.cos(ax) + y * Math.sin(ax)]
    ;[x, z] = [x * Math.cos(ay) + z * Math.sin(ay), z * Math.cos(ay) - x * Math.sin(ay)]
    ;[x, y] = [x * Math.cos(az) - y * Math.sin(az), y * Math.cos(az) + x * Math.sin(az)]
    return [x, y * Math.cos(tilt) - z * Math.sin(tilt), z * Math.cos(tilt) + y * Math.sin(tilt)]
  }
  const faces = cube
    .map((f, i) => ({ axes: f.map(rotation), image: images[i] }))
    .filter((f) => f.axes[0][2] > 0.0001)
    .sort((a, b) => a.axes[0][2] - b.axes[0][2])
  c.save()
  c.scale(size, size)
  const path = []
  for (const {
    axes: [n, x, y],
  } of faces) {
    for (const a of [-1, 1])
      for (const b of [-1, 1]) {
        path.push([(n[0] + x[0] * a + y[0] * b) / 2, (n[1] + x[1] * a + y[1] * b) / 2])
      }
  }
  path.sort(([x, y], [x2, y2]) => x - x2 || y - y2)
  const edge = (points) => {
    const line = []
    for (const p of points) {
      while (line.length > 1) {
        const a = line[line.length - 2],
          b = line[line.length - 1]
        if ((b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]) > 1e-7) break
        line.pop()
      }
      line.push(p)
    }
    return line.slice(0, -1)
  }
  const hull = edge(path).concat(edge(path.reverse()))
  const cut = (a, b) => {
    const dx = b[0] - a[0],
      dy = b[1] - a[1]
    const k = Math.min(0.5, 0.158 / Math.hypot(dx, dy))
    return [a[0] + dx * k, a[1] + dy * k]
  }
  c.beginPath()
  for (let i = 0; i < hull.length; i++) {
    const corner = hull[i]
    const from = cut(corner, hull[(i + hull.length - 1) % hull.length])
    const to = cut(corner, hull[(i + 1) % hull.length])
    if (i) c.lineTo(...from)
    else c.moveTo(...from)
    c.quadraticCurveTo(...corner, ...to)
  }
  c.closePath()
  c.fillStyle = '#e5dafa'
  c.fill()
  c.clip()
  for (const {
    axes: [n, x, y],
    image,
  } of faces) {
    c.save()
    c.transform(x[0], x[1], y[0], y[1], n[0] / 2, n[1] / 2)
    c.drawImage(image, -0.5, -0.5, 1, 1)
    c.fillStyle = 'rgba(68,44,110,' + (0.5 * (1 - n[2]) + 0.06 * n[0]) + ')'
    c.fillRect(-0.5, -0.5, 1, 1)
    c.restore()
  }
  c.restore()
}

export function canvasBoard(host, onPick) {
  const c = canvas(1),
    surface = c.canvas
  host.prepend(surface)
  const arena = arenaArt()
  let picks = [0, 1, 2, 3]
  const portraits = avatars.map((src) => {
    const img = new Image()
    img.onload = () => draw()
    img.src = src
    return img
  })
  const pips = [1, 2, 3, 4, 5, 6].map(pipArt)
  const table = canvas(1)
  const tiles = BOARD.map(() => ({ key: '', art: null }))
  let width = 0,
    height = 0,
    left = 0,
    top = 0,
    dx = 0,
    dy = 0,
    scale = 1
  let overhead = false,
    hovered = -1,
    positions = [],
    moving = null,
    busy = false
  let faces = [5, 3],
    previous = faces,
    flight = 1
  const limits = []
  const flashes = shareFlashes(host, id => BOARD[id].name, id => {
    const { x, y, w, h } = limits[id]
    return [{x,y},{x:x+w,y},{x:x+w,y:y+h},{x,y:y+h}]
  })
  function tileAt(x, y) {
    return { x: left + x * dx, y: top + y * dy }
  }
  function drawTable() {
    if (!width || !height) return
    const k = dx / 160
    const w = side * dx,
      h = side * dy
    const depth = overhead ? 1 : 10
    table.setTransform(scale, 0, 0, scale, 0, 0)
    table.clearRect(0, 0, width, height)
    for (const [y, col] of [
      [depth + 9, '#0c0a20'],
      [depth + 4, '#6b47e9'],
      [depth, '#382260'],
      [2, '#8e78cb'],
      [0, '#262140'],
    ]) {
      box(table, left - 10 * k, top + (y - 10) * k, w + 20 * k, h + 20 * k, 18 * k, col)
    }
    table.drawImage(arena, left + dx, top + dy, field * dx, field * dy)
    for (const { id } of BOARD) {
      const { x, y } = coord(id)
      const a = left + (x - 0.5) * dx + 2.5 * k
      const b = top + (y - 0.5) * dy + (hovered === id ? -2.5 : 2.5) * k
      const w = dx - 5 * k,
        h = dy - 6 * k
      const tile = tiles[id]
      limits[id] = { x: a, y: b, w, h }
      box(table, a, b + (overhead ? 1 : 3) * k, w, h, 10 * k, tile.edge || '#524d73')
      if (tile.art) {
        table.save()
        box(table, a, b, w, h, 9 * k, '#181629')
        table.clip()
        table.drawImage(tile.art, a, b, w, h)
        if (hovered === id) {
          table.fillStyle = '#ffffff24'
          table.fillRect(a, b, w, h)
          table.lineWidth = 3 * k
          table.strokeStyle = '#e7dcff'
          table.stroke()
        }
        table.restore()
      }
    }
    flashes.position()
  }
  function draw() {
    if (!width || !height) return
    c.setTransform(1, 0, 0, 1, 0, 0)
    c.clearRect(0, 0, surface.width, surface.height)
    c.drawImage(table.canvas, 0, 0)
    c.setTransform(scale, 0, 0, scale, 0, 0)
    const orbiter = portraits[3]
    if (orbiter.complete && orbiter.naturalWidth) {
      const u=(flight+.67)%1
      const size=dx*1.46*Math.min(1,u*7,(1-u)*7)
      c.save()
      c.translate(left+dx*(side/2+(u-.5)*5),top+dy*(2.6-(u-.5)*1.26))
      c.rotate(.65)
      c.drawImage(orbiter,-size/2,-size/2,size,size)
      c.restore()
    }
    for (let i = 0; i < positions.length; i++) {
      if (moving?.burn && moving.i===i) continue
      const m = moving?.i === i ? moving : slot(i, positions)
      const { x, y } = tileAt(m.x, m.y)
      const size = dx * m.size
      c.save()
      c.shadowBlur = 7 * scale
      c.shadowColor = '#0b091a'
      c.shadowOffsetY = 4 * scale
      const img = portraits[picks[i]]
      const base = y + size * 0.3 - (m.hop || 0) * dy
      c.beginPath()
      c.ellipse(x, base, size * 0.35, size * 0.13, 0, 0, 2 * pi)
      c.fillStyle = '#211740'
      c.fill()
      c.strokeStyle = colors[i]
      c.lineWidth = Math.max(1, size * 0.04)
      c.stroke()
      c.shadowBlur = 0
      if (img.complete && img.naturalWidth)
        c.drawImage(img, x - size / 2, base - size * 0.83, size, size)
      c.restore()
    }
    for (let i = 0; i < 2; i++) {
      const sign = i ? 1 : -1
      const wave = Math.sin(pi * flight)
      const { x, y } = tileAt(
        side / 2 + sign * (0.48 + 0.65 * wave * wave),
        side / 2 + 0.13 + sign * 0.053 + sign * wave * 0.23,
      )
      const size = dx * 0.58
      const jump = 0.94 * Math.abs(Math.sin(4 * pi * flight)) * (1 - flight) ** 1.55
      c.save()
      c.translate(x, y)
      c.shadowColor = '#060315'
      c.shadowBlur = 15 * scale
      box(c, -size * 0.57, size * 0.05, size * 1.15, size * 0.52, size * 0.27, '#08031a99')
      c.shadowBlur = 0
      c.translate(0, -jump * dy)
      drawDie(
        c,
        pips,
        i,
        previous[i],
        faces[i],
        flight,
        overhead ? 0.018 : 0.47,
        size * (1 + 0.16 * jump),
      )
      c.restore()
    }
    if (moving?.burn) drawLaunch(moving)
  }
  function drawLaunch({i,x,y,burn,pitch,height,flicker,size}) {
    const p=tileAt(x,y)
    const length=dx*(1.09+height*0.68)*burn
    c.save()
    c.translate(p.x,p.y-length*0.05)
    c.save()
    c.rotate(pitch)
    c.scale(length,length)
    c.shadowBlur=15*scale
    c.shadowColor='#ff8619'
    const jet=(width,tail,color)=>{
      c.fillStyle=color
      c.beginPath()
      c.moveTo(-width,0.27)
      c.lineTo(width,0.27)
      c.lineTo(0,0.27+flicker*tail)
      c.fill()
    }
    jet(0.105,0.66,'#ff8a28')
    jet(0.061,0.42,'#fff8ac')
    for(let j=0;j<18;j++){
      const age=(moving.t*3.3+j/18)%1
      c.fillStyle=j%3?'#ffad41':'#fffcaf'
      c.beginPath()
      c.arc((0.06+age*0.15)*Math.sin(13*j),0.36+age,0.032*(1-age),0,2*pi)
      c.fill()
    }
    c.shadowBlur=0
    c.rotate(-0.46)
    const rocket=portraits[3]
    if(rocket.complete && rocket.naturalWidth)c.drawImage(rocket,-0.5,-0.5,1,1)
    c.restore()
    if(picks[i]!==3 || burn<0.65) {
      const passenger=portraits[picks[i]]
      const k=dx*size*(1-burn)+0.34*length
      c.beginPath()
      c.arc(0,0,0.45*k,0,pi*2)
      c.fillStyle='#24294f'
      c.fill()
      c.lineWidth=k*0.06
      c.strokeStyle=colors[i]
      c.stroke()
      if(passenger.complete && passenger.naturalWidth)c.drawImage(passenger,-k/2,-k/2,k,k)
    }
    c.restore()
  }
  function resize() {
    width = host.clientWidth
    height = host.clientHeight
    if (!width || !height) return
    scale = Math.min(2.25, Math.max(1.25, devicePixelRatio))
    for (const el of [surface, table.canvas]) {
      el.width = Math.round(width * scale)
      el.height = Math.round(height * scale)
    }
    const ratio = overhead ? 1.226 : 1.42
    dx = Math.min(width / (side + 0.35), (height * ratio) / (side + 0.5))
    dy = dx / ratio
    left = (width - side * dx) / 2
    top = (height - side * dy) / 2 - (overhead ? 0.01 : 0.063) * dy
    host.style.setProperty('--field', field * dx + 'px')
    host.style.setProperty('--field-h', field * dy + 'px')
    host.style.setProperty('--action-top', ((top + (1 + 0.78 * field) * dy) * 100) / height + '%')
    drawTable()
    draw()
  }
  function refresh(s, pieces = s.players.map((_, i) => i)) {
    picks = pieces
    positions = s.players.map((p) => p.position)
    faces = s.dice[0] ? s.dice.slice() : [5, 3]
    previous = faces
    flight = 1
    surface.dataset.faces = faces.join(',')
    let changed = false
    tiles.forEach((tile, id) => {
      const t = s.tiles[id]
      const price = lastPrice(s,id)
      const key = JSON.stringify([t, s.players[t.owner]?.name, price])
      if (key === tile.key) return
      tile.key = key
      tile.art = tileArt(id, t, s.players, 260, 212, true, price)
      tile.edge = t.mortgaged ? '#716c78' : colors[t.owner] || '#524d73'
      changed = true
    })
    if (changed) drawTable()
    draw()
  }
  function pick(e) {
    const box = surface.getBoundingClientRect()
    const px = ((e.clientX - box.left) * width) / box.width
    const py = ((e.clientY - box.top) * height) / box.height
    return limits.findIndex((r) => px >= r.x && px <= r.x + r.w && py >= r.y && py <= r.y + r.h)
  }
  function hover(id) {
    if (busy || hovered === id) return
    hovered = id
    surface.style.cursor = id < 0 ? 'default' : 'pointer'
    drawTable()
    draw()
  }
  surface.addEventListener('pointermove', (e) => {
    if (e.pointerType === 'mouse') hover(pick(e))
  })
  surface.addEventListener('pointerleave', () => hover(-1))
  surface.addEventListener('click', (e) => {
    const id = pick(e)
    if (!busy && id >= 0) onPick(id)
  })
  async function roll(prev, s, speed = 1) {
    hover(-1)
    busy = true
    previous = faces
    faces = s.dice.slice()
    sound('dice')
    await animate(1500 * speed, (t) => {
      flight = t
      draw()
    })
    surface.dataset.faces = faces.join(',')
    if (prev.phase === 'order') {
      busy = false
      return
    }
    const i = prev.turn,
      from = positions[i],
      final = s.players[i].position
    const count = s.card?.title === 'Double Spend Attack' ? 0 : faces[0] + faces[1]
    if (from !== final || !prev.players[i].locked) {
      const steps = count + Number(final !== (from + count) % BOARD.length)
      for (let j = 1; j <= steps; j++) {
        const a = slot(i, positions)
        positions[i] = j > count ? final : (from + j) % BOARD.length
        const b = slot(i, positions)
        if(j>count && s.card?.rocket){
          const topRow=a.y<1
          surface.dataset.launch='moon'
          if(speed>0.3)sound('launch')
          try {
            await animate(1720*speed,t=>{
              const frame=moonFlight(t,topRow)
              const {u,height}=frame
              moving={i,t,...frame,
                x:a.x+(b.x-a.x)*u,
                y:a.y+(b.y-a.y)*u+height*(topRow?1.86:-2.46),
                size:a.size+(b.size-a.size)*u,
              }
              draw()
            })
          } finally {
            delete surface.dataset.launch
          }
          continue
        }
        if (speed > 0.4) sound('jump')
        await animate((j > count ? 270 : 94) * speed, (t) => {
          moving = {
            i,
            x: a.x + (b.x - a.x) * t,
            y: a.y + (b.y - a.y) * t,
            size: a.size + (b.size - a.size) * t,
            hop: 0.34 * Math.sin(pi * t),
          }
          draw()
        })
      }
    }
    moving = null
    sound('land')
    busy = false
    draw()
  }
  new ResizeObserver(resize).observe(host)
  resize()
  return {
    avatars,
    trades: flashes.trades,
    clearTrades: flashes.clearTrades,
    refresh,
    roll,
    resize,
    view: () => {
      overhead = !overhead
      resize()
    },
  }
}

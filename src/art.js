import { priceText } from './share-prices.js'
import { lunarMap } from './lunar.js'
// Original vector textures. Coordinates are in the local surface's design units.
import { BOARD, GROUPS, boardSlot, boardFor, setsFor } from './engine.js'
export const colors = ['#38e2dd', '#ff9964', '#ffe364', '#c88bff']
// Both renderers use the same launch, coast and braking sequence. Bend the
// route from the top row into the arena so its arc stays inside the camera.
export function moonFlight(t, topRow) {
  const smooth = (x) => x * x * (3 - 2 * x)
  const u = smooth(t)
  const height = 4 * u * (1 - u)
  const burn = smooth(Math.min(1, t * 6, (1 - t) * 6))
  const pitch = (topRow ? 1.56 : 1.1) + u * 0.73
  return { u, height, burn, pitch: pitch * burn, flicker: 0.87 + 0.13 * Math.sin(88 * t) }
}
export function canvas(w, h = w, scale = 1) {
  const a = document.createElement('canvas')
  a.width = Math.floor(w * scale)
  a.height = Math.floor(h * scale)
  const c = a.getContext('2d')
  c.scale(scale, scale)
  c.lineCap = 'round'
  c.lineJoin = 'round'
  c.textAlign = 'center'
  c.textBaseline = 'middle'
  return c
}
function box(c, x, y, w, h, r, color) {
  c.beginPath()
  c.roundRect(x, y, w, h, r)
  c.fillStyle = color
  c.fill()
}
function line(c, points, width, color, solid = false) {
  c.beginPath()
  for (const [x, y] of points) c.lineTo(x, y)
  if (solid) {
    c.closePath()
    c.fillStyle = color
    c.fill()
  } else {
    c.lineWidth = width
    c.strokeStyle = color
    c.stroke()
  }
}
function disc(c, x, y, r, color, stroke = 0) {
  c.beginPath()
  c.arc(x, y, r, 0, Math.PI * 2)
  if (stroke) {
    c.lineWidth = stroke
    c.strokeStyle = color
    c.stroke()
  } else {
    c.fillStyle = color
    c.fill()
  }
}
function text(c, t, x, y, size, color = '#fff', font = 'Space', weight = 700, maxWidth) {
  c.font = weight + ' ' + size + 'px ' + font + ', sans-serif'
  c.fillStyle = color
  c.fillText(t, x, y, maxWidth)
}
function grad(c, x, y, X, Y, ...colors) {
  const g = c.createLinearGradient(x, y, X, Y)
  colors.forEach((color, i) => g.addColorStop(i / (colors.length - 1), color))
  return g
}
function aura(c, x, y, r, hex) {
  const g = c.createRadialGradient(x, y, 1, x, y, r)
  g.addColorStop(0, hex)
  g.addColorStop(1, hex.slice(0, 7) + '00')
  disc(c, x, y, r, g)
}
function poly(c, n, r, s = 0) {
  return Array.from({ length: n + 1 }, (_, i) => [
    Math.cos((2 * Math.PI * i) / n + s) * r,
    Math.sin((2 * Math.PI * i) / n + s) * r,
  ])
}
function path(c, d, color, stroke = 0) {
  if (stroke) {
    c.strokeStyle = color
    c.lineWidth = stroke
    c.stroke(new Path2D(d))
  } else {
    c.fillStyle = color
    c.fill(new Path2D(d))
  }
}
const coins = {
  BTS: '#1aaef7',
  HIVE: '#eb2841',
  EOS: '#151724',
  BTC: '#ff9418',
  BCH: '#10be99',
  BNB: '#f6bb08',
  TRX: '#e93647',
  NMC: '#2874ba',
  XMR: '#ff7320',
  ZEC: '#ffbd43',
  CB: '#1d5fff',
  KRAKEN: '#8055f0',
  BULLISH: '#03a788',
  MTGOX: '#c33345',
  FOUNDRY: '#1f5f75',
  ANTPOOL: '#f36a30',
  ETH: '#6d8aff',
  SOL: '#141329',
  LTC: '#427ee8',
  DOGE: '#d5a840',
  AVAX: '#f0444c',
  POL: '#8450ef',
  ARB: '#203859',
  PPC: '#3aab64',
  ATOM: '#262553',
  DOT: '#e60079',
  LINK: '#345de6',
  XRP: '#131a26',
  XLM: '#152733',
  ALGO: '#0b0d14',
  ADA: '#1567dc',
  NEAR: '#10121b',
  SUI: '#53adef',
}
// Token glyphs are drawn with simple geometric paths and text. No linked logo files.
export function coin(c, t, x, y, r) {
  c.save()
  c.translate(x, y)
  c.scale(r / 50, r / 50)
  const s = t.symbol,
    white = '#fff',
    p = (d, w = 0, col = white) => path(c, d, col, w)
  if (s) {
    const bg = coins[s]
    aura(c, 0, 0, 73, bg + '5f')
    disc(c, 0, 4, 51, '#090919bd')
    disc(c, 0, 0, 50, bg)
    disc(c, 0, 0, 49, grad(c, 0, -50, 0, 50, '#ffffff65', '#ffffff08', '#00000019'), 2)
    switch (s) {
      case 'BTS':
        p('M-6 -35A35 35 0 0 0 -6 35L-6 15A16 16 0 0 1 -6 -15Z')
        p('M0 -35V-16L26 -28Q16 -37 0 -35M0 35V15L26 29Q15 36 0 35')
        p('M-2 -11L31 -23Q44 -1 31 23L-3 11Q-16 0 -2 -11Z')
        break
      case 'HIVE':
        p(
          'M-18 -33H-2L-19 0L-2 33H-18L-36 0ZM6 -33H18L36 -2H20L10 -19H-1ZM6 33H18L36 2H20L10 19H-1Z',
        )
        break
      case 'EOS':
        p(
          'M0 -39L21 -11L29 23L0 37L-29 23L-21 -11ZM0 -39L-16 23H16ZM-21 -11L16 23L0 37L-16 23L21 -11M-29 23H29',
          4.4,
        )
        break
      case 'CB':
        disc(c, 0, 0, 34, white)
        box(c, -14, -14, 28, 28, 3, bg)
        break
      case 'KRAKEN':
        p(
          'M-35 23V0A35 35 0 0 1 35 0V23Q35 35 25 28V12Q20 5 16 12V25Q10 35 5 25V12Q0 6 -5 12V25Q-10 35 -16 25V12Q-20 5 -25 12V28Q-35 35 -35 23Z',
        )
        break
      case 'MTGOX':
        p('M-36 23L-14 -22L-2 -5L12 -30L37 23H20L11 1L-1 23L-14 5L-22 23Z')
        break
      case 'BULLISH':
        p('M-36 -29Q-27 -8 -12 -15H12Q27 -8 36 -29Q38 -4 21 1L12 28H-12L-21 1Q-38 -4 -36 -29Z')
        p('M-11 8L1 -3L11 5M1 -3V17',5,bg)
        break
      case 'ANTPOOL':
        p('M-27 25L-1 -26L26 25M-12 8H15', 10)
        p('M-6 -18L-19 -35M6 -18L19 -35', 4)
        break
      case 'FOUNDRY':
        p('M-24 -30H27L20 -15H-8V-7H12L6 8H-8V31H-24Z')
        break
      case 'BNB': {
        const b = white
        p('M-23 -13L0 -36L23 -13L14 -5L0 -19L-14 -5ZM-23 13L0 36L23 13L14 5L0 19L-14 5Z', 0, b)
        for (const x of [-29, 0, 29])
          line(
            c,
            [
              [x, -9],
              [x + 9, 0],
              [x, 9],
              [x - 9, 0],
            ],
            0,
            b,
            true,
          )
        break
      }
      case 'TRX':
        p('M-33 -32L22 -20L35 -7L-5 36ZM-33 -32L5 -2L22 -20M35 -7L5 -2L-5 36Z', 4)
        break
      case 'PPC':
        p('M-20 34V-3Q-19 -30 30 -31Q36 19 -9 15V34Z')
        p('M-12 11Q-4 -4 21 -22Q3 -4 -1 11Z', 0, bg)
        break
      case 'NMC':
        c.transform(1, 0, -0.18, 1, 0, 0)
        p('M-26 25V-24H-12L11 6V-24H25V25H12L-12 -5V25Z')
        p('M-22 -34V-20M21 21V34', 6)
        break
      case 'XMR':
        p('M-42 13H-27V-22L0 5L27 -22V13H42L37 24H16V4L0 20L-16 4V24H-37Z')
        p('M-34 29H-11V16L0 27L11 16V29H34Q0 63 -34 29', 0, '#5c6272')
        break
      case 'ZEC':
        p('M-21 -25H21V-15L-5 12H21V25H-21V14L6 -13H-21Z', 0, '#292035')
        p('M0 -34V-24M0 24V34', 8, '#292035')
        break
      case 'BCH':
      case 'BTC':
        c.rotate(s === 'BTC' ? 0.23 : -0.28)
        p('M-24 -28H5C30 -28 30 -6 19 -2C36 4 28 28 8 28H-24L-22 20H-16V-20H-24Z')
        p('M-4 -20H2C18 -20 18 -5 2 -5H-4ZM-4 3H4C21 3 20 20 4 20H-4Z', 0, bg)
        p('M-8 -34V-25M4 -34V-25M-8 25V34M4 25V34', 5)
        break
      case 'ETH':
        p('M0 -37L-22 0L0 13L22 0Z')
        p('M0 -37V13L22 0Z', 0, '#c6d5ff')
        p('M-22 5L0 36L22 5L0 18Z')
        p('M0 36L22 5L0 18Z', 0, '#ccd7ff')
        p('M0 -9L22 0L0 13L-22 0Z', 0, '#4552a340')
        break
      case 'LTC':
      case 'DOGE':
        if (s !== 'DOGE') c.transform(1, 0, -0.22, 1, 0, 0)
        text(c, s === 'DOGE' ? 'Ð' : 'Ł', 0, 4, 65, white, 'Arial', 900)
        break
      case 'SOL':
        for (let i = 0; i < 3; i++) {
          c.save()
          c.translate(0, (i - 1) * 19)
          c.scale(i === 1 ? -1 : 1, 1)
          line(
            c,
            [
              [-30, 6],
              [-19, -6],
              [30, -6],
              [19, 6],
            ],
            0,
            ['#30f6bc', '#7597ef', '#c761fd'][i],
            true,
          )
          c.restore()
        }
        break
      case 'AVAX':
        p(
          'M-3 -28Q0 -33 3 -28L11 -14Q13 -11 11 -7L-5 21Q-7 25 -12 25H-29Q-34 25 -32 20ZM20 4Q17 -1 14 4L5 20Q3 25 8 25H28Q33 25 30 20Z',
        )
        break
      case 'ARB':
        line(c, poly(c, 6, 36, Math.PI / 2), 4, '#95b9da')
        p('M-26 18L-8 -20H1L-17 23ZM-13 25L5 -13L10 -3L-5 29Z')
        p('M3 15L10 1L20 20L12 26ZM13 -4L17 -14L30 10V16L24 19Z', 0, '#2d9ade')
        break
      case 'POL':
        p('M-5 -13L-17 -20L-31 -12V4L-17 12L17 -8L31 0V16L17 24L4 16M-5 0V-13M4 3V16', 7)
        break
      case 'ATOM':
        disc(c, 0, 0, 5, white)
        for (let i = 0; i < 3; i++) {
          c.rotate(Math.PI / 3)
          c.beginPath()
          c.ellipse(0, 0, 36, 13, 0, 0, 2 * Math.PI)
          c.lineWidth = 2
          c.strokeStyle = '#c7ccff'
          c.stroke()
          disc(c, 36, 0, 4, white)
        }
        break
      case 'LINK':
        line(c, poly(c, 6, 30, Math.PI / 2), 11, white)
        break
      case 'DOT':
        for (let i = 0; i < 6; i++) {
          c.rotate(Math.PI / 3)
          c.beginPath()
          c.ellipse(0, 26, 12, 7, 0, 0, Math.PI * 2)
          c.fillStyle = white
          c.fill()
        }
        break
      case 'XRP':
        p('M-29 -22L-10 -5Q0 3 10 -5L29 -22M-29 22L-10 5Q0 -3 10 5L29 22', 7)
        break
      case 'XLM':
        c.rotate(-0.48)
        disc(c, 0, 0, 26, white, 6)
        box(c, -35, -9, 70, 18, 0, bg)
        p('M-36 -5H36M-36 5H36', 4)
        break
      case 'ALGO':
        p('M-32 27L0 -28L18 27M-9 27L15 -13', 8)
        break
      case 'ADA':
        for (let i = 0; i < 6; i++) {
          c.rotate(Math.PI / 3)
          disc(c, 0, 12, 5.2, white)
          disc(c, 0, 26, 2.8, white)
          disc(c, 16, 28, 3.4, white)
          disc(c, 0, 38, 1.8, white)
        }
        break
      case 'NEAR':
        p('M-22 26V-23Q-21 -30 -17 -25L19 25Q23 29 23 24V-24L8 -9M-22 26L-8 11', 6)
        break
      case 'SUI':
        p('M0 -32Q-46 28 0 30Q46 28 0 -32ZM-5 -20Q-13 2 8 9Q17 14 16 22', 5)
        break
    }
  } else {
    const k = t.kind
    if (k === 'event' && t.name === 'Community') {
      aura(c, 0, 0, 69, '#3cffcc42')
      disc(c, 0, 0, 48, grad(c, 0, -45, 0, 46, '#a1ffe6', '#2fcbac'))
      disc(c, 0, 0, 44, grad(c, 0, -42, 0, 40, '#1d807b', '#104358'))
      for (const side of [-1, 1]) {
        disc(c, side * 23, -9, 8, '#85efce')
        disc(c, side * 22, 13, 13, '#85efce')
      }
      disc(c, 0, -14, 14, '#154454')
      disc(c, 0, -14, 11, white)
      disc(c, 0, 19, 21, '#154454')
      disc(c, 0, 19, 18, white)
      p('M-7 18H7M0 11V25', 4, '#177665')
    } else if (k === 'event') {
      // Satoshi, the anonymous host. A luminous question mark under the hood.
      aura(c, 0, 0, 69, '#ffcd6238')
      disc(c, 0, 0, 48, grad(c, 0, -45, 0, 46, '#ffe07b', '#ff7c35'))
      disc(c, 0, 0, 45, '#502994')
      disc(c, 0, 0, 42, grad(c, 0, -42, 0, 40, '#d88aff', '#5340ab'))
      p(
        'M-39 30L-25 15Q-33 7 -25 -16L-20 -29Q-16 -37 0 -42Q19 -36 22 -23L29 0Q32 9 25 15L39 30Q22 48 0 48Q-21 48 -39 30',
        0,
        '#100f2c',
      )
      p('M-27 8Q-24 -26 0 -33Q24 -26 27 8L19 -1Q15 -16 0 -23Q-15 -16 -19 -1Z', 0, '#6052c4')
      p('M-26 12L-5 26L-20 19L-16 37L-35 29Z M26 12L5 26L20 19L16 37L35 29Z', 0, '#5243a5')
      p('M-15 21L0 27L15 21L0 47Z')
      p('M-5 27L5 27L3 32L6 41L0 47L-6 41L-3 32Z', 0, '#ffa834')
      p('M-9 -6C-10 -18 10 -18 9 -7Q9 -3 3 0Q0 1 0 5', 6, '#ffe186')
      disc(c, 0, 13, 3.6, '#ffe186')
    } else if (k === 'tax' && t.percent) {
      // Perforated bank receipt and percentage stamp.
      aura(c,0,1,72,'#ff915a4a')
      p('M-31 -42H30V40L18 33L6 40L-6 33L-18 40L-31 33Z',0,'#ff9959')
      p('M-26 -37H25V31L18 27L6 34L-6 27L-18 34L-26 29Z',0,'#fff1db')
      p('M-17 -27H16M-15 17L14 -13',5,'#ac402b')
      for(const sign of [-1,1])disc(c,sign*11,sign*11+2,5,'#ac402b',4)
    } else if (k === 'fee' || k === 'tax') {
      c.rotate(0.13)
      p('M2 -38L-25 3H-4L-12 37L29 -7H8L20 -38Z', 0, '#e98b2d')
      c.translate(-3, -4)
      p('M2 -38L-25 3H-4L-12 37L29 -7H8L20 -38Z', 0, '#ffdd64')
    } else if (k === 'reward') {
      p('M-40 -6L-11 28H11L40 -6M-16 -12L-6 24M16 -12L6 24', 3)
      p('M-42 -6A42 35 0 0 1 42 -6Q30 -14 15 -6Q0 -16 -15 -6Q-28 -14 -42 -6', 0, '#4cecbc')
      p('M-15 -6Q-13 -33 0 -41Q13 -33 15 -6Q0 -15 -15 -6')
      box(c, -17, 14, 34, 26, 4, '#38c593')
      box(c, -3, 14, 6, 26, 1, '#d4fff2')
    } else if (k === 'bonus') {
      disc(c, 0, 0, 41, grad(c, -27, -25, 30, 27, '#fffce2', '#c0bdd2', '#827aaf'))
      // Cluster the maria on one limb, leaving an uninterrupted bright
      // highland. Avoid paired craters on the front of the Moon.
      for (const [x, y, r] of [
        [-24, 5, 11],
        [-16, 15, 8],
        [-6, 24, 4],
        [-23, -10, 3],
        [8, -28, 6],
        [14, -23, 3],
        [29, 7, 3],
      ])
        disc(c, x, y, r, '#706ea055')
      box(c, 7, -51, 3, 27, 1, '#eee6ff')
      box(c, 9, -51, 22, 13, 2, '#ffcb46')
    } else if (k === 'jail') {
      const ice = grad(c, -32, -28, 30, 30, '#efffff', '#86e9ff', '#3483cd')
      box(c, -35, -31, 70, 64, 6, ice)
      box(c, -27, -23, 54, 45, 3, '#183756')
      for (const x of [-20, -7, 7, 20]) box(c, x - 2, -23, 5, 46, 2, ice)
      p('M-39 -31L-28 -39L32 -37L40 -30L31 -24L27 -12L23 -24L3 -25L-1 -15L-4 -25L-27 -24L-32 -12L-34 -24Z', 0, '#eaffff')
      p('M-40 33L-32 23L-21 26L-12 22L3 26L20 23L35 26L40 33Z', 0, '#b7faff')
    } else if (k === 'lock') {
      const stone = grad(c, -40, -20, 40, 24, '#fffef5', '#e9e6fc', '#babce4')
      box(c, -35, -13, 70, 44, 1, '#25305b')
      for (const x of [-30, -10, 10, 30]) {
        box(c, x - 5, -12, 10, 40, 1, stone)
        box(c, x - 7, -12, 14, 5, 1, white)
      }
      box(c, -39, 27, 78, 6, 1, stone)
      box(c, -44, 36, 88, 6, 1, stone)
      p('M-45 -18L0 -42L45 -18V-12H-45Z', 0, stone)
      p('M-31 -18L0 -35L31 -18Z', 0, '#25305b')
      disc(c, 0, -25, 5, '#ffb649')
    } else {
      p('M0 -42L38 -19L0 4L-38 -19Z', 0, '#baffff')
      p('M-38 -13L-3 9V46L-38 24Z', 0, '#24dac6')
      p('M38 -13L3 9V46L38 24Z', 0, '#5e86ff')
    }
  }
  c.restore()
}
// The same inset track is used as a WebGL decal and a canvas overlay.
// It terminates at four opposing arrow badges. Historical boards have no track.
export function exchangeTrack(c,w,h) {
  const ink='#64ebff'
  c.save()
  c.scale(w/1600,h/1320)
  c.lineJoin='round'
  c.lineCap='round'
  const ring=[[30,91],[91,30],[1509,30],[1570,91],[1570,1229],[1509,1290],[91,1290],[30,1229],[30,91]]
  line(c,ring,13,'#072d4e80')
  line(c,ring,4,'#65ddff9c')
  for(let k=0;k<4;k++){
    c.save()
    c.translate([800,1600,800,0][k],[0,660,1320,660][k])
    c.rotate(k*Math.PI/2)
    line(c,[[-116,30],[-68,30],[-48,50],[48,50],[68,30],[116,30]],4,ink)
    line(c,[[0,0],[0,29]],8,ink)
    for(const x of [-126,126]){
      disc(c,x,30,6,ink)
      line(c,[[x*1.1,30],[x*1.72,30]],4,'#5ee2ff96')
    }
    line(c,[[0,9],[21,30],[0,51],[-21,30]],0,'#122957',true)
    line(c,[[0,9],[21,30],[0,51],[-21,30],[0,9]],5,ink)
    disc(c,0,30,6,'#e2ffff')
    c.restore()
  }
  c.restore()
}

export function setPeers(board,a,b) {
  const tile=board[a], other=board[b]
  return !!tile && !!other && tile.kind===other.kind &&
    (tile.kind==='exchange' || tile.kind==='pool' || (tile.kind==='property' && tile.group===other.group))
}

// Color sets occupy the outside edge. Read the inner ownership track from
// left to right or top to bottom, in seat order, on all four sides.
function ownership(c, side, W, H, tile, players) {
  const horizontal = side === 'top' || side === 'bottom'
  const length = (horizontal ? W : H) - 20
  const depth = horizontal ? 26 : 24
  const shares = tile.shares ?? players.map((_, i) => (i === tile.owner ? 100 : 0))
  c.save()
  if (horizontal) c.translate(10, side === 'top' ? H - depth - 6 : 6)
  else {
    c.translate(side === 'left' ? W - 6 : 6 + depth, 10)
    c.rotate(Math.PI / 2)
  }
  box(c, -4, -4, length + 8, depth + 8, 8, '#080919')
  // All 100 shares use the same scale. Unfilled space belongs to the pool.
  c.save()
  box(c, 0, 0, length, depth, 4, '#676c88')
  c.clip()
  const tiny = []
  let start = 0
  for (const [i, quantity] of shares.entries()) {
    if (!quantity) continue
    c.fillStyle = colors[i]
    c.fillRect((length * start) / 100, 0, (length * quantity) / 100, depth)
    if (quantity < 5) tiny.push({ x: (length * (start + quantity / 2)) / 100, color: colors[i] })
    start += quantity
  }
  c.fillStyle = grad(c, 0, 0, 0, depth, '#ffffff33', '#ffffff00', '#10142a24')
  c.fillRect(0, 0, length, depth)
  for (const x of [0.25, 0.5, 0.75]) {
    c.fillStyle = '#0e0c2875'
    c.fillRect(length * x - 1.5, 0, 3, x === 0.5 ? depth * 0.55 : depth * 0.32)
  }
  c.restore()
  // A one-share slice is narrower than one CSS pixel on a small board.
  // Pin a matching pip to the rim without changing the segment's width.
  const rim = side === 'top' || side === 'right' ? -3 : depth + 3
  let previous = -10
  for (const [i, pin] of tiny.entries()) {
    const x = Math.max(previous + 17, Math.min(pin.x, length - 7 - (tiny.length - i - 1) * 17))
    disc(c, x, rim, 9, '#080919')
    disc(c, x, rim, 6, pin.color)
    previous = x
  }
  c.restore()
}
export function tileArt(id, tile, players, W = 260, H = 212, markers = true, price, state) {
  const t = state ? boardFor(state)[id] : BOARD[id],
    slot = boardSlot(state,id),
    c = canvas(W, H, 1.6),
    center = W / 2,
    group = (state ? setsFor(state) : GROUPS)[t.group],
    edge = BOARD.length / 4,
    corner = id % edge === 0
  const tint =
    group?.color ||
    {
      start: '#46e7da',
      exchange: '#63e9ff',
      tax: '#ffbe7c',
      pool: '#ffb289',
      jail: '#83edff',
      fee: '#ffc95a',
      event: t.name === 'Community' ? '#69eece' : '#cb89ff',
      bonus: '#ffe572',
      reward: '#57f2c8',
      lock: '#ff6c99',
    }[t.kind]
  const owner = tile.owner < 0 ? null : colors[tile.owner]
  box(c, 0, 0, W, H, 0, grad(c, 0, 0, 0, H, corner ? '#373050' : '#2a2c48', '#1c1d35', '#18192e'))
  aura(c, center, H * 0.33, W * 0.64, tint + (corner ? '3c' : '19'))
  if (group) {
    const side = slot < edge ? 'left' : slot > edge * 3 ? 'bottom' : slot > edge * 2 ? 'right' : 'top'
    const vertical = side === 'left' || side === 'right'
    const b = vertical ? 24 : 21
    const x = side === 'right' ? W - b : 0,
      y = side === 'bottom' ? H - b : 0
    box(c, x, y, vertical ? b : W, vertical ? H : b, 0, tint)
    box(
      c,
      x,
      y,
      vertical ? b : W,
      vertical ? H : b,
      0,
      grad(
        c,
        x,
        y,
        x + (vertical ? b : 0),
        y + (vertical ? 0 : b),
        '#ffffff44',
        '#ffffff05',
        '#00000016',
      ),
    )
    // Two or three short notches remain legible even with a pawn on the face.
    const marks=group.size || 3
    for(let n=0;n<marks;n++){
      const shift=(n-(marks-1)/2)*23
      disc(c,vertical?x+b/2:W/2+shift,vertical?H/2+shift:y+b/2,6,'#141226ba')
    }
    const held = owner || tile.shares?.some((v) => v > 0)
    if (held) ownership(c, side, W, H, tile, players)
    c.save()
    c.translate(
      side === 'left' ? 9 : side === 'right' ? -9 : 0,
      side === 'top' ? 10 : side === 'bottom' ? -10 : 0,
    )
    if (held)
      c.translate(
        side === 'left' ? -14 : side === 'right' ? 14 : 0,
        side === 'top' ? -17 : side === 'bottom' ? 17 : 0,
      )
    const size = Math.min(H / 212, W / 225)
    const compact = held && !vertical
    const maxWidth = held && vertical ? W - 68 : W - 16
    coin(c, t, center, H * (compact ? 0.326 : 0.285), (compact || tile.level ? 35 : 42.5) * size)
    text(c, '#' + t.rank, center - maxWidth * 0.345, H * (compact ? 0.275 : 0.194), 24 * size, tint)
    text(c, t.name, center, H * (compact ? 0.584 : 0.63), (t.name.length >= 10 ? 27 : 31) * size, '#fff', 'Body', 800, maxWidth)
    const cost = price != null ? '◈ ' + priceText(price) + '/sh' : owner ? players[tile.owner].name.slice(0, 8) : '◈ ' + t.price
    text(c, cost, center, H * (compact ? 0.749 : 0.82), 28 * size, owner || '#d7d7f4', 'Space', 700, maxWidth)
    if (tile.level && markers) {
      const n = tile.level
      const x = W * 0.8
      for (let i = 0; i < (n === 5 ? 1 : n); i++) {
        const cx = x + (n === 5 ? 0 : ((i % 2) - 0.5) * 25),
          y = H * (compact ? 0.345 : 0.29) - Math.floor(i / 2) * 26
        box(
          c,
          cx - (n === 5 ? 19 : 11),
          y - (n === 5 ? 40 : 15),
          n === 5 ? 38 : 22,
          n === 5 ? 60 : 24,
          3,
          n === 5 ? '#f59020' : '#50dbdb',
        )
        for (let j = 0; j < (n === 5 ? 4 : 1); j++)
          box(
            c,
            cx - (n === 5 ? 16 : 9),
            y - 9 - j * 9,
            n === 5 ? 32 : 18,
            5,
            1,
            n === 5 ? '#fff691' : '#1f3f6b',
          )
      }
    }
    c.restore()
  } else if (t.kind === 'exchange' || t.kind === 'pool') {
    const pool = t.kind === 'pool'
    const size = Math.min(H / 212, W / 225)
    if (!pool) {
      box(c,4,4,W-8,H-8,20,grad(c,0,0,W,H,'#126277','#163759','#122746'))
      c.lineWidth=6
      c.strokeStyle='#58dfffc9'
      c.stroke()
      // A cut crystal at the edge facing the center joins the four venues.
      c.save()
      const side = Math.floor(slot / edge)
      c.translate([W,center,0,center][side],[H/2,H,H/2,0][side])
      c.rotate(side*Math.PI/2)
      path(c,'M0 -24L-24 0L0 24Z',tint)
      c.restore()
    }
    aura(c, center, 50, 145, pool ? '#ee77212e' : '#5adeff2e')
    coin(c, t, center, H * 0.287, 44 * size)
    c.save()
    c.translate(42, H * 0.27)
    c.scale(size, size)
    if (pool) {
      path(c, 'M-17 16L13 -12M-11 -13Q6 -27 23 7', tint, 6)
    } else {
      disc(c,0,0,31,tint)
      path(c,'M-19 -8H18L8 -18M19 8H-18L-8 18','#0a3047',6)
    }
    c.restore()
    text(c, t.name, center, H * 0.62, 30 * size, '#fff', 'Body', 800)
    text(
      c,
      owner ? players[tile.owner].name.slice(0, 8) : '◈ ' + t.price,
      center,
      H * 0.82,
      28 * size,
      owner || tint,
    )
  } else {
    if(t.kind==='tax') {
      coin(c,t,center,H*.27,45)
      text(c,t.name,center,H*.6,t.percent?27:31,tint,'Body',800)
      text(c,t.percent?'10% · max 100':'◈ '+t.fee,center,H*.82,26,'#ffdfb7')
      return c.canvas
    }
    if (markers || !corner) coin(c, t, center, H * 0.36, corner ? 54 : 58)
    text(
      c,
      t.name,
      center,
      H * (t.kind === 'start' ? 0.877 : 0.797),
      t.name.length > 11 ? 27 : 33,
      tint,
      'Body',
      800,
    )
  }
  if (owner && !group) {
    box(c, 5, 5, W - 10, H - 10, 18, '#ffffff01')
    c.strokeStyle = owner
    c.lineWidth = 8
    c.stroke()
  }
  return c.canvas
}
export function pipArt(face) {
  const c = canvas(256)
  box(c, 0, 0, 256, 256, 0, '#fffaff')
  const pip = (x, y) => {
    disc(c, x, y, 18, '#17162d')
    disc(c, x, y - 2, 16, grad(c, x, y - 14, x, y + 18, '#151227', '#312c48'))
  }
  if (face % 2) pip(128, 128)
  if (face > 1) {
    pip(65, 65)
    pip(191, 191)
  }
  if (face > 3) {
    pip(65, 191)
    pip(191, 65)
  }
  if (face === 6) {
    pip(65, 128)
    pip(191, 128)
  }
  return c.canvas
}
// Font advances omit side bearings and the horizontal effect of the shear.
// Probe just the two outermost strokes on transparent pixels once, when the
// fallback texture is built. Paint the final title directly at full resolution.
export function arenaTitle(c, width) {
  const title = 'COINOPOLY', font = '900 131px Display, sans-serif'
  const depth = 27, outline = 28, rise = -0.041, shear = -0.145, height = 1.12
  c.save()
  c.font = font
  const metrics = c.measureText(title)
  const scale = 1330 / metrics.width
  const ratio = c.canvas.width / width
  const halfHeight = height * (Math.max(metrics.actualBoundingBoxAscent,
    metrics.actualBoundingBoxDescent + depth) + outline / 2) + Math.abs(rise) * width / 2
  function align(ctx, x, y) {
    ctx.translate(x, y)
    ctx.transform(1, rise, shear, 1, 0, 0)
    ctx.scale(scale, height)
    ctx.lineJoin = 'round'
  }
  const probe = canvas(width, Math.ceil(halfHeight * 2), ratio)
  probe.font = font
  align(probe, width / 2, halfHeight)
  probe.lineWidth = outline
  probe.strokeText(title, 0, 0)
  probe.strokeText(title, 0, depth)
  const { data, width: pixels } = probe.getImageData(0, 0, probe.canvas.width, probe.canvas.height)
  let left = pixels, right = 0
  for (let i = 3; i < data.length; i += 4) {
    if (!data[i]) continue
    const x = ((i - 3) / 4) % pixels
    left = Math.min(left, x)
    right = Math.max(right, x + 1)
  }
  align(c, width / 2 + (pixels - left - right) / (2 * ratio), 377)
  for (let i = depth; i >= 0; i -= 3) {
    c.strokeStyle = i === depth ? '#171032' : i >= 21 ? '#211450' : '#301559'
    c.lineWidth = outline
    c.strokeText(title, 0, i)
  }
  for (let i = 19; i >= 0; i--) {
    c.fillStyle = i > 10 ? '#7242ca' : '#974eeb'
    c.fillText(title, 0, i)
  }
  c.lineWidth = 5
  c.strokeStyle = '#f7eaff'
  c.strokeText(title, 0, 0)
  c.fillStyle = grad(c, 0, -65, 0, 51, '#ffffff', '#ffffff', '#ccaaff')
  c.fillText(title, 0, 0)
  c.restore()
}

// Printed arena. A seeded skyline and perspective circuit traces.
export function arenaArt() {
  const w = 1700,
    h = 1230,
    c = canvas(w, h, 1.25),
    mid = w / 2
  let seed = 1873
  const rnd = () => {
    seed = (1664525 * seed + 1013904223) >>> 0
    return seed / 4294967296
  }
  box(
    c,
    0,
    0,
    w,
    h,
    0,
    grad(
      c,
      0,
      0,
      0,
      h,
      '#151333',
      '#3a2367',
      '#5e4da9',
      '#31205a',
      '#181439',
      '#12122b',
      '#151331',
    ),
  )
  aura(c, mid, 425, 584, '#515ddca0')
  aura(c, 27, 422, 400, '#0da5ff50')
  aura(c, w - 50, 500, 400, '#6747ff6f')
  for (let i = 0; i < 590; i++) {
    const x = w * rnd(),
      y = rnd() * 525,
      r = rnd() ** 3 * 2.6 + 0.5
    disc(c, x, y, r, '#dedcff' + (30 + Math.floor(208 * rnd())).toString(16))
    if (r > 2.98) {
      line(
        c,
        [
          [x, y - 11],
          [x, y + 11],
        ],
        2,
        '#fff7',
      )
      line(
        c,
        [
          [x - 9, y],
          [x + 9, y],
        ],
        2,
        '#fff7',
      )
    }
  }
  for (const [x, y] of [
    [118, 172],
    [1203, 100],
    [1510, 80],
    [522, 95],
  ])
    line(
      c,
      [
        [x, y],
        [x + 175, y - 65],
      ],
      3,
      grad(c, x, y, x + 175, y - 65, '#e1f4ffff', '#e9aaff00'),
    )
  aura(c,mid,307,442,'#78afffca')
  c.drawImage(lunarMap(true),mid-269,22,538,538)
  for (let i = 0; i < 4; i++) {
    const base = 540 + i * 5
    for (let x = -6; x < w;) {
      const bw = 14 + rnd() * (28 + i * 9),
        bh = 19 + rnd() ** 2 * (158 + i * 46) * (0.33 + Math.abs(x - mid) / mid)
      const top = base - bh
      box(c, x, top, bw, bh, 0, ['#93469a', '#643d95', '#412874', '#261c56'][i])
      if (i > 0) {
        const light = ['#a795ff', '#ec83ec', '#8a8aff', '#ffb59d'][Math.floor(rnd() * 4)]
        box(c, x + 1, top, bw * 0.26, bh, 0, '#ffffff0b')
        box(c, x + 1, top, 3, bh, 0, light + '58')
        if (rnd() > 0.69) {
          line(
            c,
            [
              [x + bw / 2, top],
              [x + bw / 2, top - 26],
            ],
            3,
            '#452976',
          )
          disc(c, x + bw / 2, top - 27, 3, light)
        }
        for (let j = 7; j < bh; j += 11)
          for (let k = 8; k < bw - 4; k += 10)
            if (rnd() > 0.57) box(c, x + k, top + j, 4.2, 6, 0, light + (rnd() > 0.6 ? '9f' : '48'))
      }
      x += bw + 2
    }
  }
  const horizon = 540
  box(
    c,
    0,
    horizon,
    w,
    h,
    0,
    grad(c, 0, horizon, 0, h, '#633396', '#36266a', '#231948', '#171632', '#161433'),
  )
  for (let i = -24; i <= 24; i++)
    line(
      c,
      [
        [mid + 50 * i, horizon],
        [mid + 310 * i, h],
      ],
      2,
      '#b987ff40',
    )
  for (let i = 0; i < 14; i++) {
    const y = horizon + Math.pow(i / 13, 2) * 690
    line(
      c,
      [
        [0, y],
        [w, y],
      ],
      2,
      '#ac8aff48',
    )
  }
  box(c, 0, 460, w, h, 0, grad(c, 0, 460, 0, 1100, '#24184900', '#130b3499', '#17133499'))
  for (let i = 0; i < 95; i++)
    disc(c, rnd() * w, horizon + 30 + rnd() * 660, rnd() * 1.9 + 0.1, '#ddd1ff96')
  for (const d of [-1, 1]) {
    c.save()
    c.translate(mid, 0)
    c.scale(d, 1)
    const edge = mid - 39
    for (let i = 0; i < 4; i++) {
      const x = edge - i * 23,
        y = 860 + i * 30
      line(
        c,
        [
          [x, 657 + i * 25],
          [x, y],
          [x - 140, y + 140],
          [x - 260, y + 140],
        ],
        3,
        '#a18aff52',
      )
      disc(c, x - 260, y + 140, 5, '#ac8fffa3')
    }
    for (let i = 0; i < 3; i++)
      line(
        c,
        [
          [edge - i * 15, 1160],
          [edge - 200, 1160],
          [edge - 244, 1116],
        ],
        3,
        '#9278ff48',
      )
    c.restore()
  }
  arenaTitle(c, w)
  for (const y of [25, h - 25]) {
    line(
      c,
      [
        [80, y],
        [569, y],
      ],
      2,
      '#b498fd70',
    )
    line(
      c,
      [
        [w - 80, y],
        [w - 569, y],
      ],
      2,
      '#b498fd70',
    )
    line(
      c,
      [
        [615, y],
        [1085, y],
      ],
      3,
      '#b498fd66',
    )
    for (const x of [35, w - 35]) disc(c, x, y, 6, '#ac97f472')
  }
  return c.canvas
}

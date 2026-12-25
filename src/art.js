// Original vector textures. Coordinates are in the local surface's design units.
import { BOARD, GROUPS } from './engine.js'
export const colors = ['#38e2dd', '#ff9964', '#ffe364', '#c88bff']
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
function text(c, t, x, y, size, color = '#fff', font = 'Space', weight = 700) {
  c.font = weight + ' ' + size + 'px ' + font + ', sans-serif'
  c.fillStyle = color
  c.fillText(t, x, y)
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
  HYPE: '#103e41',
  XMR: '#ff7320',
  ZEC: '#ffbd43',
  CB: '#1d5fff',
  KRAKEN: '#8055f0',
  OKX: '#0b0c14',
  BINANCE: '#181a20',
  FOUNDRY: '#1f5f75',
  ANTPOOL: '#f36a30',
  ETH: '#6d8aff',
  SOL: '#141329',
  LTC: '#427ee8',
  DOGE: '#d5a840',
  AVAX: '#f0444c',
  POL: '#8450ef',
  ARB: '#203859',
  OP: '#ff253f',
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
      case 'OKX':
        for (const [x, y] of [
          [-1, -1],
          [1, -1],
          [0, 0],
          [-1, 1],
          [1, 1],
        ])
          box(c, 21 * x - 10, 21 * y - 10, 20, 20, 1, white)
        break
      case 'ANTPOOL':
        p('M-27 25L-1 -26L26 25M-12 8H15', 10)
        p('M-6 -18L-19 -35M6 -18L19 -35', 4)
        break
      case 'FOUNDRY':
        p('M-24 -30H27L20 -15H-8V-7H12L6 8H-8V31H-24Z')
        break
      case 'BNB':
      case 'BINANCE': {
        const b = s === 'BNB' ? white : '#ffcc36'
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
      case 'HYPE':
        p(
          'M-36 -3C-34 -22 -24 -39 -11 -28C-2 -21 -6 0 4 -1C10 -3 10 -24 22 -22C41 -19 39 25 21 27C9 27 13 12 3 12C-6 11 -3 33 -17 30C-29 29 -38 12 -36 -3Z',
          0,
          '#9bfbe2',
        )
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
      case 'OP':
      case 'DOGE':
        if (s !== 'DOGE') c.transform(1, 0, -0.22, 1, 0, 0)
        text(
          c,
          s === 'OP' ? 'OP' : s === 'DOGE' ? 'Ð' : 'Ł',
          0,
          4,
          s === 'OP' ? 36 : 65,
          white,
          'Arial',
          900,
        )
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
    if (k === 'event') {
      const card = (x, y, a, b) => {
        c.save()
        c.translate(x, y)
        c.rotate(a)
        box(c, -27, -36, 54, 72, 8, b)
        c.lineWidth = 2.4
        c.strokeStyle = '#f8cdff'
        c.stroke()
        c.restore()
      }
      card(-12, 0, -0.28, '#6a40de')
      card(10, 0, 0.22, grad(c, 0, -38, 0, 38, '#ec95ff', '#9b47fa'))
      c.rotate(0.22)
      text(c, '?', 10, 0, 52, white, 'Body', 900)
    } else if (k === 'fee') {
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
      for (let i of [-1, 1]) {
        c.save()
        c.scale(i, 1)
        p('M21 -22H40Q39 3 19 4', 6, '#ffb443')
        c.restore()
      }
      box(c, -5, 7, 10, 24, 3, '#f59730')
      box(c, -21, 26, 42, 8, 4, '#ffce4a')
      path(
        c,
        'M-27 -30H27V-16Q26 13 0 16Q-26 13 -27 -16Z',
        grad(c, -27, -10, 26, 23, '#fff485', '#ffca42', '#ed7c1a'),
      )
      box(c, -31, -34, 62, 7, 3, '#fff9ae')
      text(c, '★', 0, -9, 26, '#d68217', 'Arial')
    } else if (k === 'jail') {
      p('M-19 -2V-15A19 19 0 0 1 19 -15V0', 9, '#d2ceff')
      box(c, -29, -8, 58, 43, 8, grad(c, -20, -8, 20, 45, '#fcbd7a', '#fe8050', '#ff4b45'))
      disc(c, 0, 9, 7, '#632644')
      box(c, -3, 9, 6, 15, 1, '#632644')
    } else if (k === 'lock') {
      c.rotate(0.47)
      box(c, -4, -5, 9, 48, 4, '#e5a461')
      box(c, -29, -28, 58, 26, 3, '#ff6486')
      for (const x of [-29, 20]) box(c, x, -32, 10, 35, 3, '#ffc5cc')
      c.rotate(-0.47)
      box(c, -36, 31, 38, 8, 4, '#d49776')
    } else {
      p('M0 -35L34 0L21 13L9 0V33H-9V0L-21 13L-34 0Z', 0, '#7fffea')
    }
  }
  c.restore()
}
export function tileArt(id, tile, players, W = 260, H = 212, markers = true) {
  const t = BOARD[id],
    c = canvas(W, H, 1.6),
    center = W / 2,
    group = GROUPS[t.group],
    edge = BOARD.length / 4,
    corner = id % edge === 0
  const tint =
    group?.color ||
    {
      start: '#46e7da',
      exchange: '#77c5ff',
      pool: '#ffb289',
      jail: '#ff945d',
      fee: '#ffc95a',
      event: '#cb89ff',
      bonus: '#ffe572',
      reward: '#57f2c8',
      lock: '#ff6c99',
    }[t.kind]
  const owner = tile.owner < 0 ? null : colors[tile.owner]
  box(c, 0, 0, W, H, 0, grad(c, 0, 0, 0, H, corner ? '#373050' : '#2a2c48', '#1c1d35', '#18192e'))
  aura(c, center, H * 0.33, W * 0.64, tint + (corner ? '3c' : '19'))
  if (group) {
    const side = id < edge ? 'left' : id > edge * 3 ? 'bottom' : id > edge * 2 ? 'right' : 'top'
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
    c.save()
    c.translate(
      side === 'left' ? 9 : side === 'right' ? -9 : 0,
      side === 'top' ? 10 : side === 'bottom' ? -10 : 0,
    )
    const size = Math.min(H / 212, W / 225)
    coin(c, t, center, H * 0.285, 42.5 * size)
    text(c, '#' + t.rank, W * 0.17, H * 0.194, 24 * size, tint, 'Space', 700)
    text(c, t.name, center, H * 0.63, (t.name.length >= 10 ? 27 : 31) * size, '#fff', 'Body', 800)
    const cost = tile.mortgaged
      ? 'Paused'
      : owner
        ? players[tile.owner].name.slice(0, 8)
        : 'Ψ ' + t.price
    text(c, cost, center, H * 0.82, 28 * size, owner || '#c8c7e4')
    if (tile.level && markers) {
      c.save()
      c.translate(W * 0.795, H * 0.337)
      for (let n = 0; n < tile.level; n++) {
        c.save()
        c.scale(1, 0.6)
        disc(c, 0, 10, 21, tile.mortgaged ? '#696b82' : '#c77419')
        disc(c, 0, 0, 21, tile.mortgaged ? '#a5abc6' : '#ffdc56')
        disc(c, 0, 0, 15, tile.mortgaged ? '#696b82' : '#e59220', 3)
        c.restore()
        c.translate(0, -21)
      }
      c.restore()
    }
    c.restore()
  } else if (t.kind === 'exchange' || t.kind === 'pool') {
    const pool = t.kind === 'pool'
    const size = Math.min(H / 212, W / 225)
    aura(c, center, 50, 145, pool ? '#ee77212e' : '#6098fb3c')
    coin(c, t, center, H * 0.287, 44 * size)
    c.save()
    c.translate(42, H * 0.27)
    c.scale(size, size)
    if (pool) {
      path(c, 'M-17 16L13 -12M-11 -13Q6 -27 23 7', tint, 6)
    } else {
      path(c, 'M-21 -8H18L9 -17M21 8H-18L-9 17', tint, 5)
    }
    c.restore()
    text(c, t.name, center, H * 0.62, 30 * size, '#fff', 'Body', 800)
    text(
      c,
      tile.mortgaged ? 'Paused' : owner ? players[tile.owner].name.slice(0, 8) : 'Ψ ' + t.price,
      center,
      H * 0.82,
      28 * size,
      owner || tint,
    )
  } else {
    if (t.kind === 'start') {
      text(c, 'GENESIS', center, H * 0.868, 29, tint, 'Space', 700)
      line(
        c,
        [
          [center - 56, H * 0.38],
          [center, H * 0.19],
          [center + 56, H * 0.38],
        ],
        13,
        '#50e1d6',
      )
      line(
        c,
        [
          [center - 56, H * 0.55],
          [center, H * 0.36],
          [center + 56, H * 0.55],
        ],
        13,
        '#50e1d678',
      )
    } else {
      coin(c, t, center, H * 0.39, ((corner ? 66 : 62) * H) / 212)
      text(
        c,
        t.name,
        center,
        H * 0.783,
        (t.name.length > 11 ? 27 : 30) * Math.min(W / 241, 1.06),
        tint,
        'Body',
        800,
      )
    }
  }
  if (owner) {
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
// Printed arena. A seeded skyline, planetary rings and perspective circuit traces.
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
      '#c05aaf',
      '#31205a',
      '#181439',
      '#12122b',
      '#151331',
    ),
  )
  aura(c, mid, 425, 584, '#ff5aa3a0')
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
  // A banded sun, twin moons, and orbital trails.
  c.save()
  c.translate(mid, 355)
  const sun = grad(c, 0, -238, 0, 220, '#ffe68a', '#ffb364', '#ff6595', '#cb47c9')
  aura(c, 0, 0, 375, '#ff906774')
  c.beginPath()
  c.arc(0, 0, 234, 0, Math.PI * 2)
  c.clip()
  for (let y = -242; y < 240; y += 23)
    box(c, -240, y, 480, y < -120 ? 24 : Math.max(4, 22 - (y + 120) * 0.045), 0, sun)
  c.restore()
  c.save()
  c.translate(268, 155)
  c.rotate(-0.35)
  aura(c, 0, 0, 95, '#a276ed77')
  disc(c, 0, 0, 47, grad(c, -24, -45, 12, 25, '#a98aff', '#774bcb', '#392769'))
  c.beginPath()
  c.ellipse(0, 2, 78, 10, 0, -0.34, Math.PI + 0.34)
  c.lineWidth = 4
  c.strokeStyle = '#dbb5ff'
  c.stroke()
  c.restore()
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
  // The logotype uses layered outlines and an extruded undercut.
  c.save()
  c.translate(mid, 377)
  c.transform(1, -0.041, -0.145, 1, 0, 0)
  c.font = '900 131px Display, sans-serif'
  const title = 'CRYPTOPOLY',
    scale = 1330 / c.measureText(title).width
  c.scale(scale, 1.12)
  c.lineJoin = 'round'
  for (let i = 27; i >= 0; i -= 3) {
    c.strokeStyle = i === 27 ? '#171032' : i >= 21 ? '#211450' : '#301559'
    c.lineWidth = 28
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

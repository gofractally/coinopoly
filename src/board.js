import { makePiece } from './pieces.js'
import { canvasBoard } from './fallback.js'
import * as T from './geometry.js'
import { BOARD } from './engine.js'
import { arenaArt, tileArt, pipArt, colors, canvas } from './art.js'
import { sound } from './audio.js'

const pi = Math.PI
const vector = (x = 0, y = 0, z = 0) => new T.Vector3(x, y, z)
const X = 1.38,
  Z = 1.14,
  edge = BOARD.length / 4,
  width = (edge + 1) * X,
  depth = (edge + 1) * Z
function pos(i) {
  const a = i % edge,
    b = Math.floor(i / edge)
  return {
    x: ([0, a, edge, edge - a][b] - edge / 2) * X,
    z: ([edge - a, 0, a, edge][b] - edge / 2) * Z,
  }
}
const pace = () => performance.now()
const flat = (color, map = null) => new T.MeshBasicMaterial({ color, map })
const paint = (color, metalness = 0.2, roughness = 0.34) =>
  new T.MeshStandardMaterial({ color, metalness, roughness })
function mesh(parent, geo, mat, x = 0, y = 0, z = 0) {
  const o = new T.Mesh(geo, mat)
  o.position.set(x, y, z)
  parent.add(o)
  return o
}
function round(p, w, h, d, r, mat, x = 0, y = 0, z = 0, segments = 3) {
  return mesh(p, new T.RoundedBoxGeometry(w, h, d, segments, r), mat, x, y, z)
}
function texture(canvas) {
  const map = new T.CanvasTexture(canvas)
  map.colorSpace = T.SRGBColorSpace
  map.anisotropy = 4
  return map
}
function lights(scene) {
  scene.add(new T.HemisphereLight(0xfffaff, 0xb5a0f8, 1.9))
  for (let [x, y, z, color, power] of [
    [-4, 8, 4, 0xfffaff, 2.18],
    [8, 2, 5, 0xbb92ff, 1.1],
    [3, 4, -4, 0x9bdcff, 1.85],
  ]) {
    const l = new T.DirectionalLight(color, power)
    l.position.set(x, y, z)
    scene.add(l)
  }
}
function makeShadow() {
  const c = canvas(256),
    g = c.createRadialGradient(128, 128, 5, 128, 128, 128)
  g.addColorStop(0, '#020114f9')
  g.addColorStop(0.42, '#06021ad2')
  g.addColorStop(0.7, '#08021762')
  g.addColorStop(1, '#08031a00')
  c.fillStyle = g
  c.fillRect(0, 0, 256, 256)
  return texture(c.canvas)
}
function shadow(parent, size, map) {
  const mat = flat('white', map)
  mat.transparent = true
  mat.depthWrite = false
  const item = mesh(parent, new T.PlaneGeometry(size, size * 0.95), mat)
  item.rotation.x = -pi / 2
  return item
}
function portrait(renderer, p) {
  const scene = new T.Scene(),
    camera = new T.OrthographicCamera(-0.72, 0.72, 0.72, -0.72, 0.1, 9)
  lights(scene)
  camera.position.set(1.25, p.userData.piece === 0 ? 2.93 : 1.36, 4)
  camera.lookAt(0, p.userData.piece === 0 ? 0.42 : 0.61, 0)
  scene.add(p)
  renderer.setSize(220, 220, false)
  renderer.render(scene, camera)
  return renderer.domElement.toDataURL()
}
const faceOrder = [3, 4, 1, 6, 2, 5]
// Each face normal in local coordinates. Map the correct one onto +Y first.
const normals = [
  null,
  vector(0, 1, 0),
  vector(0, 0, 1),
  vector(1, 0, 0),
  vector(-1, 0, 0),
  vector(0, 0, -1),
  vector(0, -1, 0),
]
function landing(d, n) {
  const up = vector(0, 1, 0),
    r = new T.Quaternion().setFromUnitVectors(normals[n], up)
  return r.premultiply(new T.Quaternion().setFromAxisAngle(up, d === 0 ? 0.32 : -0.33))
}
function upFace(q) {
  let val = -1,
    n = 0
  for (let i = 1; i <= 6; i++) {
    let y = normals[i].clone().applyQuaternion(q).y
    if (y > val) {
      n = i
      val = y
    }
  }
  return n
}
const ease = (t) => 1 - (1 - t) ** 2
function animate(ms, fn) {
  if (ms < 1) {
    fn(1)
    return Promise.resolve()
  }
  return new Promise((resolve) => {
    const start = pace()
    function next() {
      const t = Math.min(1, (pace() - start) / ms)
      fn(t)
      if (t < 1) requestAnimationFrame(next)
      else resolve()
    }
    next()
  })
}
function offset(i, all) {
  const same = all.map((n, j) => (n === all[i] ? j : -1)).filter((j) => j >= 0)
  const slot = same.indexOf(i),
    n = same.length,
    k = n === 1 ? 0.59 : n === 2 ? 0.49 : 0.374
  const { x, z } = pos(all[i])
  return {
    x: x + (n === 1 ? 0 : ((slot % 2) - 0.5) * 0.54),
    z: z + (n > 2 ? (Math.floor(slot / 2) - 0.5) * 0.419 : 0) - (n > 2 ? 0.022 : 0.075),
    k,
  }
}
export function createBoard(host, onPick) {
  const surface = document.createElement('canvas')
  const gl = surface.getContext('webgl2', {
    alpha: true,
    antialias: true,
    preserveDrawingBuffer: true,
  })
  if (!gl) return canvasBoard(host, onPick)
  const renderer = new T.WebGLRenderer({
    canvas: surface,
    context: gl,
    alpha: true,
    antialias: true,
    preserveDrawingBuffer: true,
  })
  renderer.setClearColor(0, 0)
  host.prepend(surface)
  const scene = new T.Scene(),
    camera = new T.PerspectiveCamera(24, 1, 0.1, 100)
  const ray = new T.Raycaster(),
    cursor = new T.Vector2(),
    shadowMap = makeShadow()
  lights(scene)
  for (const [x, y, z, r, color] of [
    [0.44, -0.32, 0.44, 0.15, '#100e29'],
    [0.45, -0.219, 0.45, 0.037, '#6946ed'],
    [0.46, -0.139, 0.46, 0.079, '#302458'],
    [0.4, -0.065, 0.4, 0.045, '#745ab5'],
    [0.32, -0.012, 0.32, 0.069, '#101127'],
  ]) {
    round(
      scene,
      width + x,
      r * 2,
      depth + z,
      r,
      r < 0.05 ? flat(color) : paint(color, 0.32, 0.38),
      0,
      y,
      0,
    )
  }
  const arena = mesh(
    scene,
    new T.PlaneGeometry((edge - 1) * X + 0.005, (edge - 1) * Z + 0.005),
    flat('white', texture(arenaArt())),
    0,
    0.062,
    0,
  )
  arena.rotation.x = -pi / 2
  const tiles = BOARD.map((t, i) => {
    const { x, z } = pos(i),
      side = paint('#464167', 0.31, 0.38),
      top = flat('white')
    const b = round(
      scene,
      X - 0.044,
      0.16,
      Z - 0.044,
      0.075,
      [side, side, top, side, side, side],
      x,
      0.14,
      z,
    )
    b.userData = { id: i, top, side, prev: '' }
    return b
  })
  // The model belongs to the chosen piece. Its base always belongs to the seat.
  const models = colors.map((_, i) => {
      const model = makePiece(i)
      model.userData.piece = i
      return model
    }),
    avatars = models.map((p) => portrait(renderer, p))
  const pawns = colors.map((color, i) => {
    const p = new T.Group()
    mesh(p, new T.CylinderGeometry(0.53, 0.56, 0.096, 40), paint('#1e193b'), 0, 0.039, 0)
    mesh(p, new T.CylinderGeometry(0.535, 0.54, 0.05, 40), flat(color), 0, 0.107, 0)
    mesh(p, new T.CylinderGeometry(0.48, 0.49, 0.022, 40), paint('#28294d'), 0, 0.133, 0)
    return p
  })
  let assigned = ''
  const setPieces = (picks) => {
    const key = picks.join()
    if (key === assigned) return
    assigned = key
    models.forEach((p) => p.removeFromParent())
    picks.forEach((id, i) => {
      const model = models[id]
      if (!model || !pawns[i]) return
      model.position.y = id === 0 ? 0.12 : 0.1
      model.rotation.y = id === 0 ? 0.24 : 0
      pawns[i].add(model)
    })
  }
  const stakeGold = paint('#ffb515', 0.41, 0.23),
    stakeRim = flat('#ffec84'),
    stakeFace = paint('#ffcd2e', 0.41, 0.26),
    inactive = paint('#ababbb')
  const stakes = tiles.map((tile, id) => {
    if (BOARD[id].kind !== 'property') return []
    return [0, 1].map((n) => {
      const token = new T.Group()
      const { x, z } = pos(id)
      token.position.set(x + (id > edge * 2 && id < edge * 3 ? 0.334 : 0.403), 0.224, z - 0.192)
      mesh(
        token,
        new T.CylinderGeometry(0.111, 0.115, 0.073, 20),
        stakeGold,
        0,
        0.04 + n * 0.085,
        0,
      )
      mesh(
        token,
        new T.CylinderGeometry(0.117, 0.117, 0.019, 20),
        stakeRim,
        0,
        0.079 + n * 0.085,
        0,
      )
      mesh(
        token,
        new T.CylinderGeometry(0.083, 0.083, 0.008, 20),
        stakeFace,
        0,
        0.09 + n * 0.085,
        0,
      )
      token.children.forEach((o) => (o.userData.gold = o.material))
      token.visible = false
      scene.add(token)
      return token
    })
  })

  const shades = pawns.map((p) => {
    scene.add(p)
    return shadow(scene, 1.85, shadowMap)
  })
  pawns.forEach((p, i) => {
    p.rotation.x = -0.6
    p.rotation.y = i % 2 ? -0.14 : 0.14
  })
  const faces = faceOrder.map((n) => {
    const m = paint('#fffafa', 0.06, 0.315)
    m.map = texture(pipArt(n))
    return m
  })
  const dice = [0, 1].map(() => round(scene, 0.83, 0.83, 0.83, 0.127, faces, 0, 0.5, 0.43, 6))
  const diceShadows = dice.map(() => shadow(scene, 1.9, shadowMap))
  let selected = -1,
    active = -1,
    positions = [],
    tilt = pi * 0.154,
    rolling = false
  const render = () => renderer.render(scene, camera)
  function drawDice(i, n, t = 1, start = null) {
    const d = dice[i],
      k = i ? 1 : -1,
      z = 0.33 + k * 0.067
    // Damped flights terminate in the precommitted direction. Elevate the center
    // by the actual support radius of the rounded cube on every frame.
    const spans = [0, 0.34, 0.59, 0.759, 0.872, 0.95, 1]
    const l = Math.max(0, spans.findIndex((v) => v >= t) - 1)
    const a = (t - spans[l]) / (spans[l + 1] - spans[l])
    const hop = [1.04, 0.52, 0.233, 0.104, 0.046, 0.012][l] * 4 * a * (1 - a)
    const final = landing(i, n)
    if (t < 1) {
      const spin = new T.Quaternion().setFromEuler(
        new T.Euler(4 * pi * ease(t), k * 2 * pi * ease(t), k * 2 * pi * ease(t)),
      )
      d.quaternion.copy(start).slerp(final, ease(t)).premultiply(spin)
    } else d.quaternion.copy(final)
    const v = vector(0, 1, 0).applyQuaternion(d.quaternion.clone().invert())
    const lift = (Math.abs(v.x) + Math.abs(v.y) + Math.abs(v.z)) * (0.415 - 0.127) + 0.127
    d.position.set(
      k * (0.66 + 0.9 * Math.sin(pi * t) ** 2),
      0.066 + lift + hop,
      z + Math.sin(pi * t) * (0.35 * k - 0.28),
    )
    const sh = diceShadows[i]
    sh.position.set(d.position.x + 0.037, 0.069, d.position.z + 0.05)
    sh.material.opacity = 0.94 - hop * 0.57
    sh.scale.setScalar(1 + hop * 0.4)
  }
  function pawn(i, x, z, k, y = 0) {
    const p = pawns[i]
    p.position.set(x, 0.225 + k * 0.14 + y, z + 0.139 * k)
    p.scale.setScalar(k)
    const sh = shades[i]
    sh.position.set(x, 0.226, z + 0.02)
    sh.scale.setScalar(k * 0.87)
    sh.material.opacity = 0.68 * (1 - y)
  }
  function refresh(s, picks = s.players.map((_, i) => i)) {
    setPieces(picks)
    positions = s.players.map((p) => p.position)
    pawns.forEach((p, i) => {
      p.visible = shades[i].visible = i < positions.length
      if (p.visible) {
        const { x, z, k } = offset(i, positions)
        pawn(i, x, z, k)
      }
    })
    tiles.forEach((tile, i) => {
      const d = tile.userData,
        t = s.tiles[i],
        next = JSON.stringify([t, s.players[t.owner]?.name])
      if (next !== d.prev) {
        d.prev = next
        d.top.map?.dispose()
        d.top.map = texture(tileArt(i, t, s.players, 260, 212, false))
        stakes[i].forEach((token, n) => {
          token.visible = n < t.level
          token.children.forEach((o) => (o.material = t.mortgaged ? inactive : o.userData.gold))
        })
        d.top.needsUpdate = true
      }
      d.side.color.set(t.owner === -1 ? '#494468' : colors[t.owner])
    })
    const ds = s.dice[0] ? s.dice : [5, 3]
    ds.forEach((n, i) => drawDice(i, n))
    active = s.actor
    surface.dataset.faces = dice.map((d) => upFace(d.quaternion)).join(',')
    render()
  }
  function resize() {
    const w = host.clientWidth,
      h = host.clientHeight
    if (!w || !h) return
    renderer.setPixelRatio(Math.min(2.3, Math.max(1.65, devicePixelRatio)))
    renderer.setSize(w, h, false)
    camera.aspect = w / h
    camera.position.set(0, Math.cos(tilt) * 27, Math.sin(tilt) * 27)
    camera.lookAt(0, 0, 0.24)
    camera.zoom = 1
    camera.updateMatrixWorld()
    camera.updateProjectionMatrix()
    const pts = []
    for (let x of [-1, 1])
      for (let z of [-1, 1])
        for (let y of [-0.5, 0.245])
          pts.push(vector((x * (width + 0.48)) / 2, y, (z * (depth + 0.48)) / 2).project(camera))
    camera.zoom = 0.978 / Math.max(...pts.map((p) => Math.max(Math.abs(p.x), Math.abs(p.y))))
    camera.updateProjectionMatrix()
    const point = (x, z) => vector(x, 0.064, z).project(camera)
    const lower = point(0, 2.55),
      center = point(-((edge - 1) * X - 0.08) / 2, 0),
      halfDepth = ((edge - 1) * Z - 0.04) / 2
    host.style.setProperty('--action-top', (1 - lower.y) * 50 + '%')
    host.style.setProperty('--field', -center.x * w + 'px')
    host.style.setProperty(
      '--field-h',
      Math.abs(point(0, -halfDepth).y - point(0, halfDepth).y) * h * 0.5 + 'px',
    )
    render()
  }
  function pick(e) {
    const rect = surface.getBoundingClientRect()
    cursor.set(
      (2 * (e.clientX - rect.left)) / rect.width - 1,
      1 - (2 * (e.clientY - rect.top)) / rect.height,
    )
    ray.setFromCamera(cursor, camera)
    const hits = ray.intersectObjects([...tiles, ...pawns.filter((p) => p.visible)], true)
    if (!hits.length) return -1
    let item = hits[0].object
    while (item.parent !== scene) item = item.parent
    return item.userData.id ?? positions[pawns.indexOf(item)] ?? -1
  }
  function hover(id) {
    if (id === selected || rolling) return
    if (selected >= 0) {
      tiles[selected].position.y = 0.14
      tiles[selected].userData.top.color.set('#ffffff')
    }
    selected = id
    if (id >= 0) {
      tiles[id].position.y = 0.19
      tiles[id].userData.top.color.setRGB(1.34, 1.34, 1.38)
    }
    surface.style.cursor = id >= 0 ? 'pointer' : 'default'
    surface.title =
      id >= 0
        ? BOARD[id].name +
          (BOARD[id].rank ? ' · Market cap #' + BOARD[id].rank : '') +
          ' · View space'
        : ''
    render()
  }
  surface.addEventListener('pointermove', (e) => {
    if (e.pointerType === 'mouse') hover(pick(e))
  })
  surface.addEventListener('pointerleave', () => hover(-1))
  surface.addEventListener('click', (e) => {
    const id = pick(e)
    if (id >= 0 && !rolling) onPick(id)
  })
  const observer = new ResizeObserver(resize)
  observer.observe(host)
  resize()
  async function roll(prev, s, speed) {
    hover(-1)
    rolling = true
    const start = dice.map((d) => d.quaternion.clone())
    sound('dice')
    await animate(1500 * speed, (t) => {
      s.dice.forEach((n, i) => drawDice(i, n, t, start[i]))
      render()
    })
    surface.dataset.faces = dice.map((d) => upFace(d.quaternion)).join(',')
    if (prev.phase === 'order') {
      rolling = false
      return
    }
    const i = prev.turn
    const count = s.card?.title==='Double Spend Attack' ? 0 : s.dice[0] + s.dice[1],
      last = s.players[i].position,
      from = positions[i]
    if (from !== last || !prev.players[i].locked) {
      let target = offset(i, positions)
      for (let j = 1; j <= count + (last === (from + count) % BOARD.length ? 0 : 1); j++) {
        const nxt = [...positions]
        nxt[i] = j > count ? last : (from + j) % BOARD.length
        const a = target,
          b = offset(i, nxt)
        target = b
        if (speed > 0.4) sound('jump')
        await animate((j > count ? 270 : 94) * speed, (t) => {
          pawn(
            i,
            a.x + (b.x - a.x) * t,
            a.z + (b.z - a.z) * t,
            a.k + (b.k - a.k) * t,
            0.43 * Math.sin(pi * t),
          )
          render()
        })
      }
    }
    sound('land')
    rolling = false
  }
  return {
    avatars,
    refresh,
    roll,
    view: () => {
      tilt = tilt > 0.28 ? 0.028 : pi * 0.154
      resize()
    },
    resize,
  }
}

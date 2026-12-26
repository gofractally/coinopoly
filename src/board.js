import { lastPrice } from './share-prices.js'
import { shareFlashes } from './share-flash.js'
import { court, district, development, corners } from './city.js'
import { makePiece } from './pieces.js'
import { canvasBoard } from './fallback.js'
import * as T from './geometry.js'
import { BOARD, PIECES } from './engine.js'
import { tileArt, pipArt, colors, canvas, moonFlight } from './art.js'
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
    z: z + (n > 2 ? (Math.floor(slot / 2) - 0.5) * 0.419 : 0) - (n > 2 ? 0.16 : 0.1),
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
  if (!gl) {
    host.classList.add('flat-view')
    return canvasBoard(host, onPick)
  }
  surface.dataset.engine = 'WebGL2'
  surface.style.touchAction = 'none'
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
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = T.PCFSoftShadowMap
  const key = scene.children.find((o) => o.isDirectionalLight)
  key.castShadow = true
  key.shadow.mapSize.set(1024, 1024)
  Object.assign(key.shadow.camera, {
    left: -11,
    right: 11,
    top: 10,
    bottom: -10,
    near: 0.18,
    far: 29,
  })
  key.shadow.camera.updateProjectionMatrix()
  key.shadow.bias = -0.00045
  key.shadow.normalBias = 0.016
  function shadowFloor(w, d, y, x = 0, z = 0) {
    const plane = mesh(
      scene,
      new T.PlaneGeometry(w, d),
      new T.ShadowMaterial({ color: 0x0c0320, opacity: 0.48, depthWrite: false }),
      x,
      y,
      z,
    )
    plane.rotation.x = -pi / 2
    plane.receiveShadow = true
  }
  shadowFloor(width - 2 * X, depth - 2 * Z, 0.066)
  for (const k of [-1, 1]) {
    shadowFloor(width, Z - 0.06, 0.224, 0, ((depth - Z) * k) / 2)
    shadowFloor(X - 0.06, depth - 2 * Z, 0.224, ((width - X) * k) / 2, 0)
  }
  const flyby = district(scene)
  flyby()
  const scenery = corners(scene, BOARD, pos)
  for (const [x, y, z, r, color] of [
    [0.52, -0.49, 0.52, 0.146, '#0d0e24'],
    [0.54, -0.407, 0.54, 0.036, '#7557ee'],
    [0.54, -0.32, 0.54, 0.084, '#2d2452'],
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
    flat('white', texture(court())),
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
  const models = PIECES.map((_, i) => {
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
      model.traverse((o) => {
        if (o.isMesh) o.castShadow = true
      })
      pawns[i].add(model)
    })
  }
  const stakes = tiles.map((tile, id) => {
    if (BOARD[id].kind !== 'property') return null
    const lot = new T.Group()
    tile.add(lot)
    lot.position.set(id > edge * 2 && id < edge * 3 ? 0.324 : 0.394, 0.083, -0.116)
    return lot
  })
  const shades = pawns.map((p) => {
    scene.add(p)
    return shadow(scene, 1.85, shadowMap)
  })
  // An independent vehicle lets any token ride, including when the Rocket
  // already belongs to a different seat. Keep the pilot in the foreground.
  const carrier = makePiece(3).children[0]
  scene.add(carrier)
  carrier.visible = false
  carrier.traverse(o=>{ if(o.isMesh)o.castShadow=true })
  const plume = new T.Group()
  plume.position.y=-0.445
  carrier.add(plume)
  const fire=flat('#ff8724'), core=flat('#fff49c')
  mesh(plume,new T.CylinderGeometry(0.14,0.006,0.74,16),fire,0,-0.37,0)
  mesh(plume,new T.CylinderGeometry(0.114,0.01,0.42,16),core,0,-0.21,0.061)
  const dust=new T.SphereGeometry(1,8,6)
  const sparks=Array.from({length:18},(_,j)=>mesh(plume,dust,j%3?fire:core))
  pawns.forEach((p, i) => {
    p.rotation.x = 0
    p.rotation.y = i % 2 ? -0.14 : 0.14
  })
  const faces = faceOrder.map((n) => {
    const m = paint('#fffafa', 0.06, 0.315)
    m.map = texture(pipArt(n))
    return m
  })
  const dice = [0, 1].map(() => round(scene, 0.83, 0.83, 0.83, 0.127, faces, 0, 0.5, 0.43, 6))
  dice.forEach((d) => (d.castShadow = true))
  const diceShadows = dice.map(() => shadow(scene, 1.9, shadowMap))
  let selected = -1,
    active = -1,
    positions = [],
    tilt = pi * 0.216,
    yaw = 0,
    zoom = 1,
    panX = 0,
    panZ = 0,
    rolling = false
  const flashes = shareFlashes(host, id => BOARD[id].name, id => {
    const {x,z} = tiles[id].position
    return [[-1,-1],[1,-1],[1,1],[-1,1]].map(([a,b]) => {
      const p = vector(x+a*(X-.044)/2, tiles[id].position.y+.08,z+b*(Z-.044)/2).project(camera)
      return {x:(p.x+1)*w/2,y:(1-p.y)*h/2}
    })
  })
  const render = () => {
    renderer.render(scene, camera)
    flashes.position()
  }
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
    p.position.set(x, 0.235 + y, z + 0.23 * k)
    p.scale.setScalar(k)
    const sh = shades[i]
    sh.position.set(x, 0.226, z + 0.02)
    sh.scale.setScalar(k * 0.87)
    sh.material.opacity = 0.68 * Math.max(0.08,1 - y)
  }
  async function launch(i,a,b,speed) {
    const topRow = a.z < -4
    const ownRocket = models[3].parent===pawns[i]
    const moon=scenery.find(prop=>BOARD[prop.userData.id].kind==='bonus')
    surface.dataset.launch='moon'
    if(speed>0.3)sound('launch')
    try {
      await animate(1720*speed,t=>{
        const {u,height,burn,pitch,flicker}=moonFlight(t,topRow)
        const x=a.x+(b.x-a.x)*u
        const z=a.z+(b.z-a.z)*u+(topRow?4.82:a.z>4?0.14:1.22)*height
        const y=height*(topRow?2.22:a.z>4?4.35:3.28)
        const size=(0.95+height*0.46)*burn
        carrier.visible=burn>0
        carrier.position.set(x,0.235+y+0.59*size,z)
        carrier.rotation.set(-0.68,0,-pitch)
        carrier.scale.setScalar(size)
        plume.scale.y=flicker*(0.65+height*0.72)
        sparks.forEach((spark,j)=>{
          const age=(3.3*t+j/18)%1
          const r=0.05+age*0.21
          spark.position.set(r*Math.sin(13*j),-0.08-1.35*age,r*Math.cos(13*j))
          spark.scale.setScalar(0.047*(1-age))
        })
        const k=a.k+(b.k-a.k)*u
        pawn(i,x,z+0.37*size,k*(1-burn)+0.32*size,y+0.85*size)
        pawns[i].visible=!ownRocket || burn<0.65
        if(t>0.86)moon.visible=false
        render()
      })
    } finally {
      carrier.visible=false
      pawns[i].visible=true
      pawn(i,b.x,b.z,b.k)
      delete surface.dataset.launch
      render()
    }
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
    scenery.forEach((prop) => {
      prop.visible = !positions.includes(prop.userData.id)
    })
    tiles.forEach((tile, i) => {
      const d = tile.userData,
        t = s.tiles[i],
        price = lastPrice(s,i),
        next = JSON.stringify([t, s.players[t.owner]?.name, price])
      if (next !== d.prev) {
        d.prev = next
        d.top.map?.dispose()
        d.top.map = texture(tileArt(i, t, s.players, 260, 212, false, price))
        if (stakes[i] && d.level !== t.level) {
          development(stakes[i], t.level)
          d.level = t.level
        }
        d.top.needsUpdate = true
      }
      d.side.color.set(t.mortgaged ? '#716c78' : t.owner === -1 ? '#494468' : colors[t.owner])
    })
    const ds = s.dice[0] ? s.dice : [5, 3]
    ds.forEach((n, i) => drawDice(i, n))
    active = s.actor
    surface.dataset.faces = dice.map((d) => upFace(d.quaternion)).join(',')
    render()
  }
  let w = 0,
    h = 0,
    unit = 1,
    frame = 0
  const clamp = (x, min, max) => Math.max(min, Math.min(max, x))
  function perspective() {
    frame = 0
    if (!w || !h) return
    const sin = Math.sin(yaw),
      cos = Math.cos(yaw)
    const reach = Math.sin(tilt) * 27
    camera.position.set(sin * reach, Math.cos(tilt) * 27, cos * reach)
    camera.lookAt(sin * 0.24, 0, cos * 0.24)
    camera.zoom = 1
    camera.updateMatrixWorld()
    camera.updateProjectionMatrix()
    const pts = []
    for (const x of [-1, 1])
      for (const z of [-1, 1])
        for (const y of [-0.65, 0.245])
          pts.push(vector((x * (width + 0.54)) / 2, y, (z * (depth + 0.54)) / 2).project(camera))
    const fit = 0.98 / Math.max(...pts.map((p) => Math.max(Math.abs(p.x), Math.abs(p.y))))
    camera.zoom = fit
    camera.updateProjectionMatrix()
    const point = (x, z) => vector(cos * x + sin * z, 0.064, cos * z - sin * x).project(camera)
    const lower = point(0, 2.55),
      center = point(-((edge - 1) * X - 0.08) / 2, 0)
    const halfDepth = ((edge - 1) * Z - 0.04) / 2
    unit = (-center.x * w) / 12.34
    const free =
      Math.abs(yaw) > 0.012 || zoom > 1.01 || Math.abs(panX) + Math.abs(panZ) > 0.001 || tilt > 1.02
    host.classList.toggle('free-camera', free)
    host.style.setProperty('--action-top', (1 - lower.y) * 50 + '%')
    host.style.setProperty('--field', -center.x * w + 'px')
    host.style.setProperty(
      '--field-h',
      Math.abs(point(0, -halfDepth).y - point(0, halfDepth).y) * h * 0.5 + 'px',
    )
    camera.zoom = fit * zoom
    camera.position.x += panX
    camera.position.z += panZ
    camera.updateMatrixWorld()
    camera.updateProjectionMatrix()
    render()
  }
  function resize() {
    w = host.clientWidth
    h = host.clientHeight
    if (!w || !h) return
    renderer.setPixelRatio(Math.min(2.1, Math.max(1.55, devicePixelRatio)))
    renderer.setSize(w, h, false)
    camera.aspect = w / h
    perspective()
  }
  function repaint() {
    if (!frame) frame = requestAnimationFrame(perspective)
  }
  function reset() {
    yaw = panX = panZ = 0
    tilt = pi * 0.216
    zoom = 1
    perspective()
  }
  function pan(dx, dy) {
    const a = dx / (unit * zoom),
      b = dy / (unit * zoom * Math.max(0.45, Math.cos(tilt)))
    panX = clamp(panX - a * Math.cos(yaw) - b * Math.sin(yaw), -width * 0.55, width * 0.55)
    panZ = clamp(panZ + a * Math.sin(yaw) - b * Math.cos(yaw), -depth * 0.55, depth * 0.55)
  }
  function scaleBy(f, x, y) {
    const prev = zoom
    zoom = clamp(zoom * f, 1, 3.6)
    const rect = surface.getBoundingClientRect()
    pan((x - rect.left - w / 2) * (1 - zoom / prev), (y - rect.top - h / 2) * (1 - zoom / prev))
    if (zoom === 1) panX = panZ = 0
    repaint()
  }
  function pick(e) {
    const rect = surface.getBoundingClientRect()
    cursor.set(
      (2 * (e.clientX - rect.left)) / rect.width - 1,
      1 - (2 * (e.clientY - rect.top)) / rect.height,
    )
    ray.setFromCamera(cursor, camera)
    const hits = ray.intersectObjects(
      [...tiles, ...scenery.filter((o) => o.visible), ...pawns.filter((p) => p.visible)],
      true,
    )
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
  const touch = new Map()
  let drag = false
  const span = ([a, b]) => Math.max(2, Math.hypot(a.x - b.x, a.y - b.y))
  surface.addEventListener('pointerdown', (e) => {
    if (rolling || e.button > 1) return
    surface.setPointerCapture(e.pointerId)
    if (!touch.size) drag = false
    touch.set(e.pointerId, { x: e.clientX, y: e.clientY })
    if (touch.size > 1) drag = true
  })
  surface.addEventListener('pointermove', (e) => {
    const prev = touch.get(e.pointerId)
    if (!prev) {
      if (!touch.size && e.pointerType === 'mouse') hover(pick(e))
      return
    }
    const dx = e.clientX - prev.x,
      dy = e.clientY - prev.y
    if (!drag && Math.hypot(dx, dy) < 5) return
    drag = true
    hover(-1)
    surface.style.cursor = 'grabbing'
    const old = Array.from(touch.values())
    touch.set(e.pointerId, { x: e.clientX, y: e.clientY })
    if (touch.size === 2) {
      const now = Array.from(touch.values())
      scaleBy(span(now) / span(old), (now[0].x + now[1].x) * 0.5, (now[0].y + now[1].y) * 0.5)
      pan(dx / 2, dy / 2)
    } else if (e.shiftKey || e.buttons === 4) pan(dx, dy)
    else {
      yaw = (yaw - dx * 0.007) % (2 * pi)
      tilt = clamp(tilt - dy * 0.005, 0.003, 1.19)
    }
    repaint()
  })
  surface.addEventListener(
    'wheel',
    (e) => {
      if (rolling || (e.ctrlKey && e.deltaY === 0)) return
      e.preventDefault()
      hover(-1)
      scaleBy(Math.exp(-e.deltaY * (e.deltaMode ? 0.04 : 0.0016)), e.clientX, e.clientY)
    },
    { passive: false },
  )
  function release(e) {
    touch.delete(e.pointerId)
    if (!touch.size) surface.style.cursor = 'grab'
  }
  surface.addEventListener('pointercancel', release)
  surface.addEventListener('lostpointercapture', release)
  surface.addEventListener('pointerleave', () => {
    if (!touch.size) hover(-1)
  })
  surface.addEventListener('pointerup', (e) => {
    if (!touch.has(e.pointerId)) return
    release(e)
    if (!drag && !rolling) {
      const id = pick(e)
      if (id >= 0) onPick(id)
    }
  })
  const observer = new ResizeObserver(resize)
  observer.observe(host)
  resize()
  async function roll(prev, s, speed) {
    hover(-1)
    if (host.classList.contains('free-camera')) reset()
    rolling = true
    const start = dice.map((d) => d.quaternion.clone())
    sound('dice')
    await animate(1500 * speed, (t) => {
      flyby(t)
      s.dice.forEach((n, i) => drawDice(i, n, t, start[i]))
      render()
    })
    surface.dataset.faces = dice.map((d) => upFace(d.quaternion)).join(',')
    if (prev.phase === 'order') {
      rolling = false
      return
    }
    const i = prev.turn
    const count = s.card?.title === 'Double Spend Attack' ? 0 : s.dice[0] + s.dice[1],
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
        if (j > count && s.card?.rocket) {
          await launch(i,a,b,speed)
          continue
        }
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
    trades: flashes.trades,
    clearTrades: flashes.clearTrades,
    refresh,
    roll,
    reset,
    view: () => {
      if (host.classList.contains('free-camera')) return reset()
      tilt = tilt > 0.5 ? 0.019 : pi * 0.216
      perspective()
    },
    resize,
  }
}

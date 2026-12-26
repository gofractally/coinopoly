// WebGL scenery. Local units sit on the same tabletop as the pieces and dice.
import * as T from './geometry.js'
import { letters } from './sign.js'
import { lunarMap } from './lunar.js'
import { makePiece } from './pieces.js'
import { canvas } from './art.js'

const pi = Math.PI
const mat = (color, metalness = 0.24, roughness = 0.4) =>
  new T.MeshStandardMaterial({ color, metalness, roughness })
const lit = (color) => new T.MeshBasicMaterial({ color })
function obj(parent, g, m, x, y, z) {
  const item = new T.Mesh(g, m)
  item.position.set(x, y, z)
  parent.add(item)
  item.castShadow = !m.transparent
  return item
}
function group(parent, x, y, z) {
  const a = new T.Group()
  a.position.set(x, y, z)
  parent.add(a)
  return a
}
const cube = new T.BoxGeometry()
function box(parent, m, x, y, z, w, h, d) {
  const item = obj(parent, cube, m, x, y, z)
  item.scale.set(w, h, d)
  return item
}
function roll(parent, m, x, y, z, r, h, n = 28) {
  return obj(parent, new T.CylinderGeometry(r, r, h, n), m, x, y, z)
}
function sphere(parent, m, x, y, z, r) {
  return obj(parent, new T.SphereGeometry(r, 36, 28), m, x, y, z)
}
function ring(parent, m, x, y, z, r, t) {
  return obj(parent, new T.TorusGeometry(r, t, 8, 64), m, x, y, z)
}
function image(c) {
  const t = new T.CanvasTexture(c.canvas)
  t.colorSpace = T.SRGBColorSpace
  t.anisotropy = 4
  return t
}
function lamps(parent, rows, data) {
  if (!data.length) return
  const mesh = new T.InstancedMesh(cube, rows, data.length)
  data.forEach(([x, y, z, w, h, d, color], i) => {
    const mx = new T.Matrix4().makeScale(w, h, d)
    mx.setPosition(x, y, z)
    mesh.setMatrixAt(i, mx)
    mesh.setColorAt(i, new T.Color(color))
  })
  parent.add(mesh)
}
export function court() {
  const c = canvas(1600, 1320)
  const gradient = c.createLinearGradient(0, 0, 0, 1320)
  ;['#171731', '#482557', '#30225b', '#1a173e', '#20153c', '#151434'].forEach((col, i) =>
    gradient.addColorStop(i / 5, col),
  )
  c.fillStyle = gradient
  c.fillRect(0, 0, 1600, 1320)
  function glow(x, y, r, col) {
    const a = c.createRadialGradient(x, y, 0, x, y, r)
    a.addColorStop(0, col)
    a.addColorStop(1, '#0f0a2600')
    c.fillStyle = a
    c.fillRect(x - r, y - r, r * 2, r * 2)
  }
  glow(800, 220, 740, '#5574fcd9')
  glow(200, 195, 425, '#596ffbbb')
  glow(1450, 210, 465, '#b84ccfa1')
  glow(850, 680, 395, '#9764ed78')
  for (let x = -8; x <= 8; x++) {
    c.fillStyle = '#c6abff21'
    c.fillRect(800 + x * 101, 0, 1.7, 1320)
  }
  for (let y = 0; y < 15; y++) c.fillRect(0, 35 + y * 91, 1600, 1.7)
  for (let side of [1, -1]) {
    c.save()
    c.translate(800, 660)
    c.scale(side, 1)
    for (let n = 0; n < 5; n++) {
      const x = 740 - n * 25
      c.lineWidth = n === 0 ? 3 : 2
      c.strokeStyle = n % 2 ? '#ab88f842' : '#ad92ff7a'
      c.beginPath()
      c.moveTo(x, -90 + n * 25)
      c.lineTo(x, 330 - 8 * n)
      c.lineTo(x - 136, 466 - 8 * n)
      c.lineTo(x - 252, 466 - 8 * n)
      c.stroke()
      c.beginPath()
      c.arc(x - 252, 466 - 8 * n, 6, 0, pi * 2)
      c.fillStyle = '#c8acffa4'
      c.fill()
    }
    c.strokeStyle = '#925be4cc'
    c.beginPath()
    c.moveTo(754, 465)
    c.lineTo(625, 594)
    c.lineTo(168, 594)
    c.stroke()
    c.restore()
  }
  return c.canvas
}
export function boardTitle(scene) {
  const all = []
  for (const letter of letters) {
    const path = new T.ShapePath()
    for (const [command, ...args] of letter) {
      if (command === 'closePath') path.currentPath.closePath()
      else
        path[command](
          ...args.map((x, i) =>
            i % 2 ? x * 0.00127 : x * 0.00102 + args[i + 1] * 0.00016,
          ),
        )
    }
    all.push(...path.toShapes(false))
  }
  const title = group(scene, 0, 0.19, -1.46)
  title.rotation.x = -0.43
  const cap = new T.ExtrudeGeometry(all, {
    depth: 0.28,
    curveSegments: 8,
    bevelEnabled: true,
    bevelSegments: 2,
    bevelThickness: 0.014,
    bevelSize: 0.012,
  })
  const edge = new T.ExtrudeGeometry(all, {
    depth: 0.205,
    curveSegments: 8,
    bevelEnabled: true,
    bevelSegments: 2,
    bevelThickness: 0.048,
    bevelSize: 0.041,
  })
  // Slant and bevels extend past the font's advance. Move both layers by
  // the same distance so the face stays registered with its dark rim.
  edge.computeBoundingBox()
  cap.computeBoundingBox()
  const bounds = edge.boundingBox.clone().union(cap.boundingBox)
  const x = -(bounds.min.x + bounds.max.x) / 2
  obj(title, edge, mat('#391357', 0.28), x, 0, -0.014)
  obj(title, cap, [lit('#fff9ff'), mat('#b76aff', 0.18)], x, 0, 0)
  return title
}
export function district(scene) {
  let seed = 47
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0
    return seed / 4294967296
  }
  const night = [0x242550, 0x3a2766, 0x292140, 0x4a3169, 0x222447, 0x382d6a].map((x) =>
    mat(x, 0.32),
  )
  const glows = ['#45d9ff', '#c489ff', '#ff60b6', '#ffbf80', '#9481ff']
  const lights = []
  const city = group(scene, 0, 0.064, 0)
  // The front rows are stepped down to keep a clear recess around the dice.
  for (const direction of [-1, 1]) {
    for (let row = 0; row < 4; row++) {
      for (let x = 1.42 + 0.2 * rand(); x < 5.79;) {
        const w = 0.18 + 0.255 * rand()
        const z = -3.88 + row * 0.57 + rand() * 0.15
        const h =
          (0.238 + rand() ** 2 * 1.09) *
          (row === 0 ? 0.65 : row === 3 ? 0.63 : 1) *
          Math.min(1, x / 2.35)
        const center = (x + w / 2) * direction
        const d = 0.34 + rand() * 0.147
        const glow = glows[Math.floor(rand() * glows.length)]
        const material = night[Math.floor(rand() * night.length)]
        box(city, material, center, h / 2, z, w, h, d)
        lights.push([
          center,
          h + 0.005,
          z,
          w * 0.89,
          0.018,
          d * 0.85,
          new T.Color(glow).multiplyScalar(0.23),
        ])
        if (h > 0.66) {
          box(city, material, center, h + 0.048, z, w * 0.68, 0.088, d * 0.7)
          if (rand() > 0.4) {
            box(city, material, center, h + 0.208, z, 0.026, 0.26, 0.026)
            lights.push([center, h + 0.34, z, 0.055, 0.055, 0.055, glow])
          }
        }
        for (let u = 0.056; u < w - 0.03; u += 0.082)
          for (let v = 0.085; v < h - 0.05; v += 0.092) {
            if (rand() > 0.47)
              lights.push([center - w / 2 + u, v, z + d / 2, 0.04, 0.045, 0.007, glow])
          }
        if (rand() > 0.5)
          lights.push([center + (w / 2) * direction, h / 2, z, 0.008, h * 0.86, 0.021, glow])
        x += w + 0.05
      }
    }
  }
  lamps(city, lit('white'), lights)
  const moon = sphere(city, new T.MeshBasicMaterial({ map: image({canvas:lunarMap()}) }), 0, .04, -2.84, 1.47)
  moon.rotation.x = -.89
  moon.castShadow = false
  // The globe rises out of the board. Keep the far hemisphere inside the base.
  moon.geometry.applyMatrix4(new T.Matrix4().makeRotationX(moon.rotation.x))
  moon.rotation.x = 0
  const position = moon.geometry.attributes.position
  for(let i=0; i<position.count; i++) position.setY(i, Math.max(-.08,position.getY(i)))
  boardTitle(scene)
  const ship = makePiece(3).children[0]
  city.add(ship)
  const burner = group(ship,0,-.44,0)
  const fire = (y,r,len,color,z)=>obj(burner,new T.CylinderGeometry(r,.006,len,20),
    lit(color),0,y,z)
  fire(-.42,.14,.84,'#ff7319',0)
  fire(-.31,.097,.62,'#ffdf71',.058)
  fire(-.19,.052,.38,'#ffffde',.103)
  // Cross in front of the globe during a roll. At rest the ship stays
  // silhouetted against the limb, with no idle rendering or audio.
  return (t=0)=>{
    const phase = t + .67
    const u = phase - Math.floor(phase)
    const x = (u-.5)*6.3
    const size = Math.min(1,u*7,(1-u)*7)
    ship.position.set(x,1.46+.23*x,-1.89-.325*x+.04*x*x)
    ship.rotation.set(-.89,0,-1.12-.07*x)
    ship.scale.setScalar(size*.99)
    burner.scale.y=.88+.11*Math.cos(53*t)
    moon.rotation.y=.11*Math.sin(t*2*pi)
  }
}
// Network structures are part of the board and take part in picking and shadows.
const windowLight = lit('#96fdf3'),
  glint = lit('#fff0ac'),
  gold = mat('#ee8c25', 0.27),
  shell = mat('#225575'),
  panel = mat('#1c1c39'),
  rim = lit('#ffb649')
export function development(parent, level) {
  parent.clear()
  if (!level) return
  if (level === 5) {
    const hub = group(parent, 0, 0, 0)
    hub.rotation.y = 0.25
    box(hub, panel, 0, 0.045, 0, 0.324, 0.09, 0.324)
    box(hub, gold, 0, 0.303, 0, 0.27, 0.484, 0.25)
    for (let n = 0; n < 4; n++) {
      box(hub, panel, 0, 0.152 + 0.089 * n, 0, 0.283, 0.047, 0.27)
      box(hub, glint, 0, 0.152 + 0.089 * n, 0, 0.293, 0.017, 0.278)
    }
    box(hub, rim, 0, 0.561, 0, 0.29, 0.044, 0.28)
    box(hub, panel, 0, 0.613, 0, 0.154, 0.079, 0.154)
    box(hub, glint, 0, 0.725, 0, 0.024, 0.156, 0.024)
  } else {
    for (let i = 0; i < level; i++) {
      const x = ((i % 2) - 0.5) * 0.171,
        z = (Math.floor(i / 2) - 0.5) * 0.185
      box(parent, panel, x, 0.022, z, 0.168, 0.04, 0.171)
      box(parent, shell, x, 0.126, z, 0.147, 0.174, 0.157)
      box(parent, windowLight, x, 0.209, z, 0.144, 0.026, 0.148)
      for (let j = 0; j < 2; j++)
        box(parent, windowLight, x, 0.081 + j * 0.066, z + 0.082, 0.117, 0.022, 0.008)
    }
  }
}
export function corners(scene, board, pos) {
  const pieces = []
  for (const tile of board) {
    if (!['bonus', 'jail', 'lock', 'start'].includes(tile.kind)) continue
    const { x, z } = pos(tile.id)
    const prop = group(scene, x, 0.223, z - 0.145)
    prop.userData.id = tile.id
    pieces.push(prop)
    if (tile.kind === 'bonus') {
      const light = mat('#dedfff', 0.05, 0.9)
      const rock = mat('#a5a2c7', 0.04, 0.9)
      sphere(prop, light, 0, 0.238, 0, 0.298)
      for (const [x, y, z, r] of [
        [-0.195, 0.091, 0.165, 0.083],
        [-0.151, 0.034, 0.22, 0.055],
        [-0.093, 0.029, 0.255, 0.026],
        [-0.247, 0.164, 0.071, 0.022],
        [0.06, 0.237, -0.141, 0.041],
        [0.116, 0.228, -0.151, 0.025],
        [0.228, 0.082, 0.092, 0.019],
      ]) {
        const dir = new T.Vector3(x, y, z).normalize()
        const pit = roll(prop, rock, ...dir.clone().multiplyScalar(0.298-r*r).toArray(), r, 0.008)
        pit.position.y += 0.238
        pit.quaternion.setFromUnitVectors(new T.Vector3(0, 1, 0), dir)
      }
      box(prop, light, 0.115, 0.65, 0, 0.015, 0.37, 0.015)
      box(prop, rim, 0.217, 0.763, 0, 0.198, 0.114, 0.018)
    } else if (tile.kind === 'lock') {
      // Face the colonnade toward the middle of the table. Keep the steps
      // short of the SEC lettering at the front of the square.
      prop.rotation.y = -0.13
      prop.position.z = z - 0.05
      prop.scale.y = 0.82
      const stone = mat('#d1cbd2', 0.05, 0.6)
      const slate = mat('#16274c', 0.14)
      box(prop, stone, 0, 0.03, 0, 0.87, 0.06, 0.45)
      box(prop, slate, 0, 0.077, -0.018, 0.8, 0.034, 0.414)
      box(prop, stone, 0, 0.116, -0.032, 0.78, 0.044, 0.386)
      // Tip the facade back so its front remains readable from overhead.
      const facade = group(prop, 0, 0.138, 0.022)
      facade.rotation.x = -0.31
      box(facade, slate, 0, 0.205, -0.057, 0.71, 0.41, 0.15)
      for (const x of [-0.3, -0.1, 0.1, 0.3]) {
        roll(facade, stone, x, 0.19, 0.07, 0.045, 0.44, 12)
        box(facade, stone, x, 0.386, 0.07, 0.14, 0.048, 0.13)
      }
      box(facade, stone, 0, 0.437, 0, 0.83, 0.054, 0.28)
      const roof = new T.ShapePath()
      roof.moveTo(-0.442, 0)
      roof.lineTo(0, 0.236)
      roof.lineTo(0.442, 0)
      roof.currentPath.closePath()
      const pediment = new T.ExtrudeGeometry(roof.toShapes(false), { depth: 0.27, bevelEnabled: false })
      obj(facade, pediment, [stone, mat('#596485')], 0, 0.464, -0.12)
      obj(facade, pediment, slate, 0, 0.48, 0.15).scale.set(0.72, 0.72, 0.01)
      roll(facade, rim, 0, 0.547, 0.163, 0.048, 0.02).rotation.x = pi / 2
    } else if (tile.kind === 'jail') {
      const glacier = mat('#65d5ef', 0.18, 0.18)
      const snow = mat('#e4ffff', 0.06, 0.46)
      const core = mat('#245877', 0.15, 0.31)
      box(prop, glacier, 0, 0.055, 0, 0.71, 0.11, 0.47)
      box(prop, core, 0, 0.265, -0.16, 0.55, 0.37, 0.07)
      for (const x of [-0.29, 0.29])
        box(prop, glacier, x, 0.27, 0, 0.065, 0.43, 0.4)
      for (const x of [-0.18, -0.06, 0.06, 0.18])
        box(prop, glacier, x, 0.27, 0.18, 0.038, 0.42, 0.045)
      box(prop, snow, 0, 0.49, 0, 0.73, 0.075, 0.49)
      for (const [x, h] of [[-0.27, 0.15], [-0.16, 0.08], [0.08, 0.11], [0.24, 0.18]]) {
        const icicle = obj(prop, new T.CylinderGeometry(0, 0.035, h, 5), glacier, x, 0.46-h/2, 0.22)
        icicle.rotation.z = pi
      }
    } else {
      prop.rotation.y = 0.605
      const block = mat('#228db7')
      box(prop, block, 0, 0.188, 0, 0.365, 0.362, 0.365)
      for (const x of [-0.189, 0.189])
        for (const z of [-0.189, 0.189]) {
          box(prop, windowLight, x, 0.193, z, 0.024, 0.38, 0.024)
          box(prop, windowLight, x, 0.378, 0, 0.024, 0.024, 0.38)
          box(prop, windowLight, 0, 0.378, z, 0.38, 0.024, 0.024)
        }
      box(prop, glint, 0, 0.39, 0, 0.134, 0.011, 0.134)
    }
  }
  return pieces
}

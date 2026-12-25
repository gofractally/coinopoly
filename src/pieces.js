// Small tabletop models built from parametric surfaces. The front faces +Z.
import * as T from './geometry.js'
const pi = Math.PI
const material = (color, metalness = 0.11, roughness = 0.34) =>
  new T.MeshStandardMaterial({ color, metalness, roughness })
const glow = (color) => new T.MeshBasicMaterial({ color })
function add(p, g, m, x = 0, y = 0, z = 0) {
  const o = new T.Mesh(g, m)
  p.add(o)
  o.position.set(x, y, z)
  return o
}
function child(p, x = 0, y = 0, z = 0) {
  const o = new T.Group()
  o.position.set(x, y, z)
  p.add(o)
  return o
}
function oval(p, m, x, y, z, a, b = a, c = a) {
  const o = add(p, new T.SphereGeometry(1, 24, 16), m, x, y, z)
  o.scale.set(a, b, c)
  return o
}
function block(p, m, x, y, z, w, h, d, r) {
  return add(p, new T.RoundedBoxGeometry(w, h, d, 3, r), m, x, y, z)
}
function cylinder(p, m, x, y, z, top, bottom, height, n = 32) {
  return add(p, new T.CylinderGeometry(top, bottom, height, n), m, x, y, z)
}
function hoop(p, m, x, y, z, r, d) {
  return add(p, new T.TorusGeometry(r, d, 10, 32), m, x, y, z)
}
// Join successive closed cross-sections, giving the coupe a continuous,
// faceted hood, roof and rear deck. Each triangle has its own face normal.
function hull(p, m, sections) {
  const points = []
  const tri = (a, b, c) => points.push(...a, ...b, ...c)
  const n = sections[0].length
  for (let j = 0; j < sections.length - 1; j++) {
    const a = sections[j],
      b = sections[j + 1]
    for (let i = 0; i < n; i++) {
      const k = (i + 1) % n
      tri(a[i], b[i], b[k])
      tri(a[i], b[k], a[k])
    }
  }
  const f = sections[0],
    l = sections.at(-1)
  for (let i = 1; i + 1 < n; i++) {
    tri(f[0], f[i], f[i + 1])
    tri(l[0], l[i + 1], l[i])
  }
  const g = new T.BufferGeometry()
  g.setAttribute('position', new T.Float32BufferAttribute(points, 3))
  g.computeVertexNormals()
  const mat = m.clone()
  mat.side = T.DoubleSide
  return add(p, g, mat)
}
function slab(p, m, xy, z, t) {
  return hull(
    p,
    m,
    [z - t / 2, z + t / 2].map((depth) => xy.map(([x, y]) => [x, y, depth])),
  )
}
function lambo(root) {
  const p = child(root, 0, 0.44, 0)
  p.rotation.y = -0.65
  p.rotation.x = 0.09
  p.rotation.z = 0.02
  const mint = material('#03dbda', 0.27, 0.205),
    trim = material('#007782', 0.22),
    black = material('#121327', 0.13),
    glass = material('#152047', 0.35, 0.17)
  const rim = material('#8096ba', 0.58),
    white = glow('#f2ffff'),
    ice = glow('#65fffc')
  const deck = [
    [-0.72, 0.339, 0.071],
    [-0.59, 0.396, 0.123],
    [-0.33, 0.399, 0.121],
    [0.07, 0.355, 0.078],
    [0.43, 0.394, 0.033],
    [0.725, 0.344, -0.047],
  ].map(([z, w, h]) => [
    [-w + 0.04, -0.173, z],
    [-w, -0.089, z],
    [-w, h - 0.039, z],
    [-w + 0.07, h, z],
    [w - 0.07, h, z],
    [w, h - 0.039, z],
    [w, -0.089, z],
    [w - 0.04, -0.173, z],
  ])
  hull(p, mint, deck)
  hull(
    p,
    glass,
    [
      [-0.58, 0.3, 0.111, 0.142],
      [-0.26, 0.289, 0.101, 0.294],
      [0.043, 0.282, 0.07, 0.295],
      [0.398, 0.314, 0.033, 0.052],
    ].map(([z, w, y, h]) => [
      [-w, y, z],
      [-w * 0.779, h, z],
      [w * 0.779, h, z],
      [w, y, z],
    ]),
  )
  block(p, mint, 0, 0.295, -0.117, 0.48, 0.035, 0.339, 0.017)
  block(p, black, 0, -0.17, 0, 0.72, 0.061, 1.474, 0.025)
  block(p, black, 0, -0.108, 0.723, 0.33, 0.087, 0.02, 0.009)
  block(p, mint, 0, -0.071, 0.72, 0.137, 0.039, 0.025, 0.009)
  block(p, trim, 0, -0.152, 0.73, 0.39, 0.02, 0.025, 0.008)
  block(p, black, 0, 0.21, -0.639, 0.789, 0.034, 0.152, 0.014)
  for (const k of [-1, 1]) {
    block(p, trim, k * 0.232, 0.15, -0.62, 0.04, 0.119, 0.04, 0.007)
    block(p, mint, k * 0.268, 0.178, 0.209, 0.028, 0.036, 0.444, 0.01).rotation.x = 0.624
    block(p, mint, k * 0.336, 0.093, 0.117, 0.168, 0.039, 0.084, 0.018)
    block(p, black, k * 0.255, -0.113, 0.717, 0.136, 0.075, 0.032, 0.009).rotation.z = -0.17 * k
    block(p, ice, k * 0.228, -0.028, 0.654, 0.183, 0.026, 0.099, 0.011).rotation.x = 0.32
    block(p, white, k * 0.232, -0.023, 0.687, 0.166, 0.04, 0.031, 0.012).rotation.y = -0.13 * k
    block(p, trim, k * 0.38, -0.073, -0.133, 0.008, 0.086, 0.162, 0.003).rotation.x = -0.38
    for (const z of [-0.469, 0.455]) {
      const w = child(p, k * 0.354, -0.106, z)
      w.rotation.z = (-k * pi) / 2
      cylinder(w, black, 0, 0, 0, 0.16, 0.16, 0.135)
      cylinder(w, rim, 0, 0.07, 0, 0.111, 0.111, 0.012)
      cylinder(w, black, 0, 0.078, 0, 0.089, 0.089, 0.012)
      for (let j = 0; j < 3; j++)
        block(w, rim, 0, 0.087, 0, 0.024, 0.012, 0.176, 0.005).rotation.y = (j * pi) / 3
      cylinder(w, mint, 0, 0.097, 0, 0.039, 0.039, 0.01)
    }
  }
  p.scale.setScalar(0.86)
}
function pizza(root) {
  const p = child(root, -0.04, 0.615)
  p.rotation.set(-0.2, 0.15, -0.32)
  const crust = material('#e6812d'),
    cheese = material('#ffcf39'),
    red = material('#d12729'),
    sauce = material('#e85219'),
    toast = material('#a2491a'),
    cream = material('#fff084')
  const outline = [
    [-0.523, 0.322],
    [-0.298, 0.403],
    [0, 0.447],
    [0.298, 0.403],
    [0.523, 0.322],
    [0.016, -0.492],
    [-0.025, -0.492],
  ]
  slab(p, crust, outline, 0, 0.18)
  slab(
    p,
    sauce,
    outline.map(([x, y]) => [x * 0.97, y * 0.937]),
    0.098,
    0.025,
  )
  slab(
    p,
    cheese,
    outline.map(([x, y]) => [x * 0.91, y * 0.91]),
    0.12,
    0.04,
  )
  for (let i = -5; i <= 5; i++) {
    const x = i * 0.091
    oval(p, crust, x, 0.438 - x * x * 0.505, 0.075, 0.102, 0.103, 0.136).rotation.z = -x
    if (i % 2 === 0)
      oval(p, toast, x, 0.484 - x * x * 0.505, 0.191, 0.036, 0.014, 0.012).rotation.z = -x
  }
  for (let [x, y, r] of [
    [-0.229, 0.164, 0.103],
    [0.173, 0.192, 0.119],
    [0.015, -0.108, 0.106],
  ]) {
    oval(p, red, x, y, 0.148, r, r * 1.04, 0.035)
    for (const k of [-1, 1])
      oval(p, sauce, x + k * r * 0.39, y + k * 0.023, 0.18, 0.018, 0.013, 0.006)
  }
  for (let [x, y] of [
    [0.007, 0.282],
    [-0.133, -0.034],
    [0.211, 0.011],
    [-0.355, 0.233],
    [0.049, -0.251],
  ]) {
    oval(p, cream, x, y, 0.147, 0.032, 0.025, 0.01)
  }
  for (const [x, y, h] of [
    [-0.212, -0.062, 0.122],
    [0.089, -0.295, 0.087],
    [0.009, -0.427, 0.075],
  ]) {
    oval(p, cheese, x, y, 0.119, 0.033, h, 0.044)
  }
}
function doge(root) {
  const p = child(root, 0, 0.005)
  p.rotation.y = 0.11
  const gold = material('#ef9237', 0.06, 0.53),
    caramel = material('#b9591d'),
    warm = material('#ffb74a'),
    cream = material('#fff0d0', 0.04, 0.49)
  const black = material('#26141e'),
    shine = glow('#ffffff'),
    pink = material('#ef7776'),
    collar = material('#ed435c')
  oval(p, gold, 0, 0.336, -0.023, 0.295, 0.314, 0.26)
  oval(p, cream, 0, 0.284, 0.127, 0.211, 0.216, 0.16)
  hoop(p, cream, 0.29, 0.362, -0.166, 0.142, 0.063)
  for (const k of [-1, 1]) {
    oval(p, cream, k * 0.183, 0.159, 0.202, 0.128, 0.102, 0.134)
    oval(p, gold, k * 0.237, 0.224, -0.008, 0.111, 0.135, 0.144)
  }
  cylinder(p, collar, 0, 0.446, 0.011, 0.276, 0.267, 0.094)
  oval(p, warm, 0, 0.388, 0.287, 0.07, 0.079, 0.031)
  const h = child(p, 0, 0.754, 0.022)
  h.rotation.z = -0.087
  for (const k of [-1, 1]) {
    const e = child(h, k * 0.276, 0.219, -0.053)
    e.rotation.z = -k * 0.32
    cylinder(e, gold, 0, 0.052, 0, 0.035, 0.21, 0.361, 8)
    oval(e, gold, 0, 0.231, 0, 0.035, 0.03, 0.036)
    slab(
      e,
      caramel,
      [
        [-0.122, -0.061],
        [0, 0.178],
        [0.123, -0.061],
      ],
      0.102,
      0.034,
    )
    slab(
      e,
      pink,
      [
        [-0.081, -0.044],
        [0, 0.104],
        [0.081, -0.044],
      ],
      0.124,
      0.018,
    )
  }
  oval(h, gold, 0, -0.002, 0, 0.425, 0.364, 0.347)
  oval(h, cream, 0, -0.156, 0.074, 0.41, 0.211, 0.296)
  for (const k of [-1, 1]) {
    oval(h, gold, k * 0.235, -0.041, 0.111, 0.191, 0.159, 0.18)
    oval(h, cream, k * 0.221, -0.142, 0.178, 0.191, 0.128, 0.134).rotation.z = k * 0.28
    oval(h, cream, k * 0.175, 0.145, 0.298, 0.073, 0.034, 0.021).rotation.z = -k * 0.21
    oval(h, black, k * 0.167, 0.026, 0.321, 0.054, 0.068, 0.036)
    oval(h, shine, k * 0.167 - 0.013, 0.049, 0.353, 0.014, 0.015, 0.008)
  }
  oval(h, black, 0, -0.184, 0.351, 0.108, 0.091, 0.04)
  oval(h, pink, 0, -0.221, 0.385, 0.062, 0.064, 0.027)
  for (const k of [-1, 1]) oval(h, cream, 0.086 * k, -0.119, 0.339, 0.127, 0.087, 0.079)
  oval(h, black, 0, -0.067, 0.419, 0.083, 0.056, 0.036)
  oval(h, shine, -0.025, -0.047, 0.45, 0.018, 0.009, 0.004)
}
function rocket(root) {
  const p = child(root, 0.03, 0.614)
  p.rotation.z = -0.46
  const ivory = material('#fefbff', 0.29),
    paint = material('#924aff', 0.27),
    rim = material('#341968', 0.4),
    glass = material('#22caeb', 0.29, 0.23),
    flame = glow('#ff922c')
  oval(p, ivory, 0, 0.009, 0, 0.269, 0.407, 0.269)
  cylinder(p, paint, 0, 0.385, 0, 0.018, 0.249, 0.34)
  cylinder(p, rim, 0, 0.215, 0, 0.25, 0.25, 0.043)
  for (const k of [-1, 1]) {
    slab(
      p,
      paint,
      [
        [0.124 * k, -0.257],
        [0.228 * k, -0.097],
        [0.38 * k, -0.269],
        [0.402 * k, -0.484],
        [0.248 * k, -0.35],
      ],
      0,
      0.132,
    )
  }
  cylinder(p, rim, 0, -0.332, 0, 0.201, 0.161, 0.137)
  cylinder(p, paint, 0, -0.416, 0, 0.154, 0.188, 0.077)
  cylinder(p, flame, 0, -0.54, 0, 0.123, 0.006, 0.208)
  oval(p, glass, 0, 0.063, 0.252, 0.121, 0.121, 0.062)
  hoop(p, rim, 0, 0.063, 0.267, 0.122, 0.029)
  oval(p, glow('#baffff'), -0.037, 0.107, 0.304, 0.034, 0.022, 0.007)
  oval(p, paint, 0, -0.243, 0.21, 0.045, 0.157, 0.105)
}
export function makePiece(id) {
  const p = new T.Group()
  ;[lambo, pizza, doge, rocket][id](p)
  return p
}

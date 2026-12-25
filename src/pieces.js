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
  const tri = (a, b, c) => {
    if (a !== b && b !== c && a !== c) points.push(...a, ...b, ...c)
  }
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
  const p = child(root, 0, 0.426, 0)
  p.rotation.set(0.035, -0.57, 0.01)
  p.scale.setScalar(0.82)
  const paint = material('#a5f509', 0.32, 0.22),
    edge = material('#cbff32', 0.26, 0.24),
    shade = material('#79b909', 0.32, 0.25),
    glass = material('#28416c', 0.48, 0.14),
    dark = material('#070912', 0.15, 0.39),
    carbon = material('#212635', 0.36, 0.29),
    tire = material('#10111a', 0.04, 0.56),
    alloy = material('#b5c4d6', 0.68, 0.24),
    brake = material('#ff5808', 0.24),
    ice = glow('#bfffff'),
    led = glow('#ffffff'),
    ember = glow('#ff193b')
  // Individual creases on the hood and around the scoops remain legible
  // even in the tiny board portrait. Batch the facets by finish.
  const faces = new Map()
  function panel(m, points) {
    if (!faces.has(m)) faces.set(m, [])
    const a = faces.get(m)
    for (let j = 2; j < points.length; j++) a.push(...points[0], ...points[j - 1], ...points[j])
  }
  // Deck, fender crown and waist at each cross-section, from tail to tip.
  hull(
    p,
    paint,
    [
      [-0.752, 0.34, 0.097, 0.113, 0.041],
      [-0.674, 0.401, 0.117, 0.143, 0.068],
      [-0.467, 0.417, 0.117, 0.137, 0.079],
      [-0.289, 0.391, 0.097, 0.105, 0.049],
      [-0.088, 0.36, 0.088, 0.092, 0.032],
      [0.226, 0.363, 0.063, 0.082, 0.025],
      [0.439, 0.41, 0.037, 0.104, 0.065],
      [0.57, 0.404, 0.006, 0.061, 0.024],
      [0.704, 0.354, -0.034, -0.012, -0.043],
      [0.771, 0.227, -0.054, -0.054, -0.072],
    ].map(([z, w, h, c, b]) => [
      [-w + 0.036, -0.183, z],
      [-w, -0.116, z],
      [-w, b, z],
      [-w + 0.064, c, z],
      [-w * 0.49, h, z],
      [w * 0.49, h, z],
      [w - 0.064, c, z],
      [w, b, z],
      [w, -0.116, z],
      [w - 0.036, -0.183, z],
    ]),
  )
  // Single swept canopy and shallow roof.
  hull(
    p,
    glass,
    [
      [-0.593, 0.295, 0.108, 0.154],
      [-0.286, 0.304, 0.093, 0.272],
      [-0.201, 0.307, 0.089, 0.292],
      [0.024, 0.305, 0.067, 0.285],
      [0.395, 0.31, 0.032, 0.054],
    ].map(([z, w, b, h]) => [
      [-w, b, z],
      [-w * 0.758, h, z],
      [w * 0.758, h, z],
      [w, b, z],
    ]),
  )
  hull(
    p,
    paint,
    [
      [-0.32, 0.252, 0.276],
      [-0.212, 0.264, 0.302],
      [0.036, 0.242, 0.29],
    ].map(([z, w, h]) => [
      [-w, h - 0.031, z],
      [-w + 0.028, h + 0.008, z],
      [w - 0.028, h + 0.008, z],
      [w, h - 0.031, z],
    ]),
  )
  block(p, dark, 0, -0.178, -0.003, 0.678, 0.054, 1.435, 0.018)
  for (let i = 0; i < 4; i++) {
    const z = -0.579 + i * 0.067
    block(p, carbon, 0, 0.17 + i * 0.026, z, 0.424, 0.014, 0.04, 0.004).rotation.x = -0.36
  }
  slab(
    p,
    dark,
    [
      [-0.184, -0.166],
      [-0.098, -0.094],
      [0.098, -0.094],
      [0.184, -0.166],
    ],
    0.775,
    0.014,
  )
  slab(
    p,
    carbon,
    [
      [-0.229, -0.193],
      [-0.213, -0.164],
      [0.213, -0.164],
      [0.229, -0.193],
    ],
    0.77,
    0.047,
  )
  // Lipped diffuser, horizontal rear lights and a satin wing.
  block(p, dark, 0, 0.024, -0.754, 0.67, 0.109, 0.023, 0.008)
  block(p, carbon, 0, -0.127, -0.745, 0.584, 0.109, 0.055, 0.01)
  block(p, carbon, 0, 0.229, -0.663, 0.801, 0.024, 0.099, 0.008).rotation.x = -0.13
  for (const k of [-1, 1]) {
    const facet = (m, ...points) =>
      panel(
        m,
        points.map(([x, y, z]) => [k * x, y, z]),
      )
    // Low splitter and intakes wrapping the angular front bumper.
    facet(
      carbon,
      [0.184, -0.165, 0.792],
      [0.216, -0.193, 0.794],
      [0.39, -0.192, 0.702],
      [0.381, -0.152, 0.699],
    )
    facet(
      dark,
      [0.123, -0.079, 0.781],
      [0.239, -0.067, 0.781],
      [0.239, -0.158, 0.781],
      [0.208, -0.158, 0.781],
    )
    facet(
      dark,
      [0.239, -0.067, 0.781],
      [0.347, -0.047, 0.721],
      [0.367, -0.143, 0.716],
      [0.239, -0.158, 0.781],
    )
    facet(shade, [0.123, -0.079, 0.783], [0.207, -0.162, 0.783], [0.177, -0.151, 0.783])
    facet(edge, [0.218, -0.158, 0.785], [0.366, -0.146, 0.722], [0.357, -0.126, 0.724])
    facet(carbon, [0.36, -0.046, 0.702], [0.391, -0.115, 0.631], [0.362, -0.15, 0.704])
    // Swept black lamp housings, forked daylight strips and hood crease.
    facet(
      dark,
      [0.133, -0.026, 0.697],
      [0.267, -0.014, 0.704],
      [0.353, 0.059, 0.572],
      [0.284, 0.049, 0.567],
    )
    facet(
      ice,
      [0.151, -0.018, 0.691],
      [0.251, 0.006, 0.666],
      [0.346, 0.059, 0.578],
      [0.261, -0.008, 0.701],
    )
    facet(led, [0.153, -0.015, 0.69], [0.259, -0.003, 0.695], [0.26, 0.014, 0.664])
    facet(led, [0.228, 0.002, 0.675], [0.261, 0.011, 0.673], [0.292, 0.048, 0.589])
    facet(
      shade,
      [0.09, -0.037, 0.73],
      [0.142, -0.014, 0.66],
      [0.22, 0.057, 0.397],
      [0.187, 0.04, 0.44],
    )
    // A-pillar, rear buttress and upper shoulder.
    facet(
      paint,
      [0.227, 0.285, 0.029],
      [0.246, 0.277, 0.023],
      [0.258, 0.266, -0.226],
      [0.224, 0.29, -0.198],
    )
    facet(
      paint,
      [0.222, 0.293, 0.028],
      [0.249, 0.28, 0.02],
      [0.331, 0.056, 0.38],
      [0.284, 0.057, 0.399],
    )
    facet(edge, [0.249, 0.28, 0.02], [0.329, 0.058, 0.38], [0.302, 0.078, 0.26])
    facet(
      paint,
      [0.229, 0.282, -0.27],
      [0.281, 0.217, -0.191],
      [0.33, 0.108, -0.261],
      [0.337, 0.145, -0.611],
    )
    facet(shade, [0.337, 0.145, -0.611], [0.33, 0.108, -0.261], [0.381, 0.085, -0.476])
    facet(dark, [0.324, 0.115, -0.24], [0.338, 0.139, -0.505], [0.357, 0.128, -0.412])
    // Triangular flank intake buried behind the side blade.
    facet(
      dark,
      [0.405, 0.067, -0.29],
      [0.385, 0.041, 0.102],
      [0.378, -0.118, -0.131],
      [0.397, -0.134, -0.264],
    )
    facet(carbon, [0.406, 0.062, -0.29], [0.397, -0.123, -0.26], [0.391, -0.097, -0.217])
    facet(edge, [0.396, 0.042, 0.142], [0.38, -0.137, -0.126], [0.403, -0.143, -0.227])
    facet(shade, [0.396, 0.042, 0.142], [0.402, -0.143, -0.227], [0.362, -0.145, 0.216])
    facet(
      carbon,
      [0.414, -0.133, -0.333],
      [0.413, -0.168, 0.318],
      [0.384, -0.201, 0.263],
      [0.38, -0.193, -0.27],
    )
    facet(edge, [0.419, -0.133, -0.328], [0.408, -0.141, 0.23], [0.416, -0.157, 0.306])
    block(p, dark, k * 0.325, 0.118, 0.161, 0.098, 0.018, 0.023, 0.005).rotation.z = 0.34 * k
    block(p, paint, k * 0.389, 0.145, 0.164, 0.109, 0.048, 0.077, 0.018).rotation.y = k * 0.28
    block(p, carbon, k * 0.214, 0.165, -0.67, 0.027, 0.119, 0.049, 0.006).rotation.x = 0.22
    block(p, paint, k * 0.396, 0.224, -0.666, 0.017, 0.052, 0.126, 0.005).rotation.x = -0.13
    block(p, ember, k * 0.193, 0.052, -0.767, 0.26, 0.023, 0.014, 0.005)
    for (const f of [0.04, 0.1, 0.27])
      block(p, dark, k * f, -0.158, -0.757, 0.014, 0.091, 0.069, 0.003)
    for (const m of [alloy, dark])
      cylinder(
        p,
        m,
        k * 0.169,
        -0.102,
        m === dark ? -0.785 : -0.778,
        m === dark ? 0.036 : 0.044,
        m === dark ? 0.036 : 0.044,
        0.029,
        16,
      ).rotation.x = pi / 2
    for (const z of [-0.475, 0.449]) {
      const rear = z < 0,
        r = rear ? 0.173 : 0.163
      const wheel = child(p, k * 0.362, -0.095, z)
      wheel.rotation.z = (-k * pi) / 2
      const disk = (m, h, radius, w) => cylinder(wheel, m, 0, h, 0, radius, radius, w, 28)
      disk(tire, 0, r, rear ? 0.162 : 0.15)
      disk(alloy, 0.079, r * 0.77, 0.021)
      disk(dark, 0.088, r * 0.707, 0.017)
      disk(carbon, 0.096, r * 0.56, 0.012)
      block(wheel, brake, 0.068, 0.099, 0, 0.037, 0.014, 0.103, 0.008)
      for (let j = 0; j < 5; j++) {
        const a = (j * 2 * pi) / 5 + 0.19
        block(
          wheel,
          alloy,
          Math.sin(a) * 0.061,
          0.109,
          Math.cos(a) * 0.061,
          0.021,
          0.023,
          0.111,
          0.003,
        ).rotation.y = a + 0.08
      }
      disk(dark, 0.116, 0.035, 0.019)
      disk(edge, 0.126, 0.018, 0.01)
    }
  }
  for (const [m, coords] of faces) {
    const g = new T.BufferGeometry()
    g.setAttribute('position', new T.Float32BufferAttribute(coords, 3))
    g.computeVertexNormals()
    const finish = m.clone()
    finish.side = T.DoubleSide
    add(p, g, finish)
  }
  p.traverse((o) => {
    if (o.material?.isMeshStandardMaterial && o.material.metalness > 0.24)
      o.material.onBeforeCompile = studioReflections
  })
}
// Obsidian hood, split ceramic shell, luminous keyhole and copper seams.
function anon(root) {
  const p = child(root, 0, 0.61, 0)
  p.rotation.set(-0.1, 0.15, -0.04)
  const dark = material('#16132e', 0.22),
    trim = material('#553497', 0.34),
    china = material('#f6f8ff', 0.25, 0.25),
    gold = material('#ffa23b', 0.48),
    lit = glow('#39fce6')
  rings(
    p,
    dark,
    smoothProfile([
      [-0.59, 0, -0.06, 0.5, 0.33],
      [-0.54, 0, -0.08, 0.53, 0.34],
      [-0.33, 0, -0.04, 0.43, 0.26],
      [0.13, 0, -0.05, 0.52, 0.36],
      [0.43, 0, -0.07, 0.37, 0.29],
      [0.61, 0, -0.05, 0.06, 0.04],
      [0.64, 0, -0.04, 0.001, 0.001],
    ]),
    upright,
  )
  for (const k of [-1, 1]) {
    const side = child(p, 0, 0, 0.405)
    side.rotation.y = k * 0.43
    const panel = (m, points, z, t = 0.035) =>
      slab(
        side,
        m,
        points.map(([x, y]) => [k * x, y]),
        z,
        t,
      )
    panel(
      trim,
      [
        [0, -0.445],
        [0.34, -0.18],
        [0.49, 0.205],
        [0.29, 0.43],
        [0, 0.49],
      ],
      -0.075,
      0.11,
    )
    panel(
      china,
      [
        [0, -0.428],
        [0.31, -0.163],
        [0.437, 0.181],
        [0.31, 0.357],
        [0, 0.41],
      ],
      -0.019,
      0.085,
    )
    panel(
      dark,
      [
        [0.05, 0.038],
        [0.34, 0.138],
        [0.256, -0.013],
        [0.114, -0.032],
      ],
      0.031,
    )
    panel(
      lit,
      [
        [0.111, 0.036],
        [0.264, 0.082],
        [0.211, 0.019],
        [0.146, 0.004],
      ],
      0.052,
      0.008,
    )
    panel(
      gold,
      [
        [0.084, 0.112],
        [0.296, 0.219],
        [0.355, 0.203],
        [0.182, 0.131],
      ],
      0.033,
      0.014,
    )
    panel(
      trim,
      [
        [0.01, -0.211],
        [0.229, -0.136],
        [0.068, -0.233],
        [0.006, -0.24],
      ],
      0.032,
      0.016,
    )
    panel(
      dark,
      [
        [0, -0.284],
        [0.068, -0.269],
        [0.009, -0.428],
        [0, -0.428],
      ],
      0.033,
      0.015,
    )
    panel(
      gold,
      [
        [0, 0.39],
        [0.076, 0.3],
        [0, 0.218],
      ],
      0.033,
      0.012,
    )
    panel(
      trim,
      [
        [0.045, -0.562],
        [0.471, -0.545],
        [0.407, -0.264],
      ],
      -0.12,
      0.06,
    )
  }
  oval(p, lit, 0, 0.302, 0.453, 0.028)
  hoop(p, gold, 0, -0.479, 0.322, 0.061, 0.014)
}
// Faceted desk bronzes. Each cross-section is in the XY plane at a
// different depth. The crest, cheek planes and jaw are separate castings.
function casting(p, m, rows) {
  const outline = [
    [-0.49, 1],
    [0.49, 1],
    [0.91, 0.63],
    [1, 0.15],
    [0.78, -0.62],
    [0.39, -1],
    [-0.39, -1],
    [-0.78, -0.62],
    [-1, 0.15],
    [-0.91, 0.63],
  ]
  return hull(
    p,
    m,
    rows.map(([z, y, w, h, x = 0]) => outline.map(([a, b]) => [x + a * w, y + h * b, z])),
  )
}
// Taper a horn along its actual curve. The sections stay normal to the
// centre line from the root out to the polished point.
function sweep(p, m, points, segments = 12) {
  const path = smoothProfile(points)
  return rings(
    p,
    m,
    path.map(([x, y, z, r], i) => {
      const a = path[Math.max(0, i - 1)],
        b = path[Math.min(i + 1, path.length - 1)]
      const u = new T.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]).normalize()
      const v = new T.Vector3(-u.y, u.x, 0).normalize()
      const w = new T.Vector3().crossVectors(u, v)
      return [x, y, z, r, v, w]
    }),
    ([x, y, z, r, v, w], s, c) => [
      x + r * (s * v.x + c * w.x),
      y + r * (s * v.y + c * w.y),
      z + r * (s * v.z + c * w.z),
    ],
    0,
    2 * pi,
    segments,
  )
}
function plinth(p, mat, edge, paint) {
  cylinder(p, mat, 0, 0.085, 0, 0.395, 0.442, 0.09, 10)
  cylinder(p, edge, 0, 0.145, 0, 0.407, 0.407, 0.033, 10)
  cylinder(p, paint, 0, 0.174, 0, 0.39, 0.39, 0.025, 10)
  cylinder(p, mat, 0, 0.22, 0, 0.327, 0.381, 0.078, 10)
}
const sides = [-1, 1]
function facets(p, k, m, xy, z, depth, peak) {
  const coords = xy.map(([x, y]) => [x * k, y, z])
  const ridge = [peak[0] * k, peak[1], z + depth]
  return hull(p, m, [coords, coords.map(() => ridge)])
}
function bull(root) {
  const p = child(root, 0, 0, -0.05)
  p.rotation.y = 0.12
  const bronze = material('#d48a3d', 0.49, 0.32),
    shade = material('#83411e', 0.46, 0.37),
    glint = material('#ffb954', 0.52, 0.29),
    alloy = material('#ffdb8a', 0.42, 0.25),
    dark = material('#382022', 0.36, 0.38),
    onyx = material('#161b29', 0.44, 0.36),
    green = glow('#3eff9f')
  plinth(p, onyx, bronze, green)
  casting(p, shade, [
    [-0.36, 0.54, 0.21, 0.26],
    [-0.22, 0.61, 0.435, 0.363],
    [0.01, 0.583, 0.448, 0.358],
    [0.24, 0.54, 0.26, 0.315],
  ])
  const h = child(p, 0, 0.67, 0.016)
  h.rotation.x = -0.135
  // Broad poll, deep cheek wedge and a long bridge down to the nose.
  casting(h, bronze, [
    [-0.174, 0.057, 0.313, 0.295],
    [0.042, 0.067, 0.382, 0.32],
    [0.225, 0.071, 0.321, 0.279],
    [0.33, 0.005, 0.243, 0.235],
    [0.454, -0.137, 0.15, 0.135],
  ])
  casting(h, glint, [
    [0.262, 0.107, 0.109, 0.154],
    [0.368, 0.043, 0.094, 0.121],
    [0.517, -0.136, 0.115, 0.103],
  ])
  for (const k of sides) {
    facets(
      p,
      k,
      bronze,
      [
        [0.208, 0.27],
        [0.456, 0.348],
        [0.514, 0.553],
        [0.396, 0.726],
        [0.24, 0.74],
      ],
      -0.12,
      0.33,
      [0.32, 0.438],
    )
    facets(
      p,
      k,
      glint,
      [
        [0.089, 0.232],
        [0.294, 0.296],
        [0.408, 0.552],
        [0.142, 0.413],
      ],
      0.048,
      0.24,
      [0.22, 0.308],
    )
    facets(
      h,
      k,
      bronze,
      [
        [0.26, 0.135],
        [0.53, 0.11],
        [0.452, -0.014],
        [0.287, -0.034],
      ],
      0,
      0.095,
      [0.35, 0.055],
    )
    facets(
      h,
      k,
      shade,
      [
        [0.308, 0.071],
        [0.489, 0.095],
        [0.334, 0.012],
      ],
      0.062,
      0.036,
      [0.35, 0.054],
    )
    sweep(
      h,
      alloy,
      [
        [0.232 * k, 0.197, 0, 0.122],
        [0.347 * k, 0.223, 0.062, 0.111],
        [0.502 * k, 0.242, 0.098, 0.091],
        [0.585 * k, 0.326, 0.144, 0.064],
        [0.619 * k, 0.456, 0.191, 0.036],
        [0.615 * k, 0.559, 0.23, 0.003],
      ],
      16,
    )
    // Recessed eye sockets, a narrow cut of emerald and a heavy brow ridge.
    const plate = (m, pts, z, d) =>
      slab(
        h,
        m,
        pts.map(([x, y]) => [k * x, y]),
        z,
        d,
      )
    plate(
      dark,
      [
        [0.066, 0.068],
        [0.298, 0.161],
        [0.256, 0.014],
        [0.118, -0.005],
      ],
      0.329,
      0.052,
    )
    plate(
      green,
      [
        [0.104, 0.059],
        [0.247, 0.111],
        [0.214, 0.051],
        [0.14, 0.035],
      ],
      0.361,
      0.009,
    )
    facets(
      h,
      k,
      glint,
      [
        [0.015, 0.106],
        [0.123, 0.222],
        [0.348, 0.231],
        [0.291, 0.128],
        [0.082, 0.052],
      ],
      0.323,
      0.086,
      [0.169, 0.14],
    )
    facets(
      h,
      k,
      bronze,
      [
        [0.227, 0.024],
        [0.313, 0.077],
        [0.279, -0.051],
        [0.164, -0.192],
        [0.127, -0.084],
      ],
      0.281,
      0.088,
      [0.23, -0.018],
    )
    facets(
      h,
      k,
      shade,
      [
        [0.046, 0.248],
        [0.22, 0.345],
        [0.306, 0.239],
        [0.183, 0.184],
      ],
      0.205,
      0.092,
      [0.193, 0.265],
    )
  }
  casting(h, shade, [
    [0.326, -0.206, 0.163, 0.119],
    [0.455, -0.233, 0.18, 0.101],
    [0.535, -0.26, 0.125, 0.068],
  ])
  casting(h, bronze, [
    [0.392, -0.17, 0.172, 0.118],
    [0.506, -0.18, 0.21, 0.116],
    [0.594, -0.18, 0.17, 0.092],
  ])
  for (const k of sides) {
    oval(h, dark, k * 0.111, -0.175, 0.59, 0.047, 0.032, 0.017).rotation.z = k * 0.54
    oval(h, onyx, k * 0.109, -0.175, 0.603, 0.031, 0.021, 0.009).rotation.z = k * 0.54
  }
  hoop(h, alloy, 0, -0.282, 0.61, 0.095, 0.022)
}
function bear(root) {
  const p = child(root, 0, 0, -0.048)
  p.rotation.y = -0.038
  const gunmetal = material('#526787', 0.41, 0.39),
    highlight = material('#97aeca', 0.42, 0.32),
    steel = material('#758cab', 0.45, 0.35),
    blue = material('#314263', 0.29, 0.37),
    black = material('#101527', 0.25, 0.36),
    silver = material('#e4edfc', 0.26, 0.3),
    red = glow('#ff4457'),
    gums = material('#8c192f', 0.13, 0.41),
    mouth = material('#260e22', 0.12, 0.46)
  plinth(p, black, steel, red)
  casting(p, blue, [
    [-0.344, 0.616, 0.21, 0.246],
    [-0.196, 0.601, 0.441, 0.415],
    [0.027, 0.603, 0.482, 0.398],
    [0.189, 0.579, 0.388, 0.344],
  ])
  const h = child(p, 0, 0.714, 0.024)
  h.rotation.x = -0.205
  casting(h, gunmetal, [
    [-0.192, 0.067, 0.305, 0.33],
    [0.033, 0.071, 0.422, 0.343],
    [0.182, 0.055, 0.382, 0.324],
    [0.334, 0.047, 0.266, 0.231],
  ])
  for (const k of sides) {
    // Short cropped ears, cheek ruff and a cut-metal shoulder silhouette.
    const ear = child(h, 0.323 * k, 0.326, -0.021)
    ear.rotation.z = -k * 0.46
    casting(ear, steel, [
      [-0.073, 0, 0.079, 0.093],
      [0, 0, 0.125, 0.13],
      [0.068, 0.002, 0.108, 0.107],
    ])
    casting(ear, black, [
      [0.066, 0, 0.078, 0.077],
      [0.079, 0, 0.063, 0.064],
    ])
    facets(
      p,
      k,
      gunmetal,
      [
        [0.219, 0.23],
        [0.481, 0.264],
        [0.561, 0.491],
        [0.439, 0.758],
        [0.31, 0.734],
      ],
      -0.083,
      0.302,
      [0.427, 0.533],
    )
    facets(
      h,
      k,
      steel,
      [
        [0.24, 0.23],
        [0.394, 0.14],
        [0.483, -0.04],
        [0.372, -0.018],
        [0.259, 0.042],
      ],
      0.128,
      0.136,
      [0.328, 0.094],
    )
    facets(
      h,
      k,
      gunmetal,
      [
        [0.275, 0.119],
        [0.4, 0.036],
        [0.44, -0.179],
        [0.296, -0.096],
        [0.205, -0.026],
      ],
      0.157,
      0.14,
      [0.306, 0.002],
    )
    facets(
      h,
      k,
      steel,
      [
        [0.22, 0.031],
        [0.346, -0.083],
        [0.353, -0.267],
        [0.221, -0.188],
        [0.15, -0.075],
      ],
      0.17,
      0.145,
      [0.281, -0.073],
    )
    facets(
      h,
      k,
      blue,
      [
        [0.16, -0.09],
        [0.293, -0.134],
        [0.26, -0.332],
        [0.142, -0.246],
      ],
      0.13,
      0.137,
      [0.189, -0.211],
    )
    // Narrow eyes framed in deep recesses.
    const plate = (m, pts, z, d) =>
      slab(
        h,
        m,
        pts.map(([x, y]) => [k * x, y]),
        z,
        d,
      )
    plate(
      black,
      [
        [0.051, 0.074],
        [0.299, 0.161],
        [0.258, 0.044],
        [0.104, 0.021],
      ],
      0.328,
      0.043,
    )
    plate(
      red,
      [
        [0.088, 0.082],
        [0.233, 0.131],
        [0.204, 0.077],
        [0.131, 0.055],
      ],
      0.356,
      0.01,
    )
    facets(
      h,
      k,
      steel,
      [
        [0.015, 0.192],
        [0.083, 0.37],
        [0.259, 0.301],
        [0.229, 0.174],
      ],
      0.157,
      0.138,
      [0.13, 0.274],
    )
    facets(
      h,
      k,
      steel,
      [
        [0.012, 0.089],
        [0.12, 0.238],
        [0.318, 0.209],
        [0.251, 0.137],
        [0.078, 0.08],
      ],
      0.318,
      0.077,
      [0.154, 0.176],
    )
    facets(
      h,
      k,
      gunmetal,
      [
        [0.229, 0.045],
        [0.338, 0.116],
        [0.283, -0.033],
        [0.186, -0.069],
        [0.117, 0.01],
      ],
      0.272,
      0.108,
      [0.255, 0.005],
    )
    // Hooked foreclaws coming down over the pedestal.
    casting(p, blue, [
      [0.047, 0.407, 0.074, 0.128, k * 0.425],
      [0.186, 0.382, 0.127, 0.129, k * 0.418],
      [0.293, 0.345, 0.102, 0.098, k * 0.403],
    ])
    for (let i = -1; i <= 1; i++) {
      const x = k * (0.404 + i * 0.069)
      sweep(
        p,
        highlight,
        [
          [x, 0.35, 0.274, 0.029],
          [x, 0.309, 0.338, 0.031],
          [x - k * 0.012, 0.254, 0.353, 0.021],
          [x - k * 0.04, 0.208, 0.34, 0.001],
        ],
        8,
      )
    }
  }
  // A dropped jaw, dark mouth cavity and separate upper and lower canines.
  casting(h, gunmetal, [
    [0.135, -0.205, 0.16, 0.103],
    [0.288, -0.284, 0.184, 0.11],
    [0.448, -0.319, 0.15, 0.085],
  ])
  casting(h, mouth, [
    [0.239, -0.184, 0.199, 0.159],
    [0.39, -0.191, 0.177, 0.166],
    [0.476, -0.183, 0.139, 0.135],
  ])
  casting(h, gums, [
    [0.443, -0.277, 0.087, 0.053],
    [0.488, -0.283, 0.101, 0.032],
  ])
  casting(h, highlight, [
    [0.256, 0.038, 0.144, 0.127],
    [0.401, 0.016, 0.161, 0.12],
    [0.539, -0.014, 0.183, 0.097],
  ])
  for (const k of sides) {
    casting(h, steel, [
      [0.34, -0.047, 0.102, 0.073, k * 0.11],
      [0.504, -0.043, 0.088, 0.078, k * 0.108],
      [0.557, -0.061, 0.063, 0.049, k * 0.097],
    ])
    const fang = cylinder(h, silver, 0.134 * k, -0.156, 0.529, 0.038, 0.003, 0.154, 8)
    fang.rotation.z = -k * 0.18
    cylinder(h, silver, 0.101 * k, -0.271, 0.485, 0.002, 0.029, 0.097, 8).rotation.z = -k * 0.1
    cylinder(h, silver, 0.053 * k, -0.113, 0.525, 0.028, 0.014, 0.053, 6)
  }
  casting(h, black, [
    [0.481, 0.014, 0.132, 0.086],
    [0.578, 0.007, 0.12, 0.074],
    [0.606, 0.002, 0.079, 0.052],
  ])
  for (const k of sides)
    oval(h, blue, 0.059 * k, 0.016, 0.6, 0.028, 0.017, 0.012).rotation.z = k * 0.3
}

// Two corner-cutting passes round the transitions between measured sections.
function smoothProfile(rows) {
  for (let i = 0; i < 2; i++) {
    const samples = [rows[0]]
    for (let j = 1; j < rows.length; j++) {
      for (const t of [0.25, 0.75])
        samples.push(rows[j - 1].map((v, k) => (1 - t) * v + t * rows[j][k]))
    }
    rows = [...samples, rows.at(-1)]
  }
  return rows
}
// Rings share vertices so the silhouettes shade smoothly, even on tiny models.
// A partial turn can cover one face of the same shape in a second color.
function rings(parent, m, rows, point, start = 0, span = 2 * pi, steps = 36) {
  const vertices = [],
    indices = []
  const closed = span === 2 * pi
  const count = closed ? steps : steps + 1
  rows.forEach((row, j) => {
    for (let i = 0; i < count; ++i) {
      const t = start + (i * span) / steps
      vertices.push(...point(row, Math.sin(t), Math.cos(t)))
      if (j && i < steps) {
        const a = (j - 1) * count + i,
          b = (j - 1) * count + ((i + 1) % count)
        indices.push(a, b, a + count, b, b + count, a + count)
      }
    }
  })
  const g = new T.BufferGeometry()
  g.setAttribute('position', new T.Float32BufferAttribute(vertices, 3))
  g.setIndex(indices)
  g.computeVertexNormals()
  const surface = m.clone()
  surface.side = T.DoubleSide
  return add(parent, g, surface)
}
const upright = ([y, x, z, w, d], s, c) => [x + s * w, y, z + c * d]
// A reclining Shiba. The muzzle, stop, brow and cheek ruff all belong to
// one curved surface, so the markings follow the coat as the piece turns.
// A reclining Shiba. The muzzle, stop, brow and cheek ruff all belong to
// one curved surface, so the markings follow the coat as the piece turns.
// A reclining Shiba. The muzzle, stop, brow and cheek ruff all belong to
// one curved surface, so the markings follow the coat as the piece turns.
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
  const p = child(root, 0, 0, -0.035)
  const biscuit = material('#cf8945', 0.025, 0.78),
    buff = material('#e8b973', 0.012, 0.76),
    ivory = material('#fff1d5', 0.016, 0.79),
    inner = material('#854934', 0.012, 0.73),
    ink = material('#22191b', 0.025, 0.61),
    nose = material('#262025', 0.025, 0.43),
    glimmer = glow('#fffdf1'),
    pupil = material('#110e16', 0.025, 0.27)
  const spot = (x, y, a, b) => Math.exp(-((x / a) ** 2 + (y / b) ** 2))
  const clamp = (t) => Math.max(0, Math.min(1, t))
  const h = child(p, -0.002, 0.675, 0.029)
  h.rotation.set(-0.12, -0.124, 0.069)
  // Body tucks back beneath the shoulders. Front paws cross at the wrist.
  oval(p, biscuit, 0.044, 0.306, -0.167, 0.369, 0.261, 0.41).rotation.z = -0.16
  oval(p, buff, 0.022, 0.392, -0.016, 0.312, 0.276, 0.282)
  oval(p, ivory, -0.014, 0.363, 0.088, 0.245, 0.247, 0.206)
  // The hind legs fold under the flank. A two-tone curl rests on the rump.
  const curl = child(p, 0.226, 0.351, -0.378)
  curl.rotation.y = 0.48
  const path = Array.from({ length: 42 }, (_, i) => i / 41)
  const spiral = (a, s, c) => {
    const t = -2.31 + 6.93 * a,
      r = 0.181 - 0.139 * a,
      w = 0.076 + 0.022 * Math.sin(pi * a) - 0.073 * a ** 8
    return [(r + w * s) * Math.cos(t), (r + w * s) * Math.sin(t), w * c + 0.053 * a]
  }
  rings(curl, buff, path.slice(0, 31), spiral, 0, 2 * pi, 18)
  rings(curl, ivory, path.slice(30), spiral, 0, 2 * pi, 18)
  for (const k of sides) {
    oval(p, biscuit, k * 0.232, 0.244, -0.197, 0.162, 0.188, 0.207).rotation.x = 0.44
    oval(p, buff, k * 0.283, 0.129, -0.132, 0.103, 0.077, 0.177)
    oval(p, ivory, k * 0.298, 0.118, -0.018, 0.078, 0.064, 0.113)
    const arm = child(p, k * 0.128 - 0.03, k === 1 ? 0.168 : 0.108, 0.186)
    arm.rotation.y = -k * 0.72
    arm.rotation.x = 0.08
    oval(arm, buff, 0, 0.036, -0.036, 0.097, 0.098, 0.206).rotation.x = 0.35
    oval(arm, ivory, 0, 0, 0.124, 0.09, 0.076, 0.196)
    for (let i = -1; i <= 1; i++) {
      oval(arm, ivory, i * 0.051, 0, i === 0 ? 0.302 : 0.29, 0.042, 0.058, 0.071)
      oval(arm, inner, i * 0.051, -0.021, i === 0 ? 0.366 : 0.357, 0.009, 0.009, 0.014)
    }
    // Pricked ears with a forward fold and a dark inner edge.
    const ear = child(h, k * 0.219, 0.225 + (k === 1 ? 0.009 : -0.01), -0.043)
    ear.rotation.z = -k * 0.167 - 0.066
    ear.rotation.y = k * 0.266
    ear.rotation.x = 0.067
    rings(
      ear,
      biscuit,
      smoothProfile([
        [-0.13, 0, 0, 0.157, 0.134],
        [0.02, 0, 0, 0.15, 0.106],
        [0.119, k * 0.009, 0.006, 0.113, 0.087],
        [0.217, k * 0.027, 0.027, 0.056, 0.053],
        [0.249, k * 0.032, 0.045, 0.026, 0.027],
        [0.252, k * 0.033, 0.048, 0.002, 0.003],
      ]),
      upright,
    )
    rings(
      ear,
      inner,
      smoothProfile([
        [-0.027, 0, 0.081, 0.088, 0.033],
        [0.051, 0.002 * k, 0.093, 0.098, 0.026],
        [0.133, 0.013 * k, 0.08, 0.07, 0.024],
        [0.195, 0.026 * k, 0.083, 0.032, 0.016],
        [0.213, 0.03 * k, 0.084, 0.002, 0.002],
      ]),
      upright,
    )
    sweep(
      ear,
      buff,
      [
        [k * 0.082, -0.003, 0.086, 0.021],
        [k * 0.1, 0.068, 0.081, 0.018],
        [k * 0.062, 0.158, 0.091, 0.013],
        [k * 0.03, 0.216, 0.089, 0.007],
      ],
      9,
    )
  }
  const width = (y) => 0.422 * (1 - (0.12 * y) / 0.363 + 0.04 * spot(0, y + 0.107, 1, 0.122))
  const muzzle = (x, y) =>
    0.211 * Math.exp(-(((x / 0.192) ** 2 + ((y + 0.112) / 0.14) ** 2) ** 1.33)) +
    0.046 * spot(x, y + 0.199, 0.143, 0.076) +
    0.031 * spot(Math.abs(x) - 0.215, y + 0.107, 0.147, 0.097) +
    0.022 * spot(Math.abs(x) - 0.188, y - 0.111, 0.093, 0.059) -
    0.019 * spot(Math.abs(x) - 0.175, y - 0.047, 0.077, 0.06)
  const surface = (x, y) =>
    0.339 * Math.sqrt(Math.max(0, 1 - (x / width(y)) ** 2 - (y / 0.363) ** 2)) + muzzle(x, y)
  const shade = '#a55c2e',
    fur = '#d38a3d',
    light = '#edb76e',
    white = '#fff2d7'
  const mesh = new T.BufferGeometry(),
    xyz = [],
    colors = [],
    indices = []
  const nx = 124,
    ny = 76
  let seed = 48731
  for (let j = 0; j <= ny; j++) {
    const b = (j / ny - 0.5) * pi,
      y = 0.363 * Math.sin(b),
      r = Math.cos(b)
    for (let i = 0; i <= nx; i++) {
      const a = (i / nx - 0.5) * 2 * pi,
        x = width(y) * r * Math.sin(a),
        u = Math.abs(x)
      const front = clamp(Math.cos(a) * 4)
      const z = 0.339 * r * Math.cos(a) + front * muzzle(x, y)
      xyz.push(x, y, z)
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
      const variation = seed / 4294967296 - 0.5
      const c = new T.Color(shade).lerp(
        new T.Color(fur),
        clamp(0.58 + 1.9 * y + 0.39 * front - 0.36 * spot(x, y - 0.19, 0.057, 0.13)),
      )
      c.lerp(new T.Color(light), front * (0.115 + 0.33 * spot(u - 0.31, y - 0.027, 0.12, 0.204)))
      c.lerp(new T.Color(white), front * 0.57 * spot(u - 0.171, y - 0.126, 0.081, 0.041))
      c.lerp(new T.Color('#67341d'), front * 0.84 * spot(u - 0.172, y - 0.045, 0.098, 0.055))
      const band =
        -0.128 + 0.116 * spot(x, y + 0.105, 0.19, 0.44) + 0.115 * spot(u - 0.361, y, 0.137, 0.25)
      const cream = clamp((band - y + 0.034 + variation * 0.022) / 0.1)
      c.lerp(new T.Color(white), cream * (0.84 + 0.16 * front))
      c.multiplyScalar(0.98 + 0.115 * variation)
      colors.push(c.r, c.g, c.b)
      if (i && j) {
        const t = j * (nx + 1) + i
        indices.push(t - nx - 2, t - nx - 1, t, t - nx - 2, t, t - 1)
      }
    }
  }
  mesh.setIndex(indices)
  mesh.setAttribute('position', new T.Float32BufferAttribute(xyz, 3))
  mesh.setAttribute('color', new T.Float32BufferAttribute(colors, 3))
  mesh.computeVertexNormals()
  add(h, mesh, new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.86, metalness: 0.01 }))
  // Dark upper lids and a hint of sclera on the inside of the glance.
  for (const k of sides) {
    const x = k * 0.165,
      y = 0.043
    const e = child(h, x, y, surface(x, y) - 0.009)
    e.rotation.order = 'YXZ'
    e.rotation.y = k * 0.52
    e.rotation.x = -0.304
    e.rotation.z = k * 0.21
    oval(e, ink, 0, 0, 0, 0.066, 0.04, 0.03)
    oval(e, ivory, -0.002, 0, 0.011, 0.059, 0.031, 0.029)
    oval(e, material('#643622', 0.03, 0.4), 0.009, 0, 0.017, 0.047, 0.037, 0.032)
    oval(e, pupil, 0.012, 0.002, 0.028, 0.036, 0.034, 0.024)
    oval(e, glimmer, -0.002, 0.016, 0.051, 0.009, 0.009, 0.004)
    oval(e, glimmer, 0.032, -0.012, 0.046, 0.004, 0.004, 0.003)
    sweep(
      e,
      ink,
      [
        [-0.068, 0.002, 0, 0.003],
        [-0.041, 0.037, 0.008, 0.007],
        [0, 0.048, 0.008, 0.008],
        [0.049, 0.036, 0.008, 0.007],
        [0.073, 0.003, -0.003, 0.003],
      ],
      8,
    )
    for (const [u, v] of [
      [0.089, -0.13],
      [0.125, -0.151],
      [0.108, -0.166],
      [0.148, -0.123],
    ]) {
      oval(h, inner, k * u, v, surface(k * u, v) + 0.001, 0.0048)
    }
  }
  const lip = []
  for (let i = -15; i <= 15; i++) {
    const t = i / 15,
      x = 0.183 * t,
      y = -0.204 + 0.038 * t * t + 0.004 * t + 0.008 * Math.exp(-t * t * 65)
    lip.push([x, y, surface(x, y), 0.004 + 0.004 * (1 - t * t)])
  }
  sweep(h, ink, lip, 9)
  sweep(
    h,
    ink,
    [
      [-0.001, -0.126, surface(0, -0.126), 0.007],
      [0, -0.167, surface(0, -0.167), 0.005],
      [0, -0.2, surface(0, -0.2), 0.005],
    ],
    8,
  )
  rings(
    h,
    nose,
    smoothProfile([
      [-0.14, 0, 0.54, 0.008, 0.011],
      [-0.128, 0, 0.549, 0.047, 0.027],
      [-0.085, 0, 0.55, 0.087, 0.052],
      [-0.045, 0, 0.525, 0.085, 0.047],
      [-0.026, 0, 0.487, 0.058, 0.035],
      [-0.021, 0, 0.455, 0.004, 0.01],
    ]),
    upright,
  )
  for (const k of sides) {
    oval(h, pupil, k * 0.045, -0.088, 0.583, 0.02, 0.013, 0.012).rotation.z = 0.42 * k
  }
  oval(h, material('#786b65', 0.02, 0.45), -0.008, -0.053, 0.574, 0.028, 0.006, 0.005)
}

function whale(root) {
  const p = child(root, -0.009, 0.016)
  p.rotation.set(-0.145, 0.765, 0.02)
  const ocean = material('#118eea', 0.11, 0.36),
    fin = material('#1265db', 0.13, 0.32),
    foam = material('#cef7ff', 0.03, 0.45),
    spray = material('#1edcff', 0.16, 0.21),
    sky = material('#53c9ff', 0.13, 0.32),
    ink = material('#111738', 0.09, 0.27),
    bright = glow('#f5feff')
  // Rounded forehead, broad belly and a narrowing, upturned tailstock.
  const profile = smoothProfile([
    [-0.661, 0.443, 0.003, 0.004],
    [-0.649, 0.46, 0.11, 0.113],
    [-0.606, 0.47, 0.215, 0.212],
    [-0.53, 0.484, 0.307, 0.298],
    [-0.414, 0.471, 0.396, 0.365],
    [-0.257, 0.46, 0.431, 0.408],
    [-0.094, 0.453, 0.403, 0.394],
    [0.05, 0.436, 0.363, 0.36],
    [0.183, 0.419, 0.287, 0.289],
    [0.283, 0.431, 0.19, 0.211],
    [0.366, 0.47, 0.131, 0.15],
    [0.429, 0.541, 0.098, 0.115],
    [0.471, 0.632, 0.076, 0.096],
    [0.494, 0.706, 0.049, 0.061],
    [0.51, 0.734, 0.009, 0.019],
  ])
  const back = ([x, y, ry, rz], s, c) => [x, y + ry * c, rz * s]
  rings(p, ocean, profile, back, -1.969, 3.938, 36)
  rings(p, foam, profile, back, 1.969, 2 * pi - 3.938, 24)
  // Forked flukes, each tapered to a swept tip.
  const tail = child(p, 0.49, 0.642, 0)
  tail.rotation.y = -0.29
  for (const k of [-1, 1]) {
    rings(
      tail,
      ocean,
      smoothProfile([
        [-0.027, 0, 0, 0.035, 0.061],
        [0.044, 0.039 * k, 0, 0.075, 0.094],
        [0.109, 0.083 * k, 0.001, 0.099, 0.125],
        [0.155, 0.132 * k, 0.008, 0.105, 0.111],
        [0.213, 0.167 * k, 0.012, 0.076, 0.082],
        [0.263, 0.182 * k, 0.013, 0.04, 0.057],
        [0.325, 0.183 * k, -0.005, 0.001, 0.001],
      ]),
      upright,
    )
    // A swept paddle flipper on each side.
    const paddle = child(p, 0.052, 0.328, k * 0.301)
    paddle.rotation.set(0, -k * 0.49, -0.58)
    oval(paddle, fin, 0.102, 0, 0, 0.222, 0.099, 0.072)
    const eye = child(p, -0.36, 0.466, k * 0.39)
    eye.rotation.y = k === 1 ? -0.214 : pi + 0.214
    oval(eye, ink, 0, 0, 0, 0.071, 0.078, 0.034)
    oval(eye, bright, -0.014, 0.023, 0.033, 0.023, 0.024, 0.01)
    oval(eye, bright, 0.025, -0.02, 0.031, 0.011, 0.011, 0.007)
    oval(eye, material('#ff879a'), 0.063, -0.101, -0.009, 0.049, 0.021, 0.014)
    for (const [x, y, z, r] of [
      [-0.069, 0.671, 0.328, 0.033],
      [0.013, 0.628, 0.317, 0.045],
      [0.094, 0.588, 0.293, 0.025],
    ])
      oval(p, sky, x, y, k * z, r, r * 0.73, r * 0.52)
  }
  // An upturned smile follows the exact profile of the belly.
  const lip = profile.filter((row) => row[0] < -0.45)
  for (const k of [-1, 1]) {
    const smile = lip.map(([x, y, ry, rz], i) => {
      const t = i / (lip.length - 1)
      const angle = 1.86 + 0.16 * Math.sin(t * pi) - 0.29 * t ** 4
      return [x, y + ry * Math.cos(angle), k * rz * Math.sin(angle)]
    })
    const stroke = smile.map(([x, y, z], i) => {
      const a = smile[Math.max(0, i - 1)],
        b = smile[Math.min(i + 1, smile.length - 1)]
      return [x, y, z, Math.atan2(b[2] - a[2], b[0] - a[0])]
    })
    rings(
      p,
      ink,
      stroke,
      ([x, y, z, a], s, c) => [
        x - 0.015 * s * Math.sin(a),
        y + 0.015 * c,
        z + 0.015 * s * Math.cos(a),
      ],
      0,
      2 * pi,
      10,
    )
    oval(p, ink, ...smile.at(-1), 0.017)
  }
  oval(p, ink, ...lip[0].slice(0, 2), 0, 0.015)
  // Water plume with two curling branches and a taller central drop.
  for (const k of [-1, 1]) {
    const sprayArm = child(p, -0.214, 0.838, 0)
    sprayArm.scale.y = k === 1 ? 1 : 0.79
    rings(
      sprayArm,
      spray,
      smoothProfile([
        [-0.025, 0, 0, 0.018, 0.026],
        [0.049, 0.018 * k, 0, 0.031, 0.032],
        [0.11, 0.054 * k, 0, 0.034, 0.033],
        [0.16, 0.097 * k, 0, 0.045, 0.035],
        [0.184, 0.147 * k, 0, 0.068, 0.052],
        [0.203, 0.165 * k, 0, 0.067, 0.055],
        [0.235, 0.17 * k, 0, 0.044, 0.038],
        [0.25, 0.173 * k, 0, 0.003, 0.003],
      ]),
      upright,
    )
    oval(sprayArm, spray, 0.244 * k, 0.12, 0.005, 0.041, 0.059, 0.04).rotation.z = k * 0.34
  }
  oval(p, spray, -0.226, 1.16, 0, 0.042, 0.073, 0.043).rotation.z = 0.11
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
// A pair of narrow studio lights reflected in the facets. The board has
// no environment map, so use view-space reflection and a grazing highlight.
function studioReflections(shader) {
  const hook = '#include <opaque_fragment>'
  shader.fragmentShader = shader.fragmentShader.replace(
    hook,
    `
    vec3 reflectionDir = reflect(-geometryViewDir,normal);
    float copperRim = pow(1.0 - max(0.0,dot(geometryViewDir,normal)),3.5);
    float keyPanel = 1.0 - smoothstep(.03,.25,abs(reflectionDir.y + .29*reflectionDir.x - .72));
    float edgePanel = 1.0 - smoothstep(.02,.14,abs(reflectionDir.x + .84));
    float softPanel = 1.0 - smoothstep(.04,.36,abs(reflectionDir.x - .97));
    vec3 brushed = mix(diffuseColor.rgb, vec3(1.),0.075);
    outgoingLight += metalnessFactor * brushed * (keyPanel*.74+edgePanel*.58+softPanel*.48+copperRim*.9);
    #include <opaque_fragment>
  `,
  )
}

export function makePiece(id) {
  const p = new T.Group()
  ;[lambo, anon, doge, rocket, whale, bull, bear, pizza][id](p)
  if (id === 5 || id === 6)
    p.traverse((o) => {
      if (o.material?.isMeshStandardMaterial) o.material.onBeforeCompile = studioReflections
    })
  return p
}

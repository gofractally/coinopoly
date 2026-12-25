// Deterministic relief in lunar coordinates. Both renderers see the same
// maria, impact basins, crater rims and bright ejecta on the near side.
export function lunarMap(flat = false) {
  const canvas = document.createElement('canvas')
  const w = (canvas.width = flat ? 536 : 768)
  const h = (canvas.height = flat ? w : w / 2)
  const ctx = canvas.getContext('2d')
  const image = ctx.createImageData(w, h)
  let seed = 7261
  const next = () => (seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 4294967296
  const grid = Float32Array.from({ length: 65536 }, () => next() - 0.5)
  function noise(u, v) {
    const p = (Math.floor(u) + 256 * Math.floor(v)) & 65535
    const x = u - Math.floor(u),
      y = v - Math.floor(v)
    return (
      (1 - y) * ((1 - x) * grid[p] + x * grid[(p + 1) & 65535]) +
      y * ((1 - x) * grid[(p + 256) & 65535] + x * grid[(p + 257) & 65535])
    )
  }
  const craters = [
    [-0.64, 0.32, 0.165],
    [-0.32, 0.64, 0.079],
    [0.45, 0.2, 0.22],
    [0.1, -0.16, 0.09],
    [0.62, 0.45, 0.065],
    [0.02, 0.77, 0.107],
    [-0.36, -0.1, 0.065],
    [0.09, 0.08, 0.035],
    [0.78, -0.14, 0.118],
  ]
  for (let n = 0; n < 142; n++)
    craters.push([next() * 2 - 1, next() * 2 - 1, 0.011 + 0.057 * next() ** 4])
  // Bin the craters so texture generation stays cheap on slower phones.
  const bins = Array.from({ length: 256 }, (_, i) =>
    craters.filter(
      ([x, y, r]) =>
        Math.abs(x - (((i % 16) + 0.5) / 8 - 1)) < r * 1.4 + 0.07 &&
        Math.abs(y - ((Math.floor(i / 16) + 0.5) / 8 - 1)) < r * 1.4 + 0.07,
    ),
  )
  const clamp = (t) => Math.max(0, Math.min(1, t))
  for (let row = 0; row < h; row++) {
    const v = 1 - (2 * (row + 0.5)) / h
    const y = flat ? v : Math.sin(v * Math.PI * 0.5)
    const cos = Math.sqrt(1 - y * y)
    for (let col = 0; col < w; col++) {
      const u = (2 * (col + 0.5)) / w - 1
      const x = flat ? u : -cos * Math.cos((1 + u) * Math.PI)
      if (flat && x * x + y * y > 1) continue
      const z = flat ? Math.sqrt(1 - x * x - y * y) : cos * Math.sin((1 + u) * Math.PI)
      const a = 11 + x + z * 0.22,
        b = 9 + y + z * 0.12
      const fine = noise(a * 51, b * 51) * 0.4 + noise(a * 115, b * 115) * 0.23
      const relief =
        noise(a * 3.35, b * 3.35) +
        noise(a * 8, b * 8) * 0.62 +
        noise(a * 20, b * 20) * 0.44 +
        fine * 0.48
      let albedo = clamp(0.86 + relief * 0.24 + fine * 0.49 - 0.29 * clamp(4 * relief - 0.32))
      for (const [cx, cy, r] of bins[
        (Math.floor((x + 1) * 8) & 15) + 16 * (Math.floor((y + 1) * 8) & 15)
      ]) {
        const dx = (x - cx) / r,
          dy = (y - cy) / r
        const d = Math.sqrt(dx * dx + dy * dy) + fine * 0.21
        if (d > 1.35) continue
        const slope = (dy - dx) * 0.69
        if (d < 0.93) albedo += -0.18 - 0.42 * slope * clamp(d * 2)
        else albedo += clamp((1.35 - d) * 3) * (0.06 + 0.37 * slope)
      }
      const light = clamp(0.38 - 0.57 * x + 0.52 * y + 0.3 * z)
      const rim = Math.pow(1 - Math.abs(z), 2)
      const p = 4 * (row * w + col)
      image.data[p] = 32 + albedo * (32 + 202 * light) + 65 * rim
      image.data[p + 1] = 31 + albedo * (38 + 207 * light) + 106 * rim
      image.data[p + 2] = 71 + albedo * (79 + 137 * light) + 133 * rim
      image.data[p + 3] = 255
    }
  }
  ctx.putImageData(image, 0, 0)
  return canvas
}

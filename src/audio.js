// Short procedural sound effects. Only starts in response to an interaction.
let ctx,
  master,
  enabled = true
export function enableAudio(on = true) {
  enabled = on
  try {
    if (!ctx && enabled) {
      ctx = new AudioContext()
      master = ctx.createGain()
      master.connect(ctx.destination)
    }
    if (ctx) {
      master.gain.value = enabled ? 0.34 : 0
      if (enabled && ctx.state === 'suspended') ctx.resume().catch(() => {})
    }
  } catch {
    enabled = false
  }
}
function ping(f, to, len, power, delay = 0, type = 'sine') {
  const t = ctx.currentTime + delay,
    osc = ctx.createOscillator(),
    gain = ctx.createGain()
  osc.type = type
  osc.frequency.setValueAtTime(f, t)
  osc.frequency.exponentialRampToValueAtTime(to, t + len)
  gain.gain.setValueAtTime(0.0001, t)
  gain.gain.exponentialRampToValueAtTime(power, t + 0.004)
  gain.gain.exponentialRampToValueAtTime(0.0001, t + len)
  osc.connect(gain).connect(master)
  osc.start(t)
  osc.stop(t + len + 0.002)
}
function click(a, p = 1) {
  const t = ctx.currentTime + a,
    b = ctx.createBuffer(1, Math.ceil(ctx.sampleRate * 0.064), ctx.sampleRate),
    s = b.getChannelData(0)
  for (let i = 0; i < s.length; i++) s[i] = (Math.random() * 2 - 1) * Math.exp((-i / b.length) * 9)
  const node = ctx.createBufferSource(),
    filter = ctx.createBiquadFilter(),
    gain = ctx.createGain()
  node.buffer = b
  filter.type = 'bandpass'
  filter.frequency.value = 3150 + Math.random() * 1700
  filter.Q.value = 1.7
  gain.gain.value = p
  node.connect(filter).connect(gain).connect(master)
  node.start(t)
  ping(620 + Math.random() * 170, 94, 0.058, p * 0.44, a, 'triangle')
}
export function sound(id, impacts, speed = 1) {
  if (!enabled || !ctx) return
  if (id === 'launch') {
    const t = ctx.currentTime
    const b = ctx.createBuffer(1, Math.floor(ctx.sampleRate * 1.35), ctx.sampleRate)
    const samples = b.getChannelData(0)
    for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1
    const source = ctx.createBufferSource(),
      filter = ctx.createBiquadFilter(),
      gain = ctx.createGain()
    source.buffer = b
    filter.type = 'lowpass'
    filter.frequency.setValueAtTime(140, t)
    filter.frequency.exponentialRampToValueAtTime(1850, t + 0.36)
    filter.frequency.exponentialRampToValueAtTime(280, t + 1.25)
    gain.gain.setValueAtTime(0, t)
    gain.gain.linearRampToValueAtTime(0.65, t + 0.24)
    gain.gain.exponentialRampToValueAtTime(0.0001, t + 1.32)
    source.connect(filter).connect(gain).connect(master)
    source.start(t)
    ping(74, 240, 1.25, 0.3, 0.04, 'triangle')
  } else if (id === 'dice') {
    if (!impacts) {
      ;[0.015, 0.08, 0.325, 0.36, 0.555, 0.6, 0.72, 0.77, 0.84, 0.885, 0.93].forEach((d,i) => click(d, 1.55 - i * 0.124))
    } else {
      click(0, .52)
      if (speed > .2) for (const hit of impacts) click(hit.time * speed, hit.power)
    }
  } else if (id === 'land') ping(220, 75, 0.19, 0.4)
  else if (id === 'jump') ping(450, 690, 0.09, 0.15)
  else if (id === 'buy') {
    ping(1290, 1330, 0.2, 0.4)
    ping(1950, 1970, 0.36, 0.26, 0.08)
    click(0.014, 0.45)
  } else if (id === 'exit') {
    ping(390, 950, 0.38, 0.3)
    ping(470, 1410, 0.48, 0.17, 0.05)
  } else if (id === 'turn') {
    ping(745, 812, 0.17, 0.25)
    ping(1150, 1050, 0.28, 0.12, 0.068)
  } else ping(810, 460, 0.058, 0.16)
}

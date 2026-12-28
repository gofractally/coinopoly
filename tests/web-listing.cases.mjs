// Browser port of listing.test.mjs. The compiler reads the project's actual
// text and binary assets from the project snapshot before building the tests.
import test from 'node:test'
import assert from 'node:assert/strict'
import project from '../app.toml?raw'
import lock from '../pside.lock?raw'
import profile from '../appstore/profile.json?raw'
import listing from '../appstore/listing.md?raw'
import terms from '../appstore/terms.md?raw'
import icon from '../appstore/icon.svg?raw'
import banner from '../appstore/banner.svg?raw'
import png from '../assets/oply.png?bytes'
import oply from '../services/oply.rs?raw'
import screen1 from '../appstore/screenshots/screenshot-1.webp?bytes'
import screen2 from '../appstore/screenshots/screenshot-2.webp?bytes'
import screen3 from '../appstore/screenshots/screenshot-3.webp?bytes'
import screen4 from '../appstore/screenshots/screenshot-4.webp?bytes'
import screen5 from '../appstore/screenshots/screenshot-5.webp?bytes'
import screen6 from '../appstore/screenshots/screenshot-6.webp?bytes'
import {mark} from '../src/mark.js'

const bytes = text => new TextEncoder().encode(text)
test("lock selects the SDK for this entry", () => {
  const sdk = JSON.parse(lock);
  assert.match(project, /^account = "oply"$/m);
  assert.match(project, /^\[service\]$/m);
  assert.match(project, /^\[pages\]\s+entry = "ui\/main.tsx"$/m);
  assert.equal(sdk.format, 2);
  assert.equal(sdk.profile, "pside-cargo");
  assert.match(sdk.handle, /^b[a-z2-7]{58}$/);
  assert.match(sdk.sdk, /^[a-f0-9]{64}$/);
})
test("store text stays within budget", () => {
  assert.ok(bytes(profile).length <= 16384)
  const data = JSON.parse(profile)
  for (const [value,limit] of [[data.name,40],[data.summary,100]]) {
    assert.ok(value.trim() && bytes(value).length <= limit)
    assert.doesNotMatch(value, /[\r\n]/)
  }
  assert.ok(["games", "productivity", "money", "social", "tools", "media", "developer", "network"].includes(data.category))
  if (data.links?.source !== undefined) {
    const url = new URL(data.links.source)
    assert.equal(url.protocol, "https:")
    assert.ok(url.hostname.includes(".") && data.links.source.length <= 200)
  }
  for (const text of [listing,terms]) assert.ok(bytes(text).length <= 32768 && text.trim())
})
test("icon and banner have the expected canvas and use drawing primitives only", () => {
  for (const [text,canvas,limit] of [[icon,"120 120",3072],[banner,"1200 500",6144]]) {
    assert.ok(bytes(text).length <= limit)
    assert.ok(text.includes('viewBox="0 0 ' + canvas + '"'))
    assert.doesNotMatch(text, /<(script|image|foreignObject|style|text|use|animate|iframe)\b|\s(on\w+|href|xlink:href)\s*=/i)
  }
})
test("all six numbered screenshots are WebP images within the size limit", () => {
  for (const screen of [screen1,screen2,screen3,screen4,screen5,screen6]) {
    assert.ok(screen.length > 12 && screen.length <= 262144)
    assert.equal(new TextDecoder().decode(screen.subarray(8,12)), "WEBP")
  }
})
test("the store, game and OPLY use the same reviewed rocket artwork", async () => {
  assert.equal(mark, "data:image/svg+xml;base64," + btoa(String.fromCharCode(...bytes(icon.trim()))))
  assert.ok(png.length > 0 && png.length <= 32768)
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256",png))
  const cid = Uint8Array.of(0x01,0x55,0x12,0x20,...digest)
  const handle = oply.match(/let handle:\s*PackageHandle\s*=\s*\[([\d,\s]+)\]/)
  assert.ok(handle)
  assert.deepEqual(Uint8Array.from(handle[1].match(/\d+/g).map(Number)),cid)
})

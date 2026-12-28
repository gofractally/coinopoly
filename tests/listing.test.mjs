import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";

const root = new URL("../", import.meta.url);
const bytes = path => readFileSync(new URL(path, root));
const data = path => JSON.parse(bytes(path).toString("utf8"));
const listing = "appstore/";
const screenshots = listing + "screenshots/";

test("lock selects the SDK for this entry", () => {
  const project = bytes("app.toml").toString("utf8");
  const sdk = data("pside.lock");
  assert.match(project, /^account = "oply"$/m);
  assert.match(project, /^\[service\]$/m);
  assert.match(project, /^\[pages\]\s+entry = "ui\/main.tsx"$/m);
  assert.equal(sdk.format, 2);
  assert.equal(sdk.profile, "pside-cargo");
  assert.match(sdk.handle, /^b[a-z2-7]{58}$/);
  assert.match(sdk.sdk, /^[a-f0-9]{64}$/);
});

test("store text stays within budget", () => {
  assert.ok(bytes("appstore/profile.json").length <= 16384);
  const profile = data("appstore/profile.json");
  for (const [value, limit] of [[profile.name, 40], [profile.summary, 100]]) {
    assert.ok(value.trim() && Buffer.byteLength(value) <= limit);
    assert.doesNotMatch(value, /[\r\n]/);
  }
  assert.ok(["games", "productivity", "money", "social", "tools", "media", "developer", "network"].includes(profile.category));
  if (profile.links?.source !== undefined) {
    const url = new URL(profile.links.source);
    assert.equal(url.protocol, "https:");
    assert.ok(url.hostname.includes(".") && profile.links.source.length <= 200);
  }
  for (const path of [listing + "listing.md", "appstore/terms.md"]) {
    const file = bytes(path);
    assert.ok(file.length <= 32768 && file.toString("utf8").trim(), path);
  }
});

test("icon and banner have the expected canvas and use drawing primitives", () => {
  for (const [name, canvas, limit] of [["icon", "120 120", 3072], ["banner", "1200 500", 6144]]) {
    const svg = bytes(listing + name + ".svg");
    assert.ok(svg.length <= limit, name);
    const text = svg.toString("utf8");
    assert.ok(text.includes('viewBox="0 0 ' + canvas + '"'));
    assert.doesNotMatch(text, /<(script|image|foreignObject|style|text|use|animate|iframe)\b|\s(on\w+|href|xlink:href)\s*=/i);
  }
});

test("screenshots use supported names, numbering and sizes", () => {
  const names = readdirSync(new URL(screenshots, root)).filter(n => n.startsWith("screenshot-")).sort();
  assert.ok(names.length >= 1 && names.length <= 6);
  for (const [index, name] of names.entries()) {
    assert.match(name, /^screenshot-[1-6]\.(jpg|png|webp)$/);
    assert.ok(name.startsWith("screenshot-" + (index + 1) + "."));
    const file = bytes(screenshots + name);
    assert.ok(file.length > 12 && file.length <= 262144);
    const ext = name.split(".").pop();
    if (ext === "jpg") assert.equal(file.readUInt16BE(0), 0xffd8);
    if (ext === "png") assert.equal(file.readUInt32BE(0), 0x89504e47);
    if (ext === "webp") assert.equal(file.toString("ascii", 8, 12), "WEBP");
  }
});

test("the store, game and OPLY use the same reviewed rocket artwork", async () => {
  const { mark } = await import("../src/mark.js");
  assert.equal(mark, "data:image/svg+xml;base64," +
    Buffer.from(bytes("appstore/icon.svg").toString().trim()).toString("base64"));
  const png = bytes("assets/oply.png");
  assert.ok(png.length > 0 && png.length <= 32768);
  const { createHash } = await import("node:crypto");
  const cid = Buffer.concat([Buffer.from("01551220", "hex"), createHash("sha256").update(png).digest()]);
  const handle = bytes("services/oply.rs").toString().match(/let handle:\s*PackageHandle\s*=\s*\[([\d,\s]+)\]/);
  assert.ok(handle);
  assert.deepEqual(Buffer.from(handle[1].match(/\d+/g).map(Number)), cid);
});

// Node suites install isolated fixtures for immutable Window properties.
// The browser compiler imports these names only into the affected modules.
// Keep the real frame, parent, IndexedDB and document outside those fixtures.
export const fixtures = new Proxy({}, {
  get(target,key) {
    if (key === "RTCPeerConnection" || key === "coinopolyChat") return globalThis[key];
    return target[key];
  },
  set(target,key,value) {
    if (key === "RTCPeerConnection" || key === "coinopolyChat") globalThis[key] = value;
    else target[key] = value;
    return true;
  },
  deleteProperty(target,key) {
    if (key === "RTCPeerConnection" || key === "coinopolyChat") return delete globalThis[key];
    return delete target[key];
  },
});
// The game reads the save slot lazily, after the test installs the fixtures.
const forward = name => new Proxy({}, {
  get(_,key,proxy) {
    if (name === "window" && key === "parent" && !fixtures.window) return proxy;
    if (name === "location" && key === "href" && !fixtures.location) return "https://example.invalid/game/";
    if (name === "indexedDB" && !fixtures.indexedDB) throw Error("Practice storage unavailable");
    const value = fixtures[name]?.[key];
    return value && value === fixtures[name] ? proxy : value;
  }
});
export const window = forward("window");
export const location = forward("location");
export const indexedDB = forward("indexedDB");
export const document = {documentElement:{style:{setProperty(){}}}};

// Only the byte operations the original signed-receipt and chat suites use.
export const Buffer = {
  byteLength(value) { return new TextEncoder().encode(value).length; },
  from(value,encoding) {
    if (encoding === "hex") return Uint8Array.from(value.match(/../g),s=>parseInt(s,16));
    return {
      toString(format) {
        if (format !== "hex") throw Error("Expected hex bytes");
        return Array.from(value, x=>x.toString(16).padStart(2,"0")).join("");
      }
    };
  },
};

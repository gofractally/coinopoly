# Named WebRTC invitations

Cryptopoly uses Home's authenticated `dock.peer` service, the same introduction mechanism used by Chat. Messages are scoped to Cryptopoly. No Chat thread, persistent Chat keys or public matchmaking service is involved. Home routes invitations and encrypted connection descriptions. The browsers exchange game actions, messages, work proofs and optional audio through WebRTC.

## Game lobby and short invitations

Choose **Lobby** in Home. Create a two-, three- or four-seat practice room. **Share invite** uses a normal Home HTTPS link. **Copy code** gives you just the host and a 12-digit hexadecimal room ID, for example `alice.0123456789ab`. On iPhone you can paste the code into **Lobby → Join by code** in the installed app. If you are already signed in on that network in Safari, request a seat there. The optional desktop handler uses `web+psibase://cryptopoly/invite/alice.0123456789ab` on supported installations.

Opening a link previews the host. Requesting a seat sends the host an authenticated message through Home. The host selects guests, then each player sees an ordinary invitation and can review the terms before connecting. Keep the host app open. A private room expires after five minutes. Listing it publicly starts a one-hour countdown. The listing ends early if the host closes the room or starts the game. A seat request expires after 90 seconds. Provider reachability and Home contact settings still apply.

Only **List publicly**, removing a listing and **Post** write to the public lobby. The host removes a public listing before inviting selected players. Earlier posts and listings stay in chain history even after the public query drops them. The feed shows the last 64 messages, with one post per account every three seconds and at most 240 UTF-8 bytes per post. Private table messages remain peer-to-peer.

Use **Manual connection options** for a direct exchange without a signed-in host. Manual and LAN codes use compressed CP2 and CPLAN2 when available. Older CP1 and CPLAN1 codes still work. Those codes carry connection details and should be shared privately.

## Joining a private table

1. The host addresses **one to three other accounts**. Each invitation expires after 90 seconds. It includes the public table terms, destination or group roster, invitation ID, expiry and an ephemeral public key. All invited group members can see who else is invited.
2. Each guest chooses **Join room** or declines. The first accepting instance of each account gets that seat. The host can cancel. For three or four seats the host distributes the accepted instance IDs and public keys, then every pair independently authenticates its link. The lower-numbered seat starts each pair's offer.
3. Each browser verifies every local WebRTC connection with its game signing key. All players review the same roster, piece assignments, terms and rounds before choosing **Ready up**. Joining and readiness authorize neither funds nor CPU work. Each player confirms their own table mode separately.

A two-seat table uses one connection, three seats use three and four seats use six. Every pair needs a working route. The host coordinates setup and does not forward other players' game traffic. One missing link prevents the group from starting. Changes to an account or instance during setup require fresh invitations.

## Trust and privacy

Home assigns each frame its app, signed-in account and device instance. Cryptopoly reads sender information from the dock envelope. It rejects unexpected accounts, changed devices after selection, expired invitations and repeated invitation IDs during setup. Wallet and reward tables resolve each account to its numeric ledger ID. Practice uses local seat numbers.

Each seat generates a temporary P-256 ECDH key pair for the invitation. Every pair derives separate confirmation and description keys with HKDF-SHA-256. The inputs bind the invitation, terms, addresses and public keys. A `dock.peer.call` challenge with a matching reply ID and role-specific HMAC proves key possession before WebRTC signaling. AES-GCM authenticates each description fragment with a fresh IV and context covering the direction and fragment numbering.

Home and its introducer see the public proposal and routing information. A connected peer can learn network details. First contact relies on the identity provider. An exported game proves what its seat keys signed, but cannot reproduce Home's original authentication. Local PsiDE previews and the launcher simulate delivery between disposable identities. Standalone CP1 codes work with two seats only and establish no Home identity.

Home must be able to route to each account. Provider boundaries, request limits, contact settings and closed apps can prevent delivery. A successful send does not guarantee a person received the invitation. WebRTC uses the dock's available STUN and unexpired TURN settings. With no suitable relay, some network combinations cannot connect.

## Integration

The PsiDE entry exposes the dock through `ui/invitations.ts`. The game uses two controllers with shared callbacks. See `startDock` in `src/main.js` for the complete UI wiring.

| Seats | Send | Decide and connect |
| --- | --- | --- |
| 2 | Create a `peer()` for the host and call `inbox.send(name, host)` on the controller from `invitations()` | Create the guest peer and call `inbox.accept(offer, guest)`. Use `inbox.decline(offer)` to decline. |
| 3–4 | Use `groupInvites()` from `src/mesh.js` and call `groups.send(names, tableOptions(options))` with the guest names | Call `groups.accept(offer)` or `groups.decline(offer)`. In `onMesh`, pass the verified mesh to `table(mesh, options)` from `src/table.js`. |

Keep the original offer object until the person decides. Route group offers by `offer.group`. If the dock is unavailable the controllers return `null`. Set the same mode on all seats. Funded tables require the selected token ID and ante in indivisible units. The optional `earn` mode requires a separate reward bridge and account enrollment. It is available in the disposable fixture or in a specially configured build with the pinned native provider. See [PROTOCOL.md](PROTOCOL.md) for the network checks and reward limits.

Serve the exact binary `ui/message-schema` at `/message-schema`. Home validates the PSSZ envelopes. The browser checks the app, method, version, offsets and sealing flags. Group setup reuses the same envelope types with a group marker and staged accept messages.

| Type | Contents |
| --- | --- |
| `invite`, `accept` | Canonical JSON for the proposal, key exchange or group setup step |
| `decline`, `cancel` | The invitation ID and group marker when applicable |
| `verify`, `verified` | One correlated 64-bit call ID, challenge and confirmation |
| `signal` | A 32-byte invitation ID, fragment index and count, 12-byte IV, encrypted description and 16-byte tag |

Each envelope fits 4,096 bytes. Each description fragment carries at most 3,500 plaintext bytes. For local integration checks use Chrome and Playwright Core. The schema check also needs esbuild and the matching Psibase checkout.

```sh
node tests/invitation-browser.mjs "$PSIDE_SDK"
node tests/protocol-mesh.mjs "$PSIDE_SDK"
node tests/invitation-schema.mjs "$PSIBASE_CHECKOUT"
```

# Testing settlement in PsiDE

**This build uses disposable test tokens.** No live service has been installed. The local test chain creates Alice, Bob, Carol, Door and Other with 100.0000 test PSI each. Closing the local server discards the ledger. The wallet in a normal practice game is a score display.

## Run the two-player sandbox

Follow the build, verification and sandbox commands below. Open the Alice and Bob addresses printed by the sandbox in separate browser tabs. Both users share one disposable ledger.

1. Arrange the two tabs side by side. Pick a WebRTC match with the PsiDE test wallet in both. Choose a stake such as 1 PSI, create the invite in Alice's tab and paste it in Bob's. Paste Bob's answer back in Alice's tab.
2. Wait for the data channel and the peer check. Approve each ante separately. The confirmation shows the account, test amount, recipient and session. Declining leaves funds in the original wallet.
3. Take turns, then request exit from both seats. Each player can claim their allocation from the settled room. To test a dispute, start a second game and submit a signed checkpoint from one seat. The other must respond or present newer evidence before the five-minute deadline.
4. Keep the server running until both withdrawals complete. Use Ctrl+C when done. An ordinary PsiDE preview gives each browser its own private ledger. The launcher lets two tabs share a ledger on the same computer.

The test harness binds only to 127.0.0.1. Anyone on this computer able to use either URL can select that disposable identity. The two URLs provide no authentication. A one-time browser confirmation forwards the actual approval request from the local Tokens plugin. The launcher uses no external node, local wallet profile or live signer.

## Build and reproduce

Use the PsiDE kit with the `service-v1` Cargo profile and a recent Node.js (22.13+). From the source folder, set `CLPSI_PSIDE_SDK` to the absolute path of the matching prepared kit. Choose a new build directory outside the source tree.

```sh
sdk="$CLPSI_PSIDE_SDK"
node "$sdk/pside.mjs" deps check .
node "$sdk/pside.mjs" build . --out ../Cryptopoly-build
node "$sdk/pside.mjs" verify ../Cryptopoly-build --report json
node tests/escrow.mjs "$sdk" ../Cryptopoly-build
node tests/token.mjs "$sdk" ../Cryptopoly-build
node tools/sandbox.mjs "$sdk" ../Cryptopoly-build
```

Visit `http://127.0.0.1:4873/alice` and `http://127.0.0.1:4873/bob`. Pass another port as the last argument if needed. The sandbox loads services and schemas from the build directory, then uses PsiDE's preview compiler for the current UI. Restart it to see page changes. Rebuild the release after changing a Rust component. The browser IDE can open this same folder or the extracted `source/` tree from the release. Check the compiled actions in Application → Services → @cryptopoly → API docs.

The integration test executes the compiled action and query services and the Home client with the pinned local Tokens, Transact and verify-r1 services. It advances the test chain's block clock to check both boundaries of the 300-second window. It checks declined payments, duplicate-deposit rollback, forged or stale checkpoint rejection, later evidence, exit consent, non-response, failed lobbies, withdrawals, rounding and conservation. To include two real WebRTC browsers, run `node tests/protocol-browser.mjs "$sdk" ../Cryptopoly-build` with Chrome and `playwright-core` available.

## What the service checks

- Each wallet authorizes an ordered roster of two to four seats. Each seat includes its account number, ephemeral signing key and salted hash-chain commitment. The WebRTC client currently connects two people. The service derives the table ID from the entire ordered set of terms and a fresh nonce. It uses the chain ID from the native block context.
- Before opening a wallet request the game requires WebRTC readiness. The chain checks deposits and signed evidence. It cannot observe a peer connection or prove that a player stayed online.
- The Home plugin composes one transaction containing `cryptopoly.prepare`, the wallet-approved `tokens.transfer` and `cryptopoly.join`. The service checks sender, token, amount, both addresses, transfer flags, terms, empty data, memo and action adjacency. Each seat can pay once. A failure rolls back the transaction. A direct transfer outside this workflow creates no game credit.
- Token 1 must be native PSI from the PSI issuer with precision four. The shared browser sandbox starts with PSI balances. The service also accepts a different numeric token ID in its smallest units when issuer recall, freeze, cancellation and proxy controls are irrevocably disabled. On a separate disposable chain, `tests/token.mjs` mints a token with two decimal places and exercises the compiled service directly. It tests unsupported assets, missing and mismatched payments, rollback, escrow, signed settlement and withdrawals. The browser Wallet workflow was tested with PSI.
- The table begins on the last deposit. If a lobby stays incomplete for 300 seconds after its first payment, anyone may cancel it and each funded seat may claim its own ante.
- Every move yields a checkpoint signed by every participant. The client verifies game transitions, successive seed reveals, resulting dice and signatures when replaying the exported transcript. The service verifies the compact certificate, the bound roster, credit limits and strictly increasing sequence. It trusts the unanimous signers for the underlying board transition. The project uses `verify-r1.verifySys` directly from the action service.
- A unanimously signed exit settles immediately. Otherwise a participant calls `submit` with the latest certificate or `respond` to open against equal initial credits when there is no certificate. Each participant must appear by submitting valid newer evidence or responding before the deadline. A response preserves eligibility across subsequent evidence upgrades. A repeated or older certificate is rejected. A valid newer checkpoint starts a fresh 300 seconds. An ordinary response leaves the deadline unchanged.
- The block timestamp is authoritative. At or after the deadline no evidence or response is accepted. Anyone can then call `finalize` to record the frozen result. A transaction is required because the chain has no background job for this game.
- The entire pot, including the bank's share and forfeited amounts, is split by the eligible seats' signed cash balances. If every eligible balance is zero they share equally. Integer division uses largest remainders, with lower seat index first on ties. Each eligible seat calls `claim` once to receive its allocation. Deposits to that wallet must be set to automatic acceptance. A failed withdrawal leaves its allocation claimable.

## Wire format

All hashes and keys below are lowercase hexadecimal. Account IDs and token quantities use unsigned decimal strings. Both hashes use SHA-256 of the UTF-8 text shown below, without a newline. Lists use commas in seat order.

```text
cryptopoly/session/v1|network|accounts|token|ante|keys|commitments|nonce
cryptopoly/v1|session|sequence|hash|balances|closing
```

Each seat signs the second message with ECDSA P-256 and SHA-256. The canonical signature contains 64 bytes of raw r and low s. Keys are compressed 33-byte points. The final flag is 1 for exit and 0 otherwise. The browser adapter maps the proof's `final` field to `closing`. Sequence zero is reserved for the equal starting balances.

## Before use outside the sandbox

`shared/cryptopoly_types.rs` pins `ALLOWED_NETWORK` to `PSIDE_FIXTURE`. Both the Rust service and the plugin enforce the pin. The browser checks `info().sandbox` separately. Never point the test harness at real users. A live deployment needs reviewed account authorities for the escrow, a verified chain and asset policy, deployed action and query services, fresh wallet integration and independent review of the signing and settlement rules. The network pin alone is insufficient.

Plan for durable evidence storage and deadline monitoring before relying on a five-minute window. The test environment assumes reachable peers and a user who can respond during a dispute. A participant may disconnect or withhold a reveal before a new checkpoint is signed. In that case only previously signed progress can be enforced. Losing contact or missing the deadline can forfeit an otherwise valid position. The design has no automatic adjudication of who caused a disconnect.

## Generate a chain-specific project for review

Keep the original folder intact. Set `CHAIN_ID` to the destination network's independently confirmed 64-digit hexadecimal ID. Choose a new sibling folder with an existing parent. The generator rejects an existing destination, the fixture ID, the practice ID, symbolic links and a destination inside the source tree.

```sh
node tools/target-network.mjs --chain-id "$CHAIN_ID" --out ../Cryptopoly-network
node "$CLPSI_PSIDE_SDK/pside.mjs" build ../Cryptopoly-network --out ../Cryptopoly-network-build
node "$CLPSI_PSIDE_SDK/pside.mjs" verify ../Cryptopoly-network-build
node tests/network-target.mjs "$CLPSI_PSIDE_SDK" ../Cryptopoly-network-build
```

The first command writes an independent source tree with updated Rust and browser network constants, wallet disclosure labels and review metadata. The final check runs the generated build in the mismatched local test environment and verifies that no Wallet request or asset movement occurs. The build includes `@cryptopoly`, its `@cryptopoly+1` query service and the Home client plugin. The game, Home plugin and escrow service all enforce their own network checks. The Home plugin checks its host's chain before opening Wallet. Installing only the page would leave the ledger unavailable. Verify that all service authorities, dependency schemas, token policies and network-specific approval screens have been reviewed before considering a service installation.

A successful rebuild verifies the files. It cannot confirm that the selected chain exists, its contracts are compatible, its token has transferable value or the application is ready for real-money play. The source release includes no chain credentials, deployment step or automatic instruction to publish. Run fixture tests against the original project. A generated build correctly refuses the fixture's payment requests.

For the editor's interactive check, choose **Test UI** or run `node tests/pside-home.mjs "$CLPSI_PSIDE_SDK" ../Cryptopoly-build` with Chrome and Playwright Core. It reads the compiled client plugin as Alice and Bob, imports the source, runs the editor build and exercises the same 16 Home steps. The browser check confirms the initial test balance and account switch through the editor controls. Some Playwright versions inject a service-worker registration override into sandboxed frames when launched with worker blocking. That override can raise an unrelated browser error in the stock command wrapper. The supplied browser check restricts HTTP traffic to the local editor and uses Chromium's default worker policy.

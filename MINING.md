# Coinopoly mining and PSI

**Every player mines each signed roll in Ranked OPLY.** Choose **Invite → Ranked OPLY · PoWeR Play**. After the WebRTC connection check, each participant must choose **Enable PoWeR Play**. This free mode has no ante. Practice, solo, offline play, wallet-funded tables and OPLY withdrawals require no mining. A network without compatible PoWeR Play can still host unranked games.

Open **PoWeR Play** at the table to see the proof counts for everyone, your worker settings and your last result. Use **Pause** and **Resume** by the chat, or stop via **Exit**. More CPU use can raise temperature and drain the battery. Pending work never blocks dice or moves. A pause can delay the final ranking and an incomplete proof schedule earns no game allocation or score for anyone.

Your account keeps any native work already credited, even if someone else wins or the table disconnects. The disposable Home preview checks real WebAssembly work against simulated rounds and pays no real PSI.

## What one proof establishes

1. **The game fixes the roll first.** The players contribute committed randomness, check the move and sign the resulting state. Each browser independently starts work on the same signed roll with its own account. Nobody waits for the roller’s proof. Trying another nonce cannot change the dice. A miner receives no extra vote.
2. **The network supplies a challenge.** When a native round opens, the service combines the PSI chain ID, its 420-second window number, the head block ID at opening and the previous round’s best digest as then known. That seed determines a WebAssembly program. The head is a specific block reference. The miner does not check that the referenced block has already reached BFT finality.
3. **One search binds the two.** The native ticket uses the round seed, application account, a scope unique to this game, turn and miner, and a challenge containing the signed roll state hash. The worker tests candidate nonces in short bursts. A peer can check the reported candidate by running the program once. A changed block or game state changes the challenge, so the original result cannot simply be carried across. The [wire format](ESCROW.md#optional-native-power-play-integration) specifies the byte encoding.
4. **Two thresholds serve different purposes.** Coinopoly requires 13 leading zero bits, about 8,192 tries per player per roll on average under uniform outputs. The native service uses the round’s own target. A result can qualify for play and earn zero native weight. Increasing the game score never improves the digest. The client sends one qualifying result per scheduled roll. It does not continuously mine in the background.
5. **Credit is personal.** The game service checks the authenticated submitter against the roster and turn. The pinned PoWeR Play service executes the round program and calculates weight. The proof and assignment to the submitting account commit together. An exact retry adds nothing. A second, different proof from that miner for that roll is refused. Stopping before submission can lose a candidate. Work already credited remains yours.
6. **Settlement is separate.** A complete, jointly signed schedule is required for ranked OPLY results. Each participant can withdraw their proportional OPLY share separately. Each player retains personal PSI work credit regardless of who wins. The native round accepts submissions through its following window. When both windows close, collect in PoWeR Play. The account receives its share of the pot based on its combined credited weight divided by all native weight for that window, rounded down to the token’s smallest unit. An underfunded pot can delay collection. A new game score cannot redirect it.

## How much does an extra seat cost?

For a fixed number of rolls, each additional player adds one independent search per roll. At four seats, a single round contains four rolls. It requires 16 proofs and a signature from each player over the same completed schedule. The signed target is fixed for everyone. A client cannot report a lower speed to reduce its target.

| Example | Signed rolls | Proofs per player | Proofs at the table | Expected attempts at the table |
| --- | ---: | ---: | ---: | ---: |
| Two players, one round | 2 | 2 | 4 | 32,768 |
| Four players, one round | 4 | 4 | 16 | 131,072 |
| Four players, 12 rounds | 48 | 48 | 192 | 1,572,864 |

Each player in the 12-round game averages 393,216 attempts. The work raises the cost of running extra accounts. Someone can still use faster hardware, split work across machines or run several seats on one computer. The browsers start concurrently, but the final proof cannot establish when each player started, a specific amount of CPU time or one device per person. There is no short simultaneous deadline that could stall a turn.

## Calibration and responsiveness

The reference load is one short burst on a typical desktop per seat per roll. The browser measures WebAssembly search speed and aims to cover 8,192 attempts in about 1.65 seconds. It selects one to six search workers, reserving two logical CPUs where possible. It aims for 10 ms of work per slice with a 72% duty cycle. Under load it reduces the worker count and lowers the duty cycle to 50%. Separate verification can run while mining is paused. Once the local proof is found the search ends. A fast sequence of rolls shares this same worker limit.

Each search stops at 131,072 attempts, 90 seconds of active elapsed time or a measured worker-time budget of about twelve expected searches bounded between 20 and 120 seconds. Time sitting in the queue or paused does not consume the search budget. Browser suspension, slow hardware, a missed network window or an unusually long search can still prevent a score. Keep the participating tabs open until completion.

**Local measurement.** On this Mac, Chrome reported 18 logical CPUs. Three runs of the same synthetic challenge took 1.57–1.76 seconds each with four workers. The runs used about 8,760 attempts and 4.26–4.70 seconds of summed worker search time each. The 95th percentile animation frame interval was 16.7 ms at idle and 16.7–16.8 ms during search. This isolated browser timing test excludes board rendering and network traffic. Real searches vary widely in length. A separate four-player Chrome game on the same Mac verified three other players’ proofs while the roller paused. All 16 verified after the roller resumed.

## What secures what

| Question | Evidence and limits |
| --- | --- |
| Did the players agree? | The game transcript binds public keys, rolls, changes and balances. Peers replay the rules. The reward contract checks signatures and work without independently replaying every board move. |
| Can someone farm rankings? | More qualifying seats require more valid computations. Proofs cost an expected amount of work and are cheap to check. They cannot prove that accounts represent different humans, or prevent coordinated players from signing invented states. |
| What does PSI gain? | Verifiers can check that work is tied to a particular chain reference. Qualifying work contributes to native round totals, best digest and difficulty accounting. Competition can reward faster WebAssembly execution. Reproducing comparable evidence on a different history generally requires fresh work. |
| What establishes finality? | The chain’s producer consensus enforces it. In [Psibase BFT](https://docs.psibase.io/specifications/blockchain/peer-consensus/bft.html), producers prepare and commit blocks. Current nodes do not require a minimum PoWeR Play total or select the fork with the most PoWeR Play work. [Bitcoin mining](https://developer.bitcoin.org/devguide/mining.html) and the separate Bitcoin auxiliary mining service are distinct from this WebAssembly round. |
| What can an outside observer infer about value? | A qualifying digest provides statistical evidence of computational work. Voluntary miners may value the expected PSI payment. The same work also serves the game, so attributing all computing costs to demand for PSI would overstate that signal. A proof alone records neither exact expenditures, independent identities, fair market value nor a price floor. |

## Checking history independently

For an audit, preserve the chain ID, referenced block and its finality evidence, window, predecessor digest at opening, published seed, program hash, targets, signed game transcript, authenticated submissions and credit records. Recompute the round seed and program, reproduce each ticket, check the nonce, then reconcile each unique credit with the round totals. The public game export alone is insufficient to verify the chain reference or payment. Round state may be pruned. Retain receipts and opening data externally if historical comparisons matter.

An evidence report should distinguish game-only work from native hits. Report difficulty-adjusted expected trials and the amount actually collected separately. The payout formula weights particularly good results, so credited weight is unsuitable as an exact CPU or energy meter. A required minimum of work over finalized checkpoints would be a separate protocol decision with its own liveness consequences.

## Implementation and checks

The browser work path is in [power.js](src/power.js) and [protocol.js](src/protocol.js). The service checks ownership and assigns weight in [oply.rs](services/oply.rs). Tests cover proof replay, losing seats, late confirmations, isolated test networks and per-window reporting in [parallel-power.test.mjs](tests/parallel-power.test.mjs), [power.test.mjs](tests/power.test.mjs) and [mining.test.mjs](tests/mining.test.mjs). The separate native integration test uses a transient chain and disposable balances. No live chain was updated.

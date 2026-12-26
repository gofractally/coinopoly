# Local opponents and an optional shared AI service

Cryptopoly plays offline by default. In **New game → Solo**, choose one of the available strategies.

- **Built-in · offline** values holdings and legal trades using public positions, expected rent, redemption and sale values, share ownership, and cash reserves.
- **Tournament · offline** runs the bundled learned policy trained on public practice decisions. Both offline strategies run in the browser and work without model credentials.
- **AI via Home** is available when Home exposes its model bridge. Choose **Share models** to approve access, then select the model for each computer seat. A seat can use the offline strategy while another uses a shared model. **Watch AI vs AI** lets you assign computer seats, step through decisions, or run part of a round.

Solo live bidders use the local `botAuctionBid(state, seat)` policy even when the seat uses a Home model for other decisions. A seven-second auction does not wait on a provider query. The player or protocol still initiates and signs every actual move. See [RULES.md](RULES.md) for the strategy hook.

## Fictional table banter

Computer opponents can reply to your table chat about the board, bids, trades, rent and recent play. The characters are fictional personas. Replies are local by default. When setting up **AI via Home**, the separate **Let selected models reply to table chat** option allows an approved model to receive the current message, the bot’s nickname and its board position. It does not receive the conversation history, player names, wallet data, or signed evidence through this feature.

You can turn off live replies during play. With no permission, no model, an interrupted request or an invalid answer, the game can reply offline. The model’s reply is plain short text, with no game action or tool access. Peer table chat is exchanged on the table’s WebRTC channels. It does not use the solo bot reply feature or appear in exported proofs.

## Optional shared host service

A separate host process can choose the inference provider and hand each permitted app a **MessagePort**. The reusable service in `tools/ai-service.mjs` binds an app identifier, task, request budget and deadline to each port. Only the trusted host creates grants. The browser client in `src/ai-client.js` accepts a port. It has no model credentials or endpoint selection. The supplied local adapter calls the existing PsiDE SDK's `askStudio` driver. It needs a running, user-selected local model. The shipped game never connects on its own.

## In a trusted Node.js host

```js
import { studioService } from './tools/ai-service.mjs'

const host = await studioService(process.env.CLPSI_PSIDE_SDK, {
  origin: 'http://127.0.0.1:1234',
  model: process.env.PSIDE_MODEL,
  format: 'openai'
})

const grant = host.grant({
  app: 'cryptopoly',
  purpose: 'Play to win under the stated match rules for the acting player. Each moves row starts with its moveTypes index, followed by values in that schema. Return JSON {"index":0} with a zero-based index into moves.',
  limit: 60,
  timeoutMs: 1700
})
```

Transfer `grant.client` through the host's trusted worker or desktop bridge to the approved app. For a Node worker, use `worker.postMessage({port:grant.client}, [grant.client])`. A host can issue another app an independent grant with a different purpose and quota. Call `grant.revoke()` on navigation, logout, shutdown or withdrawal of consent. A transfer grants authority to whoever holds the port. The host must authenticate and authorize the recipient.

## In the application

```js
import { queryClient, strategyFromClient } from './src/ai-client.js'

export function attachBot(port) {
  const client = queryClient(port)
  globalThis.cryptopolyStrategy = strategyFromClient(client)
  return () => {
    delete globalThis.cryptopolyStrategy
    client.close()
  }
}
```

The adapter sends public economic data and legal actions. It omits seat names, free-form activity logs, seeds, account IDs, signatures, wallet information and chat. The strategy hook can receive a compact public move transcript. The Home adapter includes that transcript with the rules and current public board. A decision is a single integer selecting one of the current legal moves. The local strategy takes over if the host times out, returns an invalid answer or declines a query. The game uses the opponent adapter only in solo simulations. It cannot provide dice, sign moves or call the wallet.

The embeddable MessagePort request describes its own compact arrays. Its four `tileFields` are operator seat, stake level, share register and purchase basis. A private network has `null` for shares. A listed network has one count per seat. Modern games can provide mortgaged space IDs in a separate list. Home uses a mortgage flag in each tile row and a separate share register keyed by space ID. Both can include opening order and doubles state, plus the public terms of the pending auction or offer. Every row of `moves` references a schema in `moveTypes`. For example, if schema 1 is `["ipo","id","shares","price"]`, the row `[1,3,25,30]` offers 25 shares of space 3 for a minimum total of 30 credits. If that row is the sixth move, reply with `{"index":5}`. Tests decode and compare every move on a historical four-player board with all 27 networks listed. New tables use 22 networks in two pairs and six trios. Actions reference persistent asset IDs. Use the supplied route for movement and board positions.

For other applications, use `await client.query(text, signal)`. A grant allows one pending request, at most 8,192 input characters and 8,192 output characters per request. The provider should honor cancellation. The optional PsiDE model driver expects JSON output. A host with a different provider can supply `createQueryService(async ({app,purpose,text,signal}) => responseText)` instead, keeping credentials in its own process.

## Scope and tests

This is an embeddable host/client library. The optional MessagePort wiring is an embeddable library. The in-game Home integration uses the models the current account has approved. Local tests cover independent grants, invalid requests, cancellation, quotas, redaction, and the separate consent gate for live banter. The SDK adapter was also exercised with a loopback stub serving a model response. Model quality and latency depend on the selected local model.

```sh
node --test tests/ai.test.mjs tests/home-ai.test.mjs tests/banter.test.mjs tests/live-banter.test.mjs
node tests/ai-studio.mjs "$CLPSI_PSIDE_SDK"
```


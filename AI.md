# Local opponents and an optional shared AI service

Cryptopoly plays offline by default. The computer players evaluate legal trades, auction bids, reserves, exposure to other players and expected rents. See [RULES.md](RULES.md) for the move selection hook.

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
  purpose: 'Maximize closing cash for the acting player. Each moves row starts with its moveTypes index, followed by values in that schema. Return JSON {"index":0} with a zero-based index into moves.',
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

The adapter sends public economic data and legal actions. It omits seat names, activity logs, seeds, account IDs, signatures and wallet information. A decision is a single integer selecting one of the current legal moves. The local strategy takes over if the host times out, returns an invalid answer or declines a query. The adapter only runs for solo bots. It cannot provide dice, sign moves or call the wallet.

The request describes its own compact arrays. The four `tileFields` are the operator seat, stake level, share register and purchase basis. A private network has `null` for shares. A listed network has one share count per seat. The request also includes the public terms of any pending auction or offer. Every row of `moves` references a schema in `moveTypes`. For example, if schema 1 is `["ipo","id","shares","price"]`, the row `[1,3,25,30]` offers 25 shares of space 3 for a minimum total of 30 credits. If that row is the sixth move, reply with `{"index":5}`. Tests decode and compare every move on a four-player board with all 27 networks listed.

For other applications, use `await client.query(text, signal)`. A grant allows one pending request, at most 8,192 input characters and 8,192 output characters per request. The provider should honor cancellation. The optional PsiDE model driver expects JSON output. A host with a different provider can supply `createQueryService(async ({app,purpose,text,signal}) => responseText)` instead, keeping credentials in its own process.

## Scope and tests

This is an embeddable host/client library. Installing a persistent shared service or modifying the PsiDE editor's own model routing remains a separate integration. No keys were read and no cloud model was contacted. The checks cover two independent grants, invalid requests, cancellation, request quotas and redaction. The SDK adapter was also exercised with a loopback stub serving a model response. Model quality and latency depend on the selected local model.

```sh
node --test tests/ai.test.mjs
node tests/ai-studio.mjs "$CLPSI_PSIDE_SDK"
```


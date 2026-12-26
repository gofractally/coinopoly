# Local opponents and an optional shared AI service

Coinopoly plays offline by default. In **New game → Solo**, choose one of the available strategies.

- **Built-in · offline** values holdings and legal trades using public positions, expected rent, redemption and sale values, share ownership, and cash reserves.
- **Tournament · offline** runs the bundled learned policy trained on public practice decisions. Both offline strategies run in the browser and work without model credentials.
- **AI via Home** is available when Home exposes its model bridge. Choose **Share models** to approve access, then select the model for each computer seat. A seat can use the offline strategy while another uses a shared model. **Watch AI vs AI** lets you assign computer seats, step through decisions, or run part of a round.

**Share trading runs independently of turns.** Every computer seat checks public holdings and prices while others play, including during dice animations and auctions. A local strategy compares the total cost of each lot with its expected rent and closing value. It can hold, buy up to five shares or sell up to six, while protecting building rights and reserving cash. A successful fill starts that seat’s five-second cooldown for all networks and both directions. There is no per-round limit and no obligation to trade. The local strategy runs for all seats, including Home-advised seats, without additional model calls. You can see who traded in Activity.

Solo live bidders use the local `botAuctionBid(state, seat)` policy even when the seat uses a Home model for other decisions. A seven-second auction does not wait on a provider query. The player or protocol still initiates and signs every actual move. See [RULES.md](RULES.md) for the strategy hook.

## Fictional table banter

In the local Home preview, choose **Local AI replies** to use LM Studio with the built-in or tournament strategy. The preview sends recent chat and public table context to the local model only after you opt in. Your strategy still chooses moves. Chat replies wait at least two seconds, with up to another second of variation. Each player can post once every three seconds.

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

The MessagePort request names its four `tileFields` as operator seat, stake level, share register and purchase basis. Home uses a mortgage flag and a separate share register by asset ID. The register counts shares held by each seat. On the 22-network circuit, `pools[id]` supplies the remaining shares and reserve in credits. Each `quotes` entry gives the move index and the whole-lot credit amount for a pool buy or sale. The spot price alone misses price impact. Use the supplied route to map positions to persistent asset IDs.

The model chooses among legal moves. Before moving, only a roll is available. The network IPO gives its buyer 80 shares. Building requires at least 80 in every active member of the set. The operator can sell into the pool or auction an existing lot in one ICO per turn. The wire name is still `ipo`. For example, when schema 1 is `["ipo","id","shares","price"]`, the compact row `[1,3,25,30]` offers 25 shares of space 3 at a minimum total of 30 credits. If it is the sixth legal move, reply with `{"index":5}`.

For other applications, use `await client.query(text, signal)`. A grant allows one pending request, at most 8,192 input characters and 8,192 output characters per request. The provider should honor cancellation. The optional PsiDE model driver expects JSON output. A host with a different provider can supply `createQueryService(async ({app,purpose,text,signal}) => responseText)` instead, keeping credentials in its own process.

## Text review and privacy

Home can offer separate consent for text review, even when no model chooses moves. A review sends the current message and your rules to the provider. This can include personal information typed in chat and can incur provider charges. Built-in local filters run first. If review fails, unchecked lines stay hidden. Voice remains unfiltered. See [chat safety and optional encrypted settings sync](appstore/terms.md#chat-safety). The disposable preview does not guarantee availability of a model, Files or a particular provider.

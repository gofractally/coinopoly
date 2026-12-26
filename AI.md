# Local opponents and an optional shared AI service

Coinopoly plays offline by default. The computer players evaluate legal trades, auction bids, reserves, exposure to other players and expected rents. See [RULES.md](RULES.md) for the move selection hook.

## Solo chat in Home

In **Chat**, mention a seated opponent by name. Follow-ups stay with that opponent until you address someone else. You can have a separate trade discussion with each opponent. Each player can post once every three seconds. The model sees up to eight recent messages, the current public board, and the rules for this table. It starts work during the two-to-three-second reading pause. A slower model can take longer. Leaving the game cancels the request. Errors appear as status messages. Peer chat never calls the model.

The installed game asks Home’s **AI** service for the first available shared local chat model when you send a message or enable model-driven turns. Share one with **@cryptopoly** in Home AI. The Mac preview uses the loopback LM Studio service through its local host. There are no model credentials in the app and no cloud fallback. The wallet-free standalone and offline editions keep the local game strategy and do not start a model.

## Negotiate in chat

Start a solo game with **IPO practice** and **Market Mode**. Open **Chat** and send “@Nova, will you buy 5 of my Hive shares for 8 credits total?” Nova can accept your price, counter or decline. A card spells out who gets the asset, the price for the lot, the fee and any loss of construction rights. For 8 credits, a 3% fee on each side leaves you 7.76 and costs Nova 8.24.

- **Ask first.** A question or a suggested price in plain chat cannot commit you. **Counter** selects the price in the composer for editing. A new negotiation with the same opponent replaces their prior card. Other opponents’ offers stay open.
- **Accept a proposal.** Select **Accept deal** or type “@Nova accept”. When there is only one open offer, “accept” or “deal” also works. Choose **Decline** to pass. If there are several cards, use the button at the top of Chat to visit earlier offers.
- **Send a binding offer.** Open an asset, select a player and enter the terms. **Send binding offer** gives that player permission to close at those exact terms. Choose **Retract** on the pending card or type “@Nova retract” before acceptance, even during the chat countdown. A different price requires fresh approval. Once acceptance starts signing, a retraction cannot undo it.
- **Timing.** New solo games in Home allow agreements during any player’s turn. A change in holdings, development or available cash may invalidate the offer. Both sides must be eligible under the five-second share trading rule. Leaving drops any unsigned proposals. To try these rules from an older save, start a new match.

You can buy or sell one whole title at a time, including exchanges and mining pools. A private network in standard play must trade in full until listed. Market Mode uses share lots of 1 to 99 and shows the 3% fee on each side. The total supply remains 100. Package deals, loans and unenforceable future promises are outside the signed rules. No player accepts a deal by making a general comment in chat. A bot’s conversational judgment can be wrong. Check the terms on the card.

## Who chooses a move

Enable **Let local AI choose moves** in **New game → Solo** or **Game settings**. It starts off. You can still start a conversation or negotiate with a local model while this switch is off. For a quick demonstration, start **IPO practice** with four players and **Market Mode**, open **Chat** and watch the opponents before you roll.

Each seat uses the same local model with its own role, holdings and budget. The game offers a menu of legal actions based on public board information. The model picks an index. The game controls dice, bail, ownership checks, timing, fees and signatures.

- **Negotiations.** While the game is active in the foreground, opponents take turns consulting the model independently of whose dice are rolling. They can approach you and each other multiple times in a round. Each can keep a separate offer open with you and reconsider it when the board changes. The game avoids asking again about an unchanged position with the same options.
- **Between opponents.** The recipient can accept, decline or counter. Either side may withdraw its own outstanding offer before acceptance. The game rechecks the agreed terms and signs a single trade without moving the turn. Chat identifies the signed move number.
- **Auctions.** Each eligible opponent independently chooses a final bid or a pass for a title or IPO. All see the same opening, with no access to each other’s choices. Local requests share a five-second deadline and use the remaining auction time for normal play.
- **Market Mode.** Each eligible opponent can buy, sell or hold during anyone’s turn. Options show whole-share lots with fees, resulting ownership, projected closing value changes and estimated near-term traffic. The game checks the quote again before signing. It skips networks in that player’s open negotiations and enforces the same five-second trading clock for all seats.

**Game settings** counts local move decisions and fallbacks. The breakdown includes bids, market choices and negotiations, including passes and holds. Other decisions include purchases and building. These counters are local to the current session. Check **Activity** and the signed game for completed actions.

An invalid answer, missing model or timeout returns control to the built-in strategy. A failed conversation never authorizes a transfer. Each local decision has an eight-second limit, with the shorter shared deadline for live auctions. Slow models can add time to computer turns. Offline and multiplayer sessions leave model-driven turns off.

## How the built-in strategy trades

With model decisions disabled, each bot considers one relay trade near the end of its own turn, subject to its five-second cooldown. It checks purchases of 1, 3 or 7 shares and sales of 1, 4, 10 or 20. Before the title sells, it considers a single share. The score weighs the change in closing reserve claim, likely rent from opponents’ positions, fees, and crossing the 81-share control threshold. It keeps at least 90 credits after a purchase. Below 70, raising cash becomes a priority. A bot may stand pat. A confirmed trade in solo chat goes directly between the two players, separately from these relay orders.

## Optional move selection service

A separate host process can choose the inference provider and hand each permitted app a **MessagePort**. The reusable service in `tools/ai-service.mjs` binds an app identifier, task, request budget and deadline to each port. Only the trusted host creates grants. The browser client in `src/ai-client.js` accepts a port. It has no model credentials or endpoint selection. The supplied local adapter calls the existing PsiDE SDK's `askStudio` driver. It needs a running, user-selected local model. This separate strategy adapter is opt-in.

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

The optional strategy library and the Home chat connector use separate requests and permissions. No keys were read and no cloud model was contacted. The checks cover two independent grants, invalid requests, cancellation, request quotas and redaction. The SDK adapter was also exercised with a loopback stub serving a model response. Model quality and latency depend on the selected local model.

```sh
node --test tests/ai.test.mjs tests/solo-chat.test.mjs tests/home-chat.test.mjs tests/agent-move.test.mjs tests/agent-table.test.mjs tests/negotiation.test.mjs tests/engine-buy-asset.test.mjs
node tests/ai-studio.mjs "$CLPSI_PSIDE_SDK"
```


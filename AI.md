# Local opponents and an optional shared AI service

Cryptopoly plays offline by default. The computer players evaluate legal trades, auction bids, reserves, exposure to other players and expected rents. See [RULES.md](RULES.md) for the move selection hook.

## Characters and chat

The six [illustrated characters](src/founders.js) have independent names, biographies and fictional dialogue. You can pair each with any available strategy. Portraits are static. Selecting a character never changes gameplay odds or a model's tactics. Source links open externally when chosen.

**Chat** works entirely offline by default. The [local responder](src/banter.js) uses the current position, public rules and recent messages. A named rival replies directly. Other messages rotate among remaining opponents. Replies have no action authority, never enter the move history and cannot extend a deadline.

For a solo game using **AI via Home**, check **Let selected models reply to table chat** to enable provider replies for that game. The responding model receives one message, its character nickname and its current square through a separate Home permission. The client accepts a single plain-text reply up to 180 characters. It can fall back to local banter if the model declines, times out or gives an invalid response. **Switch to offline replies** in Chat turns model chat off. Starting another game or changing Home accounts clears the choice. No bot dialogue runs in peer or escrow games.

## Tournament strategy without a connection

Choose **New game → Solo → Strategy → Tournament · offline**. The device scores legal moves using 76 boosted decision trees. No key, wallet or training on personal games is needed. The training set covers 395,966 non-forced choices in 1,412 games. Independent strategies from GPT-6.3 Astra, GPT-6.2 Astra and GPT-6.2 Sol played 990 fixed-length and 420 elimination games. Two additional six-round games included 51 direct purchase, bid-limit and trade decisions from Astra 6.3 and Sol 6.2.

The model estimates future visits from public dice probabilities. Elimination play uses a rolling 12-turn planning horizon. It can submit the listed bid amount. For new multi-asset proposals and table invitations it delegates to the local portfolio evaluator. In paired elimination matches it won 353 of 600 against the built-in bot. It rarely originates deals and did not launch an IPO during its identical-opponent evaluation. The default remains **Built-in · offline**.

## Using AI in Home

1. In Home, open AI and add one or more chat models from OpenAI, Claude, Grok, Gemini or a local server. Approve the connection in Vault. You can then close AI.
2. Open Cryptopoly and choose **New game → Solo → Strategy → AI via Home**. The game checks which chat models you have shared with Cryptopoly. If the list is empty, click **Share models** and select which ones to show. This step only shares the list.
3. Pick a model or **Built-in · offline** for each opponent. Each seat starts offline until you select a model. Choose two or three opponents to play alongside multiple models. Seats keep their selections for the table. You can choose a different model in PsiDE without changing the game.
4. At each model player’s first move with more than one legal choice, Home asks for permission for that seat. Two seats using the same model have separate grants. A grant can still apply to the same seat in a new game until it expires. Choose a call count, duration and optional token budget or decline. The budget counts input and output together. The last call may exceed it because the provider reports usage afterward. Provider usage may be billed. Review or revoke the grant in AI.

### Watch models play

Under **Strategy**, choose **Watch AI vs AI** for a two- to four-seat table. Assign a model to at least one seat. For example, put a cloud model in seat 1 and a local model in seat 2. You can use the built-in strategy as a baseline in another seat. The player panel and final score show which seat used each model. Tap a player to see the full model name.

The table starts paused. **Step** advances one action. **Run round** stops at the next round or after 24 gameplay actions following the opening rolls, whichever comes first. **Pause** stops further decisions. A pending call may finish and be billed. Returning to the same move uses that answer. Hiding the tab or opening a game dialog pauses automatic rounds. For auction bids and trade offers, the game asks the player who owes the decision, even during another player’s turn.

Only shared chat models are offered. Models with no reported chat capability stay available with a warning. Model terms show available context and estimated input and output prices per million tokens. Missing rates are marked unavailable. Check billing with the provider.

### What the model receives

The Cryptopoly view asks its compiled client plugin for one move. The game checks the selected model, provider and connection against the current shared list before each request and sends all three identifiers to AI. The plugin checks the active view and signed-in user, then calls the installed AI plugin through its typed interface in `client/ai.rs`. The broker owns the connection, budget and consent. Cryptopoly never receives a credential, chooses an endpoint, requests tools or uses this route to sign a transaction. Use a Home environment with both apps installed for this option. A standard PsiDE sandbox without AI falls back to the built-in strategy.

Each model receives the gameplay rulebook, complete anonymous play history, board, auction state, market terms and current legal moves. The adapter omits names, logs, account IDs, wallet data, signatures, seeds and private keys. It accepts only a single integer index in a JSON object. The game supplies the actual action and dice. Human turns, multiplayer and escrow never ask AI for a decision.

A denial, invalid answer, removal of a selected model, disconnect or 45-second deadline switches only the affected seat to the built-in strategy. Changing the Home account stops every model at that table. Starting another table cancels an outstanding request. The provider may have already counted the call.

### Testing the compiled Home integration

Run from this folder with the prepared PsiDE SDK, the compiled release directory and AI's compiled client plugin.

```sh
node --test tests/ai.test.mjs tests/home-ai.test.mjs
node tests/ai-seats.mjs
node tests/home-ai.mjs "$CLPSI_PSIDE_SDK" "$CRYPTOPOLY_RELEASE" "$AI_PLUGIN_WASM"
```

The first command tests model selection, account changes, redaction, cancellation and legal move validation with simulated replies. The second runs Chromium through Playwright with two simulated model connections and the real practice rules. It checks independent assignments, single steps, pausing, automatic round limits, mobile layout and correct routing. The third uses the compiled Supervisor and plugins in a fresh SDK session. It checks that the catalog is empty and rejects malformed or unshared requests. No provider account is required.

For the full Home browser flow, run the AI app’s integration test in the disposable Home fixture with `--provider claude --game`. This exercises model sharing, inference approval and a game move using a simulated provider.

## Optional standalone host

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
  purpose: 'Choose one legal move to maximize the closing cash of the acting player. Return JSON {"index":0} with a zero-based index into moves.',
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

The adapter sends the game rules, anonymous plays, public economic data and legal actions. It omits seat names, activity logs, seeds, account IDs, signatures and wallet information. A decision is a single integer selecting one of the current legal moves. The local strategy takes over if the host times out, returns an invalid answer or declines a query. The adapter only runs for solo bots. It cannot provide dice, sign moves or call the wallet.

For other applications, use `await client.query(text, signal)`. A grant allows one pending request, at most 8,192 input characters (262,144 for the Cryptopoly practice grant) and 8,192 output characters per request. The provider should honor cancellation. The optional PsiDE model driver expects JSON output. A host with a different provider can supply `createQueryService(async ({app,purpose,text,signal}) => responseText)` instead, keeping credentials in its own process.

## Scope and tests

The standalone MessagePort adapter is independent of the Home integration. No keys were read and no cloud model was contacted. The checks cover two independent grants, invalid requests, cancellation, request quotas and redaction. The SDK adapter was also exercised with a loopback stub serving a model response. Model quality and latency depend on the selected local model.

```sh
node --test tests/ai.test.mjs
node tests/ai-studio.mjs "$CLPSI_PSIDE_SDK"
```


## On-device player

Select Apple Intelligence in Home’s AI app on a supported Mac, enable the Psibase AI Safari Web Extension for this network and share the model with Cryptopoly. Each seat uses the same legal move checks and separate approval as any other model. Apple receives the rules, anonymous play history, board and legal actions. It needs no network for inference once installed. A refusal or unavailable extension gives the affected seat to the built-in strategy.

## What each strategy can see

The engine computes all legal alternatives. A single legal move is automatic and still enters the history. Every model choice includes [the gameplay rulebook](src/bot-rules.js), board economics, turn, dice, any pending bid or trade, and ordered [plays](src/bot-history.js) from the start of this game, including other players' moves. The history records actions and dice, so their effects can be reconstructed using the rules. No chat, personal names, account IDs, model labels, seeds or private reasoning are included. An example `1/0:roll12 buy3 end` means seat zero rolled one and two, purchased square three and ended the turn in round one.

The on-device adapter can omit redundant price rows and empty squares. It retains the economic rules and all recorded plays. When the complete request exceeds a limit, the seat falls back to the built-in bot. Long games on paid services can cost more because each decision resends the game record.

The built-in strategy uses code for cash reserves, predicted rent and asset values. The learned strategy scores legal moves from current board features. Both play locally. Neither trains during a match. The history is available for history-aware strategies and the rules are enforced independently of any advice.

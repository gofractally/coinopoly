// Cross-version checks without selecting a board in the wire metadata.
import test from 'node:test'
import assert from 'node:assert/strict'
import { BOARD, LEGACY_BOARD, GROUPS, applyAction, createGame } from '../src/engine.js'
import {
  initial,
  advance,
  canonical,
  sha,
  replay,
  newSeat,
  signProof,
  LEGACY_BOARD_HASH,
} from '../src/receipts.js'

test('legacy exchange logs use tile IDs and never rewrite player names', async () => {
  assert.equal(
    await sha(
      'cryptopoly/board/v1|' +
        canonical({ version: 'history-v1-2026-12-25', board: LEGACY_BOARD, groups: GROUPS }),
    ),
    LEGACY_BOARD_HASH,
  )
  for (const [id, old, current] of [
    [5, 'Coinbase', 'Mt. Gox'],
    [15, 'Kraken', 'Kraken'],
    [19, 'OKX', 'Bullish'],
    [35, 'Binance', 'Coinbase'],
  ]) {
    const state = createGame([current, 'Mt. Gox'])
    state.players[0].position = id - 5
    const move = { type: 'roll', dice: [2, 3] }
    assert.equal(
      applyAction(state, move).log.at(-1),
      current + ' rolled 5 and landed on ' + current + '.',
    )
    let s = applyAction(state, move, LEGACY_BOARD)
    assert.equal(s.log.at(-1), current + ' rolled 5 and landed on ' + old + '.')
    const play = (action) => (s = applyAction(s, action, LEGACY_BOARD))
    play({ type: 'auction' })
    assert.equal(s.log.at(-1), current + ' opened an auction for ' + old + '.')
    play({ type: 'bid', amount: 100 })
    assert.ok(s.log.at(-1).includes(' for ' + old + '.'))
    play({ type: 'pass' })
    assert.ok(s.log.at(-1).includes(' bought ' + old + ' for '))
  }
})

test('a unanimous historical opening continues on the original board only', async () => {
  const secrets = await Promise.all([newSeat(), newSeat()])
  const meta = {
    terms: {
      network: '0'.repeat(64),
      accounts: ['1', '2'],
      token: 1,
      ante: '1000',
      commitments: secrets.map((s) => s.commitment),
      keys: secrets.map((s) => s.key),
      nonce: '0'.repeat(64),
    },
    names: ['Mt. Gox', 'Coinbase'],
    pieces: [0, 1],
    maxRounds: 12,
    token: 'CREDITS',
    ante: 1000,
    publicKeys: secrets.map((s) => s.raw),
  }
  const sign = async (record) => {
    const { proof, action, reveals } = record
    proof.signatures = await Promise.all(secrets.map((s) => signProof(s.sign, proof)))
    return { action, reveals, signatures: proof.signatures }
  }
  const live = await initial(meta)
  assert.notEqual(live.data.boardHash, LEGACY_BOARD_HASH)
  const modern = await sign(live)
  const old = structuredClone(live)
  old.data.boardHash = LEGACY_BOARD_HASH
  old.proof.hash = await sha(
    'cryptopoly/state/v1|' +
      canonical({
        session: old.proof.session,
        sequence: 0,
        previous: null,
        data: old.data,
        action: null,
      }),
  )
  const saved = { format: 'cryptopoly/v1', meta, history: [await sign(old)], proof: old.proof }
  const mixed = structuredClone(saved)
  mixed.history[0].signatures[1] = modern.signatures[1]
  await assert.rejects(replay(mixed), /signature/)
  const head = await replay(saved)
  assert.equal(head.data.boardHash, LEGACY_BOARD_HASH)
  const continued = await advance(
    head,
    { type: 'roll' },
    secrets.map((s) => s.reveal(0)),
  )
  saved.history.push(await sign(continued))
  saved.proof = continued.proof
  assert.deepEqual(await replay(saved), continued)
  const forged = structuredClone(saved)
  forged.history[1].signatures[0] = modern.signatures[0]
  await assert.rejects(replay(forged), /signature/)
  assert.equal(
    (await initial({ ...meta, boardHash: LEGACY_BOARD_HASH })).proof.hash,
    live.proof.hash,
  )
  assert.deepEqual(
    BOARD.filter((t) => t.kind === 'exchange').map((t) => t.symbol),
    ['MTGOX', 'KRAKEN', 'BULLISH', 'CB'],
  )
})

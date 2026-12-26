import test from 'node:test'
import assert from 'node:assert/strict'
import {
  BOARD, CIRCUIT, HISTORICAL_BOARD, applyAction, availableBank, boardFor, boardSlot, canIPO,
  createGame, feeDue, groupSize, isAsset, legalActions, rent, rentForCount,
  rentSchedule, setsFor, stakeCost, tileAtSlot, totalStaked, unstakeValue,
} from '../src/engine.js'

const move = (state, type, fields = {}) => applyAction(state, { type, ...fields })
const roll = (state, ...dice) => move(state, 'roll', { dice })
function start({ historical = false, openingRoll = true } = {}) {
  let state = createGame(['Ada', 'Lin', 'Rae'], 0, { openingRoll, historical, history: false })
  if (openingRoll) state = roll(roll(roll(state, 6, 5), 4, 3), 2, 1)
  return state
}

// Set up ownership at list price, keeping the original 3,000-credit supply.
function hold(state, id) {
  const basis = boardFor(state)[id].price
  Object.assign(state.tiles[id], { owner: 0, basis })
  state.players[0].balance -= basis
  state.bank += basis
}

// Approach the target from a fixed distance without crossing Block Reward.
// Only the engine applies the consequences of landing on it.
function land(state, id, dice = [1, 2]) {
  const before = structuredClone(state)
  before.turn = before.actor = 1
  const from = boardSlot(before, id) - dice[0] - dice[1]
  assert.ok(from >= 0)
  before.players[1].position = tileAtSlot(before, from)
  const after = roll(before, ...dice)
  assert.equal(after.players[1].position, id)
  return after
}

function checkPayment(state, id, expected, dice = [1, 2]) {
  assert.equal(rent(state, id, dice[0] + dice[1]), expected)
  const after = land(state, id, dice)
  assert.equal(after.players[0].balance - state.players[0].balance, expected)
  assert.equal(state.players[1].balance - after.players[1].balance, expected)
  assert.equal(after.bank, state.bank)
}

test('the 40 clockwise slots preserve asset IDs, midpoint exchanges and eight complete sets', () => {
  const state = start()
  const board = boardFor(state)
  const names = [
    'Block Reward', 'Peercoin', 'Community', 'Litecoin', 'Income Tax Due',
    'Mt. Gox', 'BitShares', 'Chance', 'Hive', 'EOS',
    'Cold Storage', 'Cosmos', 'Foundry USA', 'Polkadot', 'Algorand',
    'Kraken', 'Cardano', 'Community', 'Chainlink', 'Monero',
    'The Moon', 'Dogecoin', 'Chance', 'Zcash', 'TRON',
    'Bullish', 'NEAR', 'Solana', 'AntPool', 'XRP Ledger',
    'SEC', 'Avalanche', 'BNB Chain', 'Community', 'Ethereum',
    'Coinbase', 'Chance', 'Bitcoin Cash', 'Gas Fee', 'Bitcoin',
  ]
  assert.deepEqual(state.route, CIRCUIT)
  assert.deepEqual([...CIRCUIT].sort((a, b) => a - b), Array.from({ length: 40 }, (_, i) => i))
  assert.deepEqual(CIRCUIT.map(id => board[id].name), names)
  CIRCUIT.forEach((id, slot) => {
    assert.equal(tileAtSlot(state, slot), id)
    assert.equal(boardSlot(state, id), slot)
    assert.equal(board[id].id, id)
  })
  const sets = [[7, 9], [1, 2, 3], [11, 16, 17], [24, 25, 26],
    [27, 28, 29], [22, 31, 32], [21, 33, 37], [38, 39]]
  assert.equal(setsFor(state).length, sets.length)
  assert.equal(board.filter(t => t.kind === 'property').length, 22)
  assert.equal(board.filter(isAsset).length, 28)
  sets.forEach((ids, group) => {
    assert.deepEqual(CIRCUIT.filter(id => board[id].group === group), ids)
    assert.equal(setsFor(state)[group].size, ids.length)
    for (const id of ids) assert.equal(groupSize(state, id), ids.length)
  })
  const bought = move(roll(state, 1, 2), 'buy')
  assert.equal(bought.tiles[9].owner, 0)
  assert.equal(bought.players[0].balance, 930)
  assert.equal(bought.tiles[3].owner, -1)
  const crossed = structuredClone(bought)
  crossed.phase = 'roll'
  crossed.players[0].position = tileAtSlot(crossed, 37)
  // The 56-credit resale reserve leaves just 14 available for the reward.
  assert.equal(availableBank(crossed), 14)
  const next = roll(crossed, 1, 2)
  assert.equal(next.players[0].position, 0)
  assert.equal(next.players[0].balance, 944)
  assert.equal(availableBank(next), 0)
})

test('tax previews, rounding, cap, flat gas fee and insolvency match actual charges', () => {
  for (const [id, cash, due] of [[12, 1, 1], [12, 540, 54], [12, 541, 55],
    [12, 1250, 100], [23, 1250, 75], [23, 75, 75], [23, 41, 75]]) {
    const state = start()
    state.players[0].balance += 1000 - cash
    state.players[1].balance = cash
    assert.equal(feeDue(state, id, 1), due)
    assert.equal(isAsset(boardFor(state)[id]), false)
    assert.equal(rent(state, id), 0)
    const result = land(state, id)
    assert.equal(result.bank, Math.min(cash, due))
    assert.equal(result.players[1].balance, Math.max(0, cash - due))
    assert.equal(result.players[1].out, cash < due ? 'bankrupt' : undefined)
    assert.equal(result.tiles[id].owner, -1)
    assert.ok(!legalActions(result).some(a => a.type === 'buy'))
  }
})

for (const { name, id, others, price, normal, hot } of [
  { name: 'pair', id: 9, others: [7], price: 70,
    normal: [56, 77, 98, 119, 140, 189], hot: [70, 91, 112, 133, 154, 203] },
  { name: 'trio', id: 3, others: [1, 2], price: 100,
    normal: [80, 110, 140, 170, 200, 270], hot: [100, 130, 160, 190, 220, 290] },
]) {
  test(name + ' rent schedule matches visitor payments, node costs and the hub, hot and ordinary', () => {
    const state = start()
    const group = boardFor(state)[id].group
    state.hotGroup = (group + 1) % setsFor(state).length
    hold(state, id)
    checkPayment(state, id, price * 2 / 5)
    for (const other of others) {
      assert.equal(stakeCost(state, id), 0)
      assert.throws(() => move(state, 'stake', { id }), /unavailable/)
      hold(state, other)
      if (groupSize(state, id) === 3 && other === others[0]) checkPayment(state, id, 50)
    }
    for (const [isHot, schedule] of [[false, normal], [true, hot]]) {
      let built = structuredClone(state)
      if (isHot) built.hotGroup = group
      assert.deepEqual(rentSchedule(built, id), schedule)
      const startCash = built.players[0].balance
      for (const [level, expected] of schedule.entries()) {
        if (level) {
          assert.equal(stakeCost(built, id), price / 2)
          built = move(built, 'stake', { id })
        }
        assert.equal(built.tiles[id].level, level)
        assert.equal(totalStaked(built, id), level * price / 2)
        assert.equal(built.players[0].balance, startCash - level * price / 2)
        assert.equal(rentForCount(built, id, others.length + 1, level), expected)
        checkPayment(built, id, expected)
      }
      assert.equal(stakeCost(built, id), 0)
      assert.throws(() => move(built, 'stake', { id }), /unavailable/)
      assert.equal(unstakeValue(built, id), price * 2 / 5)
      const lower = move(built, 'unstake', { id })
      assert.equal(lower.players[0].balance - built.players[0].balance, price * 2 / 5)
      checkPayment(lower, id, schedule[4])
    }
  })

  test(name + ' IPO needs one node on every active member, including the final network', () => {
    let state = start()
    for (const member of [id, ...others]) hold(state, member)
    for (const member of [id, ...others]) {
      assert.equal(canIPO(state, id), false)
      assert.ok(!legalActions(state).some(a => a.type === 'ipo' && a.id === id))
      state = move(state, 'stake', { id: member })
    }
    assert.equal(canIPO(state, id), true)
    const encumbered = move(state, 'mortgage', { id: others[0] })
    assert.equal(canIPO(encumbered, id), false)
    assert.equal(stakeCost(encumbered, id), 0)
    assert.throws(() => move(encumbered, 'ipo', { id, shares: 25, price: 30 }), /unavailable/)
    state = move(state, 'ipo', { id, shares: 25, price: 30 })
    state = move(state, 'raise', { bidder: 1, price: 30 })
    state = move(state, 'closeAuction')
    assert.deepEqual(state.tiles[id].shares, [75, 25, 0])
    assert.equal(canIPO(state, id), false)
    assert.equal(stakeCost(state, others[0]), 0)
  })
}

test('active exchange counts and mining-pool roll multipliers pay out on every edition', () => {
  for (const options of [{}, { historical: true }, { openingRoll: false }]) {
    let exchanges = start(options)
    const ids = [19, 5, 15, 35]
    for (const [index, id] of ids.entries()) {
      hold(exchanges, id)
      for (const owned of ids.slice(0, index + 1)) checkPayment(exchanges, owned, [20, 45, 80, 125][index])
    }
    let pools = start(options)
    hold(pools, 6)
    checkPayment(pools, 6, 12, [1, 3])
    hold(pools, 34)
    checkPayment(pools, 6, 32, [1, 3])
    checkPayment(pools, 34, 88, [5, 6])
    if (options.openingRoll !== false) {
      exchanges = move(exchanges, 'mortgage', { id: 19 })
      checkPayment(exchanges, 19, 0)
      checkPayment(exchanges, 5, 80)
      pools = move(pools, 'mortgage', { id: 6 })
      checkPayment(pools, 6, 0)
      checkPayment(pools, 34, 33, [5, 6])
    }
  }
})

test('older boards retain their trios, travel order and the two properties now occupied by fees', () => {
  for (const openingRoll of [true, false]) {
    const state = start({ openingRoll, historical: true })
    assert.equal(state.route, undefined)
    assert.equal(boardFor(state), openingRoll ? BOARD : HISTORICAL_BOARD)
    assert.equal(setsFor(state).length, 9)
    assert.equal(boardFor(state).filter(t => t.kind === 'property').length, 27)
    for (const [id, name] of [[12, 'Polygon'], [23, 'Stellar']]) {
      assert.equal(feeDue(state, id), 0)
      assert.equal(boardFor(state)[id].name, name)
      assert.equal(land(state, id).phase, 'buy')
    }
    assert.equal(roll(state, 1, 2).players[0].position, 3)
    assert.equal(boardSlot(state, 19), 19)
    hold(state, 7)
    hold(state, 9)
    assert.equal(groupSize(state, 9), 3)
    assert.equal(stakeCost(state, 9), 0)
    hold(state, 8)
    assert.equal(stakeCost(state, 9), BOARD[9].price / 2)
  }
})

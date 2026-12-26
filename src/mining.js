// A ledger slot is the roll index times the seat count plus the miner’s seat.
// Show only this table's weight. A round includes work from outside the game.
export function ownWeight(room, me) {
  if (
    !Array.isArray(room?.accounts) ||
    !Array.isArray(room.shares) ||
    !Number.isInteger(me) ||
    !room.accounts[me] ||
    room.token !== 0
  )
    return null
  const windows = new Map(),
    seen = new Set()
  for (const share of room.shares) {
    const { index, weight, window } = share
    if (
      !Number.isSafeInteger(index) ||
      index < 0 ||
      index >= 32 * room.accounts.length ** 2 ||
      seen.has(index) ||
      !Number.isSafeInteger(window) ||
      window < 0 ||
      !/^[0-9]{1,20}$/.test(weight)
    )
      return null
    seen.add(index)
    if (index % room.accounts.length !== me) continue
    const item = windows.get(window) || { window, rolls: 0, hits: 0, weight: 0n }
    item.rolls++
    if (BigInt(weight)) item.hits++
    item.weight += BigInt(weight)
    windows.set(window, item)
  }
  return Array.from(windows.values()).sort((a, b) => b.window - a.window)
}

export function miningView(s, test, { html, row, num, short }) {
  const w = s.earn && s.work
  const last = w?.lastProof
  const search = w?.progress
  const result = w?.lastSearch ?? search
  const found =
    last && result?.phase === 'done' && last.index === result.index && result.nonce === last.nonce
  const working = search?.phase === 'working' && ['active', 'finishing'].includes(w?.status)
  const tag = !w ? 'Off for this table' : test ? 'Test network · no PSI' : 'Native PoWeR Play'
  let report = ''
  if (w) {
    const counter = (label, val) =>
      '<div><small>' + label + '</small><strong>' + val + '</strong></div>'
    report =
      '<div class="miner-counts">' +
      counter('Table proofs', num(w.verified) + ' / ' + num(w.total)) +
      counter(test ? 'Your proofs' : 'Yours submitted', num(test ? w.mine : w.submitted) +
        (w.perSeat ? ' / ' + num(w.perSeat) : '')) +
      '</div>'
    if (w.bySeat && s.names) {
      report += '<h4>Proofs for ' + num(w.rolls) + (w.rolls === 1 ? ' roll' : ' rolls') + ' so far</h4>'
      for (const [i, count] of w.bySeat.entries()) {
        report += row(html(s.names[i]) + (i === s.me ? ' · You' : ''), num(count) + ' / ' + num(w.rolls))
      }
    }
    if (working || found) {
      const settings = working ? search : result
      if (settings.workers)
        report += row(working ? 'Worker target' : 'Last worker target',
          num(settings.workers) + (settings.workers === 1 ? ' worker' : ' workers') +
          ' · ' + num(settings.dutyPercent) + '% duty')
    }
    if (working)
      report += row(
        s.paused ? 'Paused' : 'Searching roll ' + num(search.index + 1),
        num(search.attempts) + ' tries',
      )
    if (last) {
      report +=
        '<h4>Your last proof · roll ' +
        num(last.index + 1) +
        '</h4>' +
        row('Signed roll state', html(short(last.hash))) +
        row('Window', html(last.window)) +
        row('Nonce', html(last.nonce))
      if (found)
        report +=
          row('Search', num(result.attempts) + ' tries · ' + num(result.cpuMs) + ' ms CPU') +
          row('Proof digest', html(short(result.digest))) +
          row('Leading zero bits', num(result.bits) + ' found · ' + num(last.target) + ' required')
      if (!test) report += row('Native target', num(last.difficulty) + ' bits')
    } else if (!working) {
      report +=
        '<p>' +
        (w.status === 'ineligible'
          ? 'Work stopped before your first confirmed proof.'
          : 'Your first verified roll proof will appear here.') +
        '</p>'
    }
    if (!test) {
      const list = ownWeight(s.room, s.me)
      report += '<h4>Your credited work</h4>'
      if (!list) report += '<p>Ledger details unavailable.</p>'
      else {
        const count = list.reduce((n, win) => n + win.rolls, 0)
        if (!count || count < w.submitted)
          report += '<p>Waiting for the ledger to report your work.</p>'
        for (const win of list)
          report += row(
            'Window ' + win.window,
            win.hits +
              ' / ' +
              win.rolls +
              ' qualified · ' +
              win.weight.toLocaleString('en-US') +
              ' weight',
          )
      }
      report +=
        '<p>Weight determines your share of a funded round. Collect in PoWeR Play after the window and its following window close. An accepted roll can earn zero PSI.</p>'
    }
  }
  return (
    '<section class="miner-view"><div class="miner-tag">' + tag + '</div>' + report + '</section>'
  )
}

export const miningGuide = `
<ol class="miner-guide">
 <li><strong>Players sign the roll</strong><p>The dice use every seat’s committed randomness. Once everyone signs the result, all players start mining it together. Moves and dice stay independent of the search. Only ranked games require mining.</p></li>
 <li><strong>Every seat adds work</strong><p>Each player needs a separate proof for every roll, including opponents’ turns. The 13-bit target averages 8,192 attempts per player per roll. A four-player round needs 16 proofs. The browser adjusts background workers to device speed and backs off under load. Additional seats cost more work, but one computer can still run several seats.</p></li>
 <li><strong>Each miner keeps their own work</strong><p>On a compatible network, the same proof can also meet the PSI target. PoWeR Play credits the submitting account immediately. Losing or leaving cannot reassign accepted work.</p></li>
 <li><strong>Work points back to the chain</strong><p>The native round uses the chain ID, time window, head block ID and the previous round’s best digest at opening. Change that block and the proof must be checked against a different challenge.</p></li>
 <li><strong>Producers finalize blocks</strong><p>Anyone with the round data can check the work. It shows computational effort tied to this history. Block producers decide transaction order and finality independently.</p></li>
</ol>`

import { calculatePayouts } from './receipts.js'

// A recovered transcript may predate a dispute. Only the current ledger row
// supplies this claim's balances, confirmations and eventual allocations.
export function claimReview(s, { html, format, btn }) {
  const room = s.room
  if (!room || !['disputed','settled'].includes(room.status)) return ''
  const { balances, sequence, hash, session } = room
  const settled = room.status === 'settled'
  const deadline = s.deadline ?? room.deadline * 1000
  const seconds = Math.max(0, Math.ceil((deadline - Date.now()) / 1000))
  const expired = !settled && seconds === 0
  const confirmed = balances.map((_,i) => !!(room.responded & (1 << i)))
  const count = confirmed.filter(Boolean).length
  const everyone = count === balances.length
  const starting = sequence === 0 && hash === ''
  const joint = settled && everyone && !starting && s.evidence?.final && s.evidence.hash === hash
  const unit = html(s.asset?.symbol || (s.token === 'PSI' ? 'PSI' : '#' + room.token))
  const amounts = settled ? room.payouts :
    calculatePayouts(String(room.ante), balances, expired ? confirmed : undefined)
  const headline = joint ? 'Joint exit' : settled ? 'Settled claim' : 'Submitted claim'
  const clock = Math.floor(seconds / 60) + ':' + String(seconds % 60).padStart(2,'0')
  const proof = starting ? 'Equal starting balances' : 'Signed checkpoint <span>#' + html(sequence) + '</span>'
  const summary = '<div class="claim-top"><strong>' + headline + '</strong>' +
    '<span>' + count + ' / ' + balances.length + ' confirmed</span></div>' +
    '<details><summary>' + proof + '</summary>' +
    (starting ? '<small>No signed checkpoint was submitted.</small>' :
      '<small>State hash</small><code>' + html(hash) + '</code>') +
    '<small>Game session</small><code>' + html(session) + '</code></details>'

  const rows = balances.map((cash,i) => {
    const state = confirmed[i] ? 'Confirmed' : settled || expired ? 'Abandoned' : 'Pending'
    const name = html(s.names[i] || 'Player ' + (i+1))
    return '<tr class="payout" data-seat="' + i + '" data-status="' + state.toLowerCase() + '"' +
      (i === s.me ? ' data-you aria-current="true"' : '') + '>' +
      '<th scope="row"><bdi>' + name + '</bdi><small>' + state + '</small></th>' +
      '<td>' + cash.toLocaleString('en-US') + '</td><td><b>' + html(format(String(amounts[i]), i)) + '</b></td></tr>'
  }).join('')
  const table = '<table aria-label="Claim by player"><thead><tr><th>Player</th><th>' +
    (settled ? 'Final cash' : 'Proposed cash') + '</th><th>' +
    (settled ? 'Payout' : 'Estimate') + ' · ' + unit + '</th></tr></thead><tbody>' + rows + '</tbody></table>'

  let next = ''
  if (!settled) {
    next = '<div class="claim-clock">' + (expired ? 'Confirmation closed' : 'Time left to confirm') +
      '<time id="countdown" role="timer">' + clock + '</time></div>'
    if (!expired) {
      const newer = s.evidence?.sequence > sequence
      if (newer) next += '<strong class="claim-caution">You have a newer checkpoint. Review it before confirming.</strong>'
      next += '<small>Estimates assume everyone confirms. A newer signed claim resets confirmations and starts a new five-minute window.</small>'
      if (!everyone) next += '<small>Players who miss the deadline are marked abandoned and receive nothing.</small>'
      if (Number.isInteger(s.me) && confirmed[s.me] === false) {
        const fields = 'data-session="' + html(session) + '" data-sequence="' + html(sequence) + '" data-hash="' + html(hash) + '"'
        next += btn('confirmClaim','Confirm this claim','check','primary wide',fields + (s.busy ? ' disabled' : ''))
      }
    }
  }
  if (settled || expired) {
    next += '<small>' + (everyone ? 'All players confirmed.' : 'Abandoned players missed the deadline and receive nothing.') +
      (expired ? ' Estimates include only confirmed players.' : '') + '</small>'
  }
  return '<section class="claim-review" aria-label="Settlement claim">' + summary + table + next + '</section>'
}

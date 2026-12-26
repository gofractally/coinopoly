import { BOARD } from './engine.js'
import { quoteState, revokeQuote } from './negotiation.js'

// Firm offers and outbound requests have separate lifetimes. A seat can
// replace its own proposal, never a different player's. Model text cannot
// supply a button, inline markup or an action.
export function dealCards(s, { execute, lines, compose, record, notice, status }) {
  const offers = new Map()
  const requests = new Map()
  let timer,
    stopped = false,
    signing

  function card(seat, heading, outgoing) {
    const el = document.createElement('section')
    el.className = 'deal-card' + (outgoing ? ' outgoing' : '')
    el.dataset.seat = String(seat)
    el.setAttribute('aria-label', s.names[seat] + (outgoing ? ' pending request' : ' trade offer'))
    function node(tag, text, cls = '') {
      const e = document.createElement(tag)
      e.textContent = text
      e.className = cls
      el.append(e)
      return e
    }
    node('strong', heading)
    let actions
    function button(title, click) {
      if (!actions) actions = node('div', '', 'deal-actions')
      const b = document.createElement('button')
      b.type = 'button'
      b.textContent = title
      b.onclick = click
      actions.append(b)
      return b
    }
    function close(label) {
      actions.replaceChildren()
      actions.textContent = label
      el.classList.add('past')
    }
    function append() {
      lines.append(el)
      lines.scrollTop = lines.scrollHeight
    }
    return { node, button, close, append }
  }

  function terms(q) {
    const { side, id, shares, price } = q.terms
    const name = s.names[q.seat],
      buy = side === 'buy'
    const subject =
      (q.parts ? shares + (shares === 1 ? ' share of ' : ' shares of ') : '') + BOARD[id].name
    const headline = 'You ' + side + ' ' + subject + (buy ? ' from ' : ' to ') + name
    const total = '◈ ' + price + ' total' + (q.fee ? ' · ◈ ' + q.fee + ' fee each' : '')
    function details(view) {
      view.node('div', total)
      if (q.fee) view.node('b', buy ? 'You pay ◈ ' + q.pay : 'You receive ◈ ' + q.receive)
      if (q.lostControl)
        view.node('div', 'You lose building rights across this color.', 'control-warning')
    }
    return { headline, subject, total, details }
  }

  function dismiss(label = 'Replaced', seat) {
    const entry = offers.get(seat)
    if (!entry || entry === signing) return false
    offers.delete(seat)
    revokeQuote(s, entry.q)
    entry.view.close(label)
    return true
  }
  function refresh() {
    clearTimeout(timer)
    if (stopped) return
    let retry = false
    for (const [seat, entry] of offers) {
      if (signing === entry) continue
      const state = quoteState(s, entry.q)
      if (state.expired) {
        dismiss(state.label, seat)
        continue
      }
      entry.accept.textContent = state.label
      entry.accept.disabled = !state.ready || !!signing
      if (state.ms || state.retry) retry = true
    }
    if (retry) timer = setTimeout(refresh, 250)
  }
  function withdraw(q) {
    // A delayed withdrawal can neither cancel a newer revision nor undo
    // acceptance once the user has started signing.
    const entry = offers.get(q?.seat)
    if (!entry || q !== entry.q || entry === signing || stopped) return false
    if (!dismiss('Withdrawn by ' + s.names[q.seat], q.seat)) return false
    status('')
    return true
  }
  async function accept(entry) {
    const { q } = entry
    if (stopped || offers.get(q.seat) !== entry || signing) return
    const available = quoteState(s, q)
    if (!available.ready) {
      refresh()
      notice(available.label)
      return
    }
    signing = entry
    entry.buttons.forEach((b) => {
      b.disabled = true
    })
    entry.accept.textContent = 'Confirming…'
    refresh()
    status('Signing the agreed terms…')
    let label = 'Trade not completed',
      note = ''
    try {
      await execute(q)
      if (stopped) return
      record('Accepted the deal with ' + s.names[q.seat] + '. ' + entry.summary)
      label = 'Traded · signed #' + String(s.evidence.sequence).padStart(3, '0')
    } catch (e) {
      note = e.message || 'Check the current board and ask again.'
    } finally {
      signing = null
      if (!stopped) {
        dismiss(label, q.seat)
        refresh()
        status(note)
      }
    }
  }
  function decline(entry) {
    if (offers.get(entry.q.seat) !== entry || stopped) return
    if (dismiss('Declined', entry.q.seat)) {
      record('I decline ' + s.names[entry.q.seat] + '’s offer.')
      status('')
    }
  }
  function mount(q) {
    const seat = q.seat
    if (stopped || signing?.q.seat === seat || quoteState(s, q).expired) return false
    if (offers.get(seat)?.q === q) return true
    dismiss('Replaced', seat)
    const { headline, subject, total, details } = terms(q)
    const view = card(seat, headline, false)
    details(view)
    const entry = { q, view, summary: headline + ' · ' + total }
    entry.accept = view.button('Accept deal', () => void accept(entry))
    const counter = view.button('Counter', () => {
      if (stopped || offers.get(seat) !== entry || signing) return
      const start = '@' + s.names[seat] + ', I’ll ' + q.terms.side + ' ' + subject + ' for '
      compose.value = start + q.terms.price + ' credits total.'
      compose.focus()
      compose.setSelectionRange(start.length, start.length + String(q.terms.price).length)
    })
    entry.buttons = [entry.accept, counter, view.button('Decline', () => decline(entry))]
    offers.set(seat, entry)
    view.append()
    refresh()
    return true
  }

  function waiting(seat, cancel, q) {
    if (stopped || requests.has(seat)) throw Error('A request is already in progress.')
    const offer = q && terms(q)
    const view = card(seat, offer?.headline || 'Request to ' + s.names[seat], true)
    if (offer) offer.details(view)
    const progress = view.node(
      'div',
      offer ? 'Binding offer · waiting for ' + s.names[seat] : 'Waiting for a reply',
    )
    function done(label = 'Replied') {
      if (requests.get(seat) !== request) return
      requests.delete(seat)
      progress.textContent = ''
      view.close(label)
    }
    function retract() {
      if (stopped || requests.get(seat) !== request) return
      if (cancel() !== false) done('Retracted')
    }
    const request = { retract, done, q }
    requests.set(seat, request)
    const button = view.button('Retract', retract)
    done.update = (text) => {
      if (requests.get(seat) === request) progress.textContent = text
    }
    done.lock = () => {
      if (requests.get(seat) !== request) return
      progress.textContent = 'Signing the agreed terms…'
      button.disabled = true
      button.textContent = 'Confirming…'
    }
    view.append()
    return done
  }

  function handle(text) {
    // A bare command is safe only if it identifies a single current card.
    const match =
      /^(?:@(\w+)[, ]+)?(deal|accept(?: deal)?|no deal|decline|pass|retract)(?:\s+@(\w+))?[.!]?$/i.exec(
        text.trim(),
      )
    if (!match || stopped) return false
    const [, before, verb, after] = match
    if (before && after) {
      notice('Name one opponent.')
      return true
    }
    const retract = /^retract$/i.test(verb)
    const collection = retract ? requests : offers
    const target = before || after
    const seat = target
      ? s.names.findIndex((name) => name.toLowerCase() === target.toLowerCase())
      : collection.size === 1
        ? collection.keys().next().value
        : undefined
    const entry = collection.get(seat)
    if (!entry) {
      if (!collection.size && !retract) return false
      notice(
        !target && collection.size > 1
          ? 'Name one opponent or use the button on their card.'
          : 'No matching offer.',
      )
    } else if (retract) entry.retract()
    else if (/^(?:deal|accept)/i.test(verb)) void accept(entry)
    else decline(entry)
    return true
  }
  return {
    mount,
    waiting,
    refresh,
    handle,
    dismiss,
    withdraw,
    get: (seat) => offers.get(seat)?.q,
    get all() {
      return Array.from(offers.values(), (entry) => entry.q)
    },
    get outgoing() {
      return Array.from(requests.keys())
    },
    get outboundQuotes() {
      return Array.from(requests.values(), (r) => r.q).filter(Boolean)
    },
    get pending() {
      return Array.from(offers.values()).at(-1)?.q
    },
    get sending() {
      return !!signing
    },
    stop() {
      if (stopped) return
      clearTimeout(timer)
      for (const entry of [...requests.values()]) entry.retract()
      stopped = true
      for (const entry of offers.values()) {
        revokeQuote(s, entry.q)
        entry.view.close('Table closed')
      }
      offers.clear()
    },
  }
}

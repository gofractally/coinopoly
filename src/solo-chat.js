import { BOARD, GROUPS, isAsset, listPrice, rent, sharesOf, ownedInSet } from './engine.js'
import {
  decisionFor,
  makeQuote,
  tradingQuestion,
  dealConstraints,
  matchTerms,
  dealMessage,
  quoteState,
  revokeQuote,
} from './negotiation.js'

// A compact, read-only view. No session, wallet, move authority or private
// order goes to the model. Use stable seat aliases even on resumed tables.
const names = ['You', 'Nova', 'Atlas', 'Echo']
const seatOf = (id) => names[id] ?? 'Bank'
export function chatContext(s, question) {
  const p = s.state
  const seats = p.players.map(
    (person, i) =>
      seatOf(i) +
      ' has ' +
      person.balance +
      ' credits at ' +
      BOARD[person.position].name +
      (person.locked ? ' (locked)' : ''),
  )
  const rules = [
    'Coinopoly solo practice. You in the data means the human. Highest closing credits wins.',
    'Round ' +
      p.round +
      '/' +
      p.maxRounds +
      ', ' +
      seatOf(p.turn) +
      ' turn, phase ' +
      p.phase +
      ', hot color ' +
      GROUPS[p.hotGroup].name +
      ' (+50% base rent).',
    ...seats,
    'Three matching networks to build. Four nodes then a hub. IPO needs a node on all three. Rent follows shares.',
    p.marketMode
      ? 'Market mode. 100 shares each, 80 title and 20 relay initially. Need 81+ in each to stake or unstake. Trade whole shares even between turns via Buy +1 or Sell -1 then Send. 5s between trades. 3% fee to exchanges. Reserve divided by player shares at close.'
      : 'Standard mode. Need 100% in all three to build. No relay. Trade listed shares by negotiated offers.',
    'Auction bids in any order. Highest eligible bid pays its own bid.',
  ]
  if (p.auction) {
    const high = s.auction?.high
    rules.push(
      'Auction for ' +
        BOARD[p.auction.id].name +
        (high >= 0
          ? ', ' + seatOf(high) + ' leads at ' + s.auction.eligible[high]
          : ', opens at ' + p.auction.price),
    )
  }
  const prompt = question.toLowerCase()
  const mentioned = (t) => [t.name, t.symbol].some((v) => v && prompt.includes(v.toLowerCase()))
  const relevant = new Set(
    BOARD.filter(
      (t) =>
        t.kind === 'property' &&
        (mentioned(t) || prompt.includes(GROUPS[t.group].name.toLowerCase())),
    ).map((t) => t.group),
  )
  const assets = BOARD.filter(isAsset)
  // Describe what a sale would actually do to the entire color. Giving the
  // model three separate percentages alone led it to treat them independently.
  const control = []
  for (const [group, color] of GROUPS.entries()) {
    const set = assets.filter((t) => t.kind === 'property' && t.group === group)
    const threshold = p.marketMode ? 81 : 100
    const amounts = set.map((t) => sharesOf(p, t.id, 0))
    const canBuild = ownedInSet(p, set[0].id, 0).length === 3
    if (!canBuild && !relevant.has(group) && !amounts.some(Boolean)) continue
    const title = set.map((t) => t.name).join(', ')
    const atLimit = set.filter((_, i) => amounts[i] === threshold)
    const change =
      canBuild && atLimit.length
        ? ' Selling even ONE share of ' +
          atLimit.map((t) => t.name).join(' or ') +
          ' blocks building on ALL THREE (' +
          title +
          ') until control is restored.'
        : ''
    const detail =
      'Human holdings in ' +
      color.name +
      ': ' +
      set.map((t, i) => t.name + ' ' + amounts[i] + ' shares').join(', ') +
      '. Construction ownership requirement ' +
      (canBuild ? 'met.' : 'NOT met for any of these three.') +
      change
    if (relevant.has(group)) control.unshift(detail)
    else control.push(detail)
  }
  const priority = (t) =>
    mentioned(t)
      ? 4
      : relevant.has(t.group)
        ? 3
        : p.players.some((player) => player.position === t.id)
          ? 2
          : p.players.some((_, i) => sharesOf(p, t.id, i))
            ? 1
            : 0
  const details = assets
    .sort((a, b) => priority(b) - priority(a))
    .map((t) => {
      const tile = p.tiles[t.id]
      const held = p.players
        .map((_, i) => {
          const qty = sharesOf(p, t.id, i)
          return qty ? seatOf(i) + ' ' + qty + '%' : ''
        })
        .filter(Boolean)
      return (
        t.name +
        ' (' +
        (t.kind === 'property' ? GROUPS[t.group].name : t.kind) +
        ') price ' +
        listPrice(p, t.id) +
        ', rent ' +
        (t.kind === 'pool' ? rent(p, t.id, 1) + 'x roll' : rent(p, t.id)) +
        (tile.level ? ', level ' + tile.level : '') +
        (p.marketMode && t.kind === 'property' ? ', relay ' + tile.inventory + '%' : '') +
        ', ' +
        (held.join(', ') || 'unclaimed')
      )
    })
  const recent = p.log.slice(-3).map((x) => x.slice(0, 120))
  let context = rules.join('\n')
  for (const row of [
    ...control.slice(0, 3),
    ...details.slice(0, 6),
    ...recent,
    ...details.slice(6),
  ]) {
    if (context.length + 1 + row.length > 3200) break
    context += '\n' + row
  }
  return context
}

// An ordinary chat burst gets one considered reply. Negotiations have an
// independent lifetime per opponent, including during the table's rate gate.
export function soloConversation(
  s,
  provider,
  { show, status, pending, supersede, waiting, execute, deliver, random = Math.random },
) {
  const history = []
  const jobs = new Map()
  let responding = 1,
    closed = false,
    queue = Promise.resolve()
  function remember(speaker, text) {
    history.push({ speaker, text: text.slice(0, 360) })
    if (history.length > 8) history.shift()
  }
  function update(note) {
    if (closed) return
    const list = Array.from(jobs.keys(), (i) => names[i])
    status(
      note ||
        (list.length ? list.join(', ') + (list.length === 1 ? ' is' : ' are') + ' thinking…' : ''),
    )
  }
  function release(job, label) {
    if (jobs.get(job.seat) !== job) return false
    jobs.delete(job.seat)
    clearTimeout(job.timer)
    clearTimeout(job.timeout)
    if (job.firm) revokeQuote(s, job.firm)
    job.finish?.(label)
    return true
  }
  function cancel(job, label = 'Retracted') {
    if (!job || job.committing || !release(job, label)) return false
    job.abort.abort()
    update()
    return true
  }
  function retract(seat) {
    if (seat === undefined) {
      const list = Array.from(jobs.values()).filter((j) => j.discuss)
      if (list.length !== 1) return false
      seat = list[0].seat
    }
    const job = jobs.get(seat)
    return job?.discuss ? cancel(job) : false
  }

  // The preview admits one chat request per account. Do not serialize reading
  // time or delivery, and do not wait for a provider that ignored cancellation.
  function ask(payload, signal) {
    const answer = queue.then(async () => {
      signal.throwIfAborted()
      let stop
      const aborted = new Promise((_, reject) => {
        stop = () => reject(signal.reason)
        signal.addEventListener('abort', stop, { once: true })
      })
      try {
        return await Promise.race([provider.ask(payload, signal), aborted])
      } finally {
        signal.removeEventListener('abort', stop)
      }
    })
    queue = answer.catch(() => {})
    return answer
  }

  function send(text, firm) {
    if (
      closed ||
      !s.local ||
      s.finished ||
      typeof text !== 'string' ||
      !text.trim() ||
      text.length > 360
    )
      return false
    if (firm && (!provider.decisions || !execute || quoteState(s, firm).expired))
      throw Error('This offer is unavailable.')
    const target = names
      .slice(1, s.names.length)
      .findIndex((name) => new RegExp('\\b' + name + '\\b', 'i').test(text))
    const seat =
      firm?.seat ??
      (target >= 0 ? target + 1 : !history.length && s.state.turn > 0 ? s.state.turn : responding)
    const prior = jobs.get(seat)
    if (prior?.firm) throw Error('Retract the pending offer to ' + names[seat] + ' first.')
    const live = pending?.(seat)
    const previous = live?.seat === seat ? live.terms : null
    const discuss =
      !!provider.decisions && (!!firm || tradingQuestion(text, previous || prior?.discuss))
    for (const job of jobs.values()) {
      if (!job.discuss || seat === job.seat) cancel(job, 'Replaced')
    }
    if (discuss && previous) supersede?.(seat)
    responding = seat
    remember('You', text)
    // Capture the question and conversation together. Later questions to
    // another opponent cannot become the last line of this request.
    const messages = history.map((entry) => ({ ...entry }))
    const job = { seat, firm, discuss, abort: new AbortController() }
    jobs.set(seat, job)
    const signal = job.abort.signal
    const active = () => jobs.get(seat) === job && !closed && !s.finished
    const due = performance.now() + 2000 + Math.floor(1000 * random())
    const fail = (note = 'Local AI unavailable. Check the model connection and send again.') => {
      if (!release(job, 'No agreement')) return
      job.abort.abort()
      update(note)
    }
    if (discuss) {
      try {
        job.finish = waiting?.(seat, () => cancel(job), firm)
      } catch (error) {
        cancel(job)
        throw error
      }
    }
    update()
    async function present(board, response, answer) {
      try {
        if (!active()) return cancel(job, 'Table closed')
        let quote
        if (response.deal !== null) {
          try {
            const terms = response.deal
            matchTerms(firm?.terms || dealConstraints(board, seat, previous, text), terms)
            if (firm && terms.shares !== firm.terms.shares) throw Error('The quantity changed.')
            if (firm && terms.price === firm.terms.price) {
              // Only an explicitly submitted structured offer is consent.
              // The final cancellation check and commit handoff are synchronous.
              if (Object.keys(terms).sort().join(',') !== 'id,price,shares,side')
                throw Error('Unexpected terms.')
              let reserved = false
              for (;;) {
                if (!active()) return cancel(job, 'Table closed')
                const state = quoteState(s, firm)
                if (state.expired) throw Error(state.label)
                if (!state.ready) {
                  // Another fill may have landed while waiting to speak.
                  // Reacquire a slot when the deal actually becomes signable.
                  reserved = false
                  job.finish?.update?.(
                    state.ms ? 'Can sign in ' + Math.ceil(state.ms / 1000) + 's' : state.label,
                  )
                  await new Promise((resolve) =>
                    setTimeout(resolve, Math.min(200, state.ms || 120)),
                  )
                  continue
                }
                if (!reserved && deliver) {
                  job.finish?.update?.('Waiting for ' + names[seat])
                  await deliver(seat, signal)
                  reserved = true
                  continue
                }
                break
              }
              job.committing = true
              job.finish?.lock?.()
              await execute(firm)
              if (
                !release(
                  job,
                  'Accepted · signed #' + String(s.evidence.sequence).padStart(3, '0'),
                ) ||
                closed
              )
                return
              const body =
                'Agreed. Trade signed #' + String(s.evidence.sequence).padStart(3, '0') + '.'
              remember(names[seat], body)
              show(seat, body)
              update()
              return
            }
            quote = makeQuote(s, seat, terms, board)
            if (quoteState(s, quote).expired) throw Error('The board changed.')
          } catch (error) {
            return fail(
              (job.committing ? 'Trade not completed. ' : 'No valid offer. ') + error.message,
            )
          }
        }
        if (deliver) await deliver(seat, signal)
        if (!active()) return cancel(job, 'Table closed')
        if (quote && quoteState(s, quote).expired)
          return fail('The board changed. Ask for new terms.')
        const body = quote ? dealMessage(quote, answer) : answer
        release(job, firm ? (quote ? 'Countered' : 'Declined') : 'Replied')
        remember(names[seat], body)
        show(seat, body, quote)
        update()
      } catch {
        fail()
      }
    }
    job.timer = setTimeout(async () => {
      if (!active()) return cancel(job, 'Table closed')
      job.timeout = setTimeout(fail, 45000)
      try {
        const context = chatContext(
          s,
          messages
            .slice(-3)
            .map((m) => m.text)
            .join(' '),
        )
        const board = s.state
        const task = discuss
          ? { decision: decisionFor(board, seat, previous, text, firm?.terms) }
          : {}
        const raw = await ask({ seat: names[seat], context, messages, ...task }, signal)
        if (!active()) return cancel(job, 'Table closed')
        clearTimeout(job.timeout)
        const response = discuss ? JSON.parse(raw) : { reply: raw, deal: null }
        if (!Object.hasOwn(response, 'deal') || Object.keys(response).length !== 2) return fail()
        const reply = response.reply
        const answer =
          typeof reply === 'string' &&
          reply.replace(/[\u0000-\u001F\u007F-\u009F\u202A-\u202E\u2066-\u2069]/g, ' ').trim()
        if (!answer || answer.length > 360 || /<\/?think\b/i.test(answer)) return fail()
        job.timer = setTimeout(
          () => void present(board, response, answer),
          Math.ceil(Math.max(0, due - performance.now())),
        )
      } catch {
        fail()
      }
    }, 300)
    return true
  }

  function stop() {
    closed = true
    for (const job of jobs.values()) {
      release(job, 'Table closed')
      job.abort.abort()
    }
    history.length = 0
  }
  function initiate(q, body) {
    if (closed || jobs.has(q.seat) || pending?.(q.seat)?.seat === q.seat || s.finished || !s.local)
      return false
    responding = q.seat
    remember(names[q.seat], body)
    show(q.seat, body, q)
    update()
    return true
  }
  return {
    initiate,
    send,
    stop,
    retract,
    observe(seat, text) {
      if (!closed && names[seat]) remember(names[seat], text)
    },
    record(text) {
      if (!closed) remember('You', text)
    },
    busy(seat) {
      return jobs.has(seat)
    },
    get outgoing() {
      return Array.from(jobs.values())
        .filter((j) => j.discuss)
        .map((j) => j.seat)
    },
    get thinking() {
      return jobs.size > 0
    },
  }
}

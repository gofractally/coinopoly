// One local practice slot per installation. The slot's small head is the
// compare-and-swap guard. Neither signing keys nor history are read on a turn.
const HEAD = 'practice', KEYS = 'practiceKeys', MOVES = 'practiceMoves'
const invalid = () => Error('Invalid solo practice save')

function restore(head, secrets, history) {
  const opening = secrets[0]
  if (!Array.isArray(opening?.seats) || opening.seats.length !== head.players ||
      !history.length || history.length !== head.proof?.sequence + 1) throw invalid()
  const { seats, table } = opening
  // Row zero holds the original nonextractable keys. Later rows contain only
  // the private seeds committed by each seat at a dice-chain renewal.
  for (let epoch = 1; epoch < secrets.length; ++epoch) {
    const seeds = secrets[epoch]
    if (!Array.isArray(seeds) || seeds.length !== seats.length) throw invalid()
    seats.forEach((seat, i) => (seat.renewals ??= []).push(seeds[i]))
  }
  return {
    bundle: { ...table, history, proof: head.proof },
    seats, tournament: head.tournament, marketUntil: head.marketUntil,
  }
}

export async function openSolo() {
  const slot =
    window.parent !== window && location.hostname.startsWith('oply.')
      ? '/__offline__/' + (document.documentElement.dataset.homeProfile || '')
      : new URL('.', location.href).pathname
  const db = await new Promise((resolve, reject) => {
    const request = indexedDB.open('cryptopoly/solo/v1', 2)
    request.onupgradeneeded = event => {
      if (event.oldVersion === 0) request.result.createObjectStore(HEAD)
      request.result.createObjectStore(KEYS)
      request.result.createObjectStore(MOVES)
    }
    request.onerror = () => reject(request.error)
    request.onblocked = () => {
      request.onsuccess = () => request.result.close()
      reject(Error('Practice storage is blocked'))
    }
    request.onsuccess = () => resolve(request.result)
  })
  db.onversionchange = () => db.close()

  const range = () => window.IDBKeyRange.bound([slot, 0], [slot, 0xffffffff])
  function access(mode, change) {
    return new Promise((resolve, reject) => {
      const tx = db.transaction([HEAD, KEYS, MOVES], mode)
      const heads = tx.objectStore(HEAD)
      const request = heads.get(slot)
      let failure, result
      request.onsuccess = () => {
        try {
          result = change(request.result, heads, tx.objectStore(KEYS), tx.objectStore(MOVES))
        } catch (e) {
          failure = e
          tx.abort()
        }
      }
      tx.oncomplete = () => {
        try { resolve(result?.()) } catch (e) { reject(e) }
      }
      tx.onabort = () => reject(failure || tx.error || Error('Practice storage unavailable'))
    })
  }

  // Install a new opening, or split a legacy checkpoint once, inside the
  // same transaction as the first subsequent move. Never migrate on preview.
  function seed(keys, moves, bundle, seats) {
    const { history, proof, ...table } = bundle
    if (!history.length || history.length !== proof.sequence + 1) throw invalid()
    const epochs = seats[0].renewals?.length ?? 0
    if (seats.some(s => (s.renewals?.length ?? 0) !== epochs)) throw invalid()
    keys.add({ table, seats: seats.map(({ sign, raw, seed }) => ({ sign, raw, seed })) }, [slot, 0])
    for (let i = 0; i < epochs; ++i) keys.add(seats.map(s => s.renewals[i]), [slot, i + 1])
    history.forEach((move, i) => moves.add(move, [slot, i]))
  }

  function save(bundle, move, seats, previous, tournament, marketUntil) {
    const { proof } = bundle
    return access('readwrite', (old, heads, keys, moves) => {
      const prior = old?.version === 2 ? old.proof : old?.bundle?.proof
      if (previous !== undefined && (!prior || prior.hash !== previous ||
          prior.session !== proof.session || prior.sequence + 1 !== proof.sequence))
        throw Error('The saved game changed in another tab')

      if (proof.final || previous === undefined) {
        keys.delete(range())
        moves.delete(range())
      }
      if (proof.final) {
        heads.delete(slot)
        return
      }
      if (previous === undefined) seed(keys, moves, bundle, seats)
      else {
        if (old.version !== 2) seed(keys, moves, old.bundle, old.seats)
        if (move.action?.type === 'roll' && move.reveals[0]?.next) {
          const epoch = seats[0].renewals?.length
          if (!epoch || seats.some(s => s.renewals?.length !== epoch)) throw invalid()
          keys.add(seats.map(s => s.renewals[epoch - 1]), [slot, epoch])
        }
        moves.add(move, [slot, proof.sequence])
      }
      heads.put({ version: 2, proof, players: seats.length, tournament: tournament === true, marketUntil }, slot)
    })
  }

  return {
    close: () => db.close(),
    preview: () => access('readonly', head => () => head && {
      players: head.version === 2 ? head.players : head.bundle?.meta?.names?.length,
    }),
    read: () => access('readonly', (head, _, keys, moves) => {
      if (head?.version !== 2) return () => head
      const secrets = keys.getAll(range())
      const history = moves.getAll(range())
      return () => restore(head, secrets.result, history.result)
    }),
    write: (bundle, seats, previous, tournament, marketUntil) =>
      save(bundle, bundle.history.at(-1), seats, previous, tournament, marketUntil),
    append: (proof, move, seats, previous, tournament, marketUntil) => {
      if (!previous) throw invalid()
      return save({ proof }, move, seats, previous, tournament, marketUntil)
    },
  }
}

// One local practice checkpoint per installed app path. IndexedDB preserves
// nonextractable CryptoKeys across reloads without serializing them to JSON.
export async function openSolo() {
  const slot =
    window.parent !== window && location.hostname.startsWith('cryptopoly.')
      ? '/__offline__/' + (document.documentElement.dataset.homeProfile || '')
      : new URL('.', location.href).pathname
  const db = await new Promise((resolve, reject) => {
    const request = indexedDB.open('cryptopoly/solo/v1', 1)
    request.onupgradeneeded = () => request.result.createObjectStore('practice')
    request.onerror = () => reject(request.error)
    request.onblocked = () => {
      request.onsuccess = () => request.result.close()
      reject(Error('Practice storage is blocked'))
    }
    request.onsuccess = () => resolve(request.result)
  })
  db.onversionchange = () => db.close()

  function access(change) {
    return new Promise((resolve, reject) => {
      const tx = db.transaction('practice', change ? 'readwrite' : 'readonly')
      const store = tx.objectStore('practice')
      const request = store.get(slot)
      let failure
      if (change)
        request.onsuccess = () => {
          try {
            change(store, request.result)
          } catch (e) {
            failure = e
            tx.abort()
          }
        }
      tx.oncomplete = () => resolve(request.result)
      tx.onabort = () => reject(failure || tx.error || Error('Practice storage unavailable'))
    })
  }
  return {
    read: () => access(),
    close: () => db.close(),
    write: (bundle, seats, previous, tournament=false, marketUntil) =>
      access((store, old) => {
        // Only starting a new game can replace a different table. A stale
        // tab cannot overwrite a later move or delete the new game's keys.
        if (previous && old?.bundle?.proof?.hash !== previous)
          throw Error('The saved game changed in another tab')
        if (bundle.proof.final) store.delete(slot)
        else store.put({ bundle, seats, tournament:tournament===true, marketUntil }, slot)
      }),
  }
}

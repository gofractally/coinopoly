// The Home plugin supplies host::chain() via PSSZ. Never choose a network
// using an invitation, query string, storage, peer or uploaded game file.
// Keep one chain per view so an open payment dialog cannot follow a switch.
export let CHAIN_ID = ''
export function bindNetwork(value) {
  if (typeof value !== 'string' || !/^[0-9a-f]{64}$/i.test(value) || /^0+$/.test(value))
    throw Error('Home has no active chain.')
  const chain = value.toLowerCase()
  if (CHAIN_ID && CHAIN_ID !== chain)
    throw Error('The Home network changed. Reopen Coinopoly.')
  CHAIN_ID = chain
  return chain
}

// These are optional work modes, independent of which chain serves the app.
// Synthetic work is for isolated PsiDE labs only, never a public installation.
export const TEST_NETWORK = false
export const NATIVE_POWER = false

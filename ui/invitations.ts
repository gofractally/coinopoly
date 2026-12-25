// Home owns the authenticated account and connection. A standalone page
// cannot turn an arbitrary postMessage sender into an invitation source.
import { dock } from '@psibase/common-lib'

if (dock?.peer) {
  Object.defineProperty(window, 'cryptopolyDock', { value: dock })
}

// The standalone practice bundle imports the game without this Home adapter.
import { registerHomeAI } from '../src/home-ai.js'
import { clientPlugin } from '@psibase/common-lib'

type Terms = {
  network: string
  accounts: string[]
  token: number
  ante: string
  keys: string[]
  commitments: string[]
  nonce: string
}
type Proof = {
  session: string
  sequence: number
  hash: string
  balances: number[]
  final: boolean
  signatures: string[]
}
type Request<T> = { args: T; result: string }
type Methods = {
  ai_status: Request<Record<string, never>>
  ai_models: Request<Record<string, never>>
  ai_move: Request<{ provider: string; model: string; connection: string; actor: number; board: string }>
  ai_banter: Request<{ provider: string; model: string; connection: string; actor: number; nickname: string; position: number; text: string }>
  ai_poll: Request<{ id: string }>
  ai_cancel: { args: { id: string }; result: void }
  inspect: { args: { session: string }; result: string[] }
  join: Request<Terms>
  submit: Request<Omit<Proof, 'final'> & { closing: boolean }>
} & Record<
  'respond' | 'finalize' | 'cancel' | 'claim',
  Request<{ session: string }>
>

const plugin = clientPlugin<Methods, Record<string, never>>()
registerHomeAI(plugin)
const bridge = {
  async info(session = '') {
    const [user, account, data] = await plugin.call('inspect', { session })
    if (!user || account === '0') throw Error('Choose a PsiDE test account.')
    return { ...JSON.parse(data), user, account }
  },
  join: (terms: Terms) => plugin.call('join', terms),
  submit: ({ final, ...p }: Proof) =>
    plugin.call('submit', { ...p, closing: final }),
  respond: (session: string) => plugin.call('respond', { session }),
  finalize: (session: string) => plugin.call('finalize', { session }),
  cancel: (session: string) => plugin.call('cancel', { session }),
  claim: (session: string) => plugin.call('claim', { session }),
}
Object.defineProperty(window, 'cryptopolyEscrow', {
  value: Object.freeze(bridge),
})

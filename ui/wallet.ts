// The standalone practice bundle imports the game without this Home adapter.
import { CHAIN_ID, bindNetwork } from '../src/network.js'
import { registerHomeAI } from '../src/home-ai.js'
import { chatSync } from '../src/chat-sync.js'
import { clientPlugin } from '@psibase/common-lib'
import { lobbyQuery } from './generated/lobby.pql'
import { roomQuery } from './generated/room.pql'
import { checkedIdentity, tokenId, walletToken } from '../src/accounts.js'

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
type Completion = Pick<Proof, 'session' | 'hash' | 'balances' | 'signatures'> & {
  rolls: string[]
  windows: number[]
  nonces: string[]
}
type Share = {
  session: string
  index: number
  hash: string
  window: number
  nonce: string
}
type MiningWindow = { window: number; seed: string; difficulty: number; program: string; token: number; app: string; target: number }
type Ranking = { account: string; user: string; units: string; games: number; net: string }
type Rankings = { rows: Ranking[]; next: string; me: Ranking | null }
type ProofShare = { index: number; hash: string; window: number; nonce: string; weight: string }
type Settlement = { shares: ProofShare[]; winners: string[]; rounds: number | null; power: boolean | null; eligible: boolean | null; started: number | null; session: string; token: number; ante: string; accounts: string[]; keys: string[]; commitments: string[]; nonce: string; status: string; joined: number; responded: number; claimed: number; deadline: number; sequence: number; hash: string; balances: number[]; payouts: string[] }
type Snapshot = { network: string; sandbox: boolean; now: number; room: Settlement | null }
type SeatListing = { id: string; seats: number; token: number; ante: string; accounts: string[]; remaining: number; status: string; session: string; confirmed: number; claimed: number }
type LobbyPage = { games: {host: string; code: string; seats: number; expiresIn: number}[]; stakes: SeatListing[]; myStakes: SeatListing[] }
type Request<T, R = string> = { args: T; result: R }
type TableLine = { session: Uint8Array; seat: number; nonce: Uint8Array; text: string }
type ReceivedLine = TableLine & { author: string; signature: Uint8Array }
type Methods = {
  network: Request<Record<string, never>>
  pictures: { args: { accounts: string[]; size: number }; result: string[] }
  rings: { args: { accounts: string[]; size: number }; result: { svg: string; inside: number }[] }
  lobby: Request<Record<string, never>, LobbyPage>
  stake: Request<{ id: string }, SeatListing | null>
  stake_seat: Request<{ id: string; seats: number; token: number; ante: string; create: boolean }>
  activate: Request<Terms & { id: string }>
  refund_seat: Request<{ id: string }>
  post_lobby: Request<{ text: string }>
  sign_table_chat: { args: TableLine; result: Uint8Array }
  verify_table_chat: { args: ReceivedLine; result: Uint8Array }
  report_room_post: { args: {room: string; target: string; author: string}; result: boolean }
  report_live_message: { args: {author: string; text: string; proof: Uint8Array}; result: boolean }
  list_game: Request<{ code: string; seats: number }>
  settings_allowed: { args: { user: string }; result: boolean }
  settings_request: { args: { user: string }; result: boolean }
  settings_read: { args: { user: string }; result: { id: string; bytes: string } | null }
  settings_write: { args: { user: string; bytes: string; was: string | null }; result: boolean }
  ai_status: Request<Record<string, never>>
  ai_models: Request<Record<string, never>>
  ai_submit: Request<{ connection: string; model: string; prompt: string }>
  ai_move: Request<{ provider: string; model: string; connection: string; actor: number; board: string }>
  ai_banter: Request<{ provider: string; model: string; connection: string; actor: number; nickname: string; position: number; text: string }>
  ai_review: Request<{ provider: string; model: string; connection: string; text: string; policy: string }>
  ai_poll: Request<{ id: string }>
  ai_cancel: { args: { id: string }; result: void }
  inspect: Request<{ session: string }, { user: string; account: string; info: Snapshot }>
  resolve: { args: { user: string }; result: string[] }
  add_contact: { args: { user: string; account: string }; result: boolean }
  pick_contact: { args: Record<string, never>; result: string }
  oply: { args: Record<string, never>; result: string[] }
  oply_inbox: { args: Record<string, never>; result: string }
  accept_oply: Request<Record<string, never>>
  collect_oply: Request<Record<string, never>>
  send_oply: Request<{ user: string; amount: string }>
  leaderboard: Request<{ after: string; first: number }, Rankings>
  token: { args: { id: number }; result: string[] }
  tokens: { args: Record<string, never>; result: string[][] }
  read_wallet: { args: Record<string, never>; result: boolean }
  work_round: Request<{ window: number }, MiningWindow | null>
  prove: Request<Share>
  award: Request<{ session: string; window: number }>
  enroll: Request<Terms & { rounds: number }>
  attest: Request<Completion>
  join: Request<Terms>
  submit: Request<Omit<Proof, 'final'> & { closing: boolean }>
  confirm: Request<Pick<Proof, 'session' | 'sequence' | 'hash'>>
} & Record<'respond' | 'finalize' | 'cancel' | 'claim', Request<{ session: string }>>

const plugin = clientPlugin<Methods, Record<string, never>>()
registerHomeAI(plugin)
const connect = async () => bindNetwork(await plugin.call('network', {}))
void chatSync.attach(plugin, connect)
// The disposable PsiDE preview has no persistent Files or session events.
if (!chatSync.managed) void connect().catch(() => {})
// Catch up on another device's edits when returning to Home. Re-reading
// a matching document never schedules a write or requests a new grant.
if (chatSync.managed) {
  const refresh = () => {
    if (!document.hidden && navigator.onLine) void chatSync.refresh()
  }
  window.addEventListener('online', refresh)
  window.addEventListener('focus', refresh)
  document.addEventListener('visibilitychange', refresh)
  window.setInterval(refresh, 60_000)
}
const bridge = {
  pictures: (accounts: string[], size: number) => plugin.call('pictures', { accounts, size }),
  rings: (accounts: string[], size: number) => plugin.call('rings', { accounts, size }),
  async lobby() {
    return plugin.call('lobby', {})
  },
  async stake(id: string) {
    return plugin.call('stake', { id })
  },
  stakeSeat: (id: string, seats: number, token: number, ante: string, create: boolean) =>
    plugin.call('stake_seat', { id, seats, token: tokenId(token), ante, create }),
  activate: (id: string, terms: Terms) => plugin.call('activate', { ...terms, id }),
  refundSeat: (id: string) => plugin.call('refund_seat', { id }),
  postLobby: (text: string, account: string) => plugin.callAs(account, 'post_lobby', { text }),
  signTableChat: (line: TableLine, me: string) => plugin.callAs(me, 'sign_table_chat', line),
  verifyTableChat: (line: ReceivedLine, me: string) => plugin.callAs(me, 'verify_table_chat', line),
  reportRoomPost: (target: string, author: string, me: string) =>
    plugin.callAs(me, 'report_room_post', { room: 'lobby', target, author }),
  reportLiveMessage: (author: string, text: string, proof: Uint8Array, me: string) =>
    plugin.callAs(me, 'report_live_message', { author, text, proof }),
  listGame: (code: string, seats: number) => plugin.call('list_game', { code, seats }),
  watchLobby(onUpdate: (snapshot: unknown, followed: boolean) => void, onEnd: (error?: string) => void) {
    return plugin.live(lobbyQuery.request(), item => {
      try {
        const result = lobbyQuery.read(item.answer)
        if (result.kind !== 'data' || !result.data || result.errors.length)
          throw Error('The public lobby needs a fresh snapshot.')
        onUpdate(result.data.lobby, item.followed)
      } catch (error) {
        onEnd(String(error))
      }
    }, onEnd)
  },
  watchRoom(onUpdate: (messages: unknown, followed: boolean) => void, onEnd: (error?: string) => void) {
    return plugin.live(roomQuery.request(), item => {
      try {
        const result = roomQuery.read(item.answer)
        if (result.kind !== 'data' || !result.data || result.errors.length)
          throw Error('Could not open lobby chat.')
        onUpdate(result.data.roomMessages, item.followed)
      } catch (error) {
        onEnd(String(error))
      }
    }, onEnd)
  },
  async resolve(user: string) {
    const [name, account] = await plugin.call('resolve', { user })
    if (name !== user) throw Error('The registered account has changed.')
    return checkedIdentity(name, account)
  },
  addContact: ({ user, account }: { user: string; account: string }) =>
    plugin.call('add_contact', checkedIdentity(user, account)),
  pickContact: () => plugin.call('pick_contact', {}),
  readWallet: () => plugin.call('read_wallet', {}),
  async oply() {
    const row = await plugin.call('oply', {})
    return row.length ? walletToken(row) : null
  },
  acceptOply: () => plugin.call('accept_oply', {}),
  oplyInbox: () => plugin.call('oply_inbox', {}),
  collectOply: () => plugin.call('collect_oply', {}),
  sendOply: (user: string, amount: string) => plugin.call('send_oply', { user, amount }),
  async leaderboard(after = '', first = 25) {
    return plugin.call('leaderboard', { after, first })
  },
  async token(id: number) {
    return walletToken(await plugin.call('token', { id: tokenId(id) }), id)
  },
  async tokens() {
    return (await plugin.call('tokens', {})).map((row) => walletToken(row))
  },
  async info(session = '') {
    if (!CHAIN_ID) await connect()
    const { user, account, info } = await plugin.call('inspect', { session })
    if (!user || account === '0') throw Error('Choose a Home account.')
    if (info.network !== CHAIN_ID) throw Error('The Home network changed. Reopen Coinopoly.')
    return { ...info, user, account }
  },
  async workRound(window = 0) {
    return plugin.call('work_round', { window })
  },
  prove: (share: Share) => plugin.call('prove', share),
  award: (session: string, window: number) => plugin.call('award', { session, window }),
  enroll: (terms: Terms, rounds: number) => plugin.call('enroll', { ...terms, rounds }),
  attest: (cert: Completion) => plugin.call('attest', cert),
  join: (terms: Terms) => plugin.call('join', terms),
  submit: ({ final, ...p }: Proof) => plugin.call('submit', { ...p, closing: final }),
  respond: (session: string) => plugin.call('respond', { session }),
  confirm: (session: string, sequence: number, hash: string) =>
    plugin.call('confirm', { session, sequence, hash }),
  finalize: (session: string) => plugin.call('finalize', { session }),
  cancel: (session: string) => plugin.call('cancel', { session }),
  claim: (session: string) => plugin.call('claim', { session }),
}
Object.defineProperty(window, 'cryptopolyEscrow', {
  // An existing WebRTC channel can outlive the node connection. Let Vault
  // decide if signed table text can use cached public keys. Transactions,
  // new invitations and reports still require connectivity. Cold offline
  // frames omit this adapter entirely.
  value: Object.freeze(
    Object.fromEntries(
      Object.entries(bridge).map(([name, fn]) => [
        name,
        (...args: unknown[]) =>
          navigator.onLine === false && name !== 'signTableChat' && name !== 'verifyTableChat'
            ? Promise.reject(Error('Reconnect to Home to use your account.'))
            : Reflect.apply(fn, bridge, args),
      ]),
    ),
  ),
})

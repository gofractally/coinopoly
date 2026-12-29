// The chain assigns seats in payment order. Local storage only remembers IDs.
// A listing or a pasted ID cannot authorize a payment or activate a table.
import { CHAIN_ID, TEST_NETWORK } from './network.js'
import { validAccount } from './invitations.js'
import { random } from './receipts.js'
import { agreeOply } from './oply-terms.js'
import { isOply, exactUnits, formatUnits, assetOptions, label } from './rooms.js'
import { tokenId } from './accounts.js'
import { icon } from './icons.js'

const idPattern = /^[0-9a-f]{64}$/
const maxAnte = BigInt(Math.floor(Number.MAX_SAFE_INTEGER / 4))
const live = ['open','full']
const statuses = [...live,'cancelled','expired','active']
const left = row => Math.max(0, Math.ceil((row.until - Date.now()) / 1000))
const time = n => Math.floor(n / 60) + ':' + String(n % 60).padStart(2,'0')
const terms = row => [row.id,row.token,row.ante,row.seats,...row.accounts].join('|')

export function checkedStake(row) {
  if (!row || typeof row.id!=='string' || !idPattern.test(row.id) || ![2,3,4].includes(row.seats) ||
      typeof row.ante!=='string' || !/^[1-9][0-9]{0,15}$/.test(row.ante) || BigInt(row.ante) > maxAnte ||
      !Array.isArray(row.accounts) || !row.accounts.length || row.accounts.length > row.seats ||
      row.accounts.some(a => !validAccount(a)) || new Set(row.accounts).size !== row.accounts.length ||
      !statuses.includes(row.status) || !Number.isInteger(row.remaining) || row.remaining < 0 ||
      ![row.confirmed,row.claimed].every(n => Number.isInteger(n) && n >= 0 && n < (1 << row.seats)) ||
      (row.status === 'open' && row.accounts.length === row.seats) ||
      (['full','active'].includes(row.status) && row.accounts.length !== row.seats) ||
      (row.status === 'active' && (typeof row.session!=='string' || !idPattern.test(row.session)))) throw Error('Unreadable funded table.')
  const seconds = Math.min(row.remaining, row.status === 'full' ? 300 : 3600)
  return {...row, token:tokenId(row.token), ante:String(row.ante), until:Date.now() + seconds * 1000}
}

export function seatState(row, me) {
  const seat = row.accounts.indexOf(me)
  const paid = seat >= 0
  const expired = live.includes(row.status) && !left(row)
  const status = expired ? 'expired' : row.status
  const claimed = paid && !!(row.claimed & (1 << seat))
  return {seat, paid, status, claimed,
    join: !paid && status === 'open',
    refund: paid && !claimed && ['open','cancelled','expired'].includes(status),
    connect: seat === 0 && status === 'full' && !row.confirmed}
}

const rules = '<div class="ante-rules"><b>How the pot pays out</b>' +
  '<small>Eligible players split the pot in proportion to their final signed cash. Only cash counts at an early exit. If all eligible cash is zero, the split is equal.</small>' +
  '<small>Example · 2 PSI pot, final cash of 1,200 and 800. The payouts are 1.2 and 0.8 PSI.</small>' +
  '<small>Confirm the current claim within five minutes or forfeit your share. A newer claim resets confirmations. Save your signed game.</small>' +
  '<small>Seats go in payment order. A withdrawal before the table fills cancels it. Reclaim your ante if cancelled, unfilled after 1 hour or unconfirmed 5 minutes after filling.</small>' +
  '<small>'+(TEST_NETWORK?'Test network. ':'')+'Wallet asks before payment. Seats and deposits are public.</small></div>'

export function anteLobby({root, me, wallet, html, available, canSeat, write, read, connectStake, recoverStake}) {
  const key = () => CHAIN_ID && 'cryptopoly.antes.v1.' + CHAIN_ID + '.' + me
  const $ = selector => root.querySelector(selector)
  const valid = () => root.isConnected && available()
  const ids = new Set(), rows = new Map(), assets = new Map(), loading = new Set()
  let selected = '', screen = 'browse', busy = false, lookup = false, asset, request = 0, revision = 0
  const button = (action, text, disabled=false, id='') =>
    '<button type="button" data-ante="'+action+'"'+(id?' data-id="'+id+'"':'')+(disabled?' disabled':'')+'>'+text+'</button>'
  const notice = text => { if (root.isConnected) $('#ante-notice').textContent=text }
  const title = text => '<div class="hall-row"><h3>'+text+'</h3>'+button('back','Back')+'</div>'
  const price = (row,t,count=1) => t ? html(formatUnits(BigInt(row.ante)*BigInt(count),t.precision)+' '+t.symbol) : '…'
  const issuer = t => html(label(t))+' · Issuer @'+html(t.issuer)
  const timer = row => '<time data-ante-until="'+row.until+'">'+time(left(row))+'</time>'
  const holder = row => '@'+html(row.accounts[0])
  const header = (row,t) => '<div class="ante-facts"><span>Per seat<b>'+price(row,t)+'</b></span><span>Full pot<b>'+price(row,t,row.seats)+'</b></span><span>Seats<b>'+row.accounts.length+' / '+row.seats+'</b></span></div>'
  const limit = 32
  try {
    const saved = JSON.parse((key() && localStorage.getItem(key())) || '[]')
    if (Array.isArray(saved)) for (const id of saved.slice(-limit)) if (typeof id==='string' && idPattern.test(id)) ids.add(id)
  } catch { /* The account query also finds paid seats. */ }
  function remember(id, keep=true) {
    if (ids.has(id) === keep) return
    if (keep) ids.add(id)
    else ids.delete(id)
    try { if (key()) localStorage.setItem(key(), JSON.stringify([...ids].slice(-limit))) } catch {}
  }
  function put(row) {
    const seat = seatState(row,me)
    if (seat.paid) remember(row.id,!seat.claimed)
    rows.set(row.id,row)
  }
  async function fresh(id) {
    if (!valid() || !idPattern.test(id)) throw Error('Enter the full table ID on this network.')
    const raw = await wallet.stake(id)
    if (!valid()) throw Error('Return to your account in Home.')
    if (!raw || raw.id!==id) throw Error('Table not found. Check the ID or refresh after the next block.')
    return checkedStake(raw)
  }
  async function loadAsset(id) {
    if (assets.has(id) || loading.has(id)) return
    loading.add(id)
    try {
      const t = await wallet.token(id)
      if (t?.id !== id) throw Error()
      assets.set(id,t)
    } catch { assets.set(id,null) }
    finally { loading.delete(id) }
    if (valid()) render()
  }
  function item(row) {
    const seat = seatState(row,me)
    const t = assets.get(row.token)
    if (t === undefined) void loadAsset(row.token)
    const desc = seat.paid ? ({open:'Waiting for players',full:seat.connect?'Ready to connect':'Confirming seats',active:'Game started',expired:'Refund available',cancelled:'Refund available'})[seat.status] : holder(row)
    return '<div class="ante-game"><div><b>'+price(row,t)+' <span>· #'+row.token+'</span></b>'+
      '<small>'+desc+' · '+row.accounts.length+'/'+row.seats+(live.includes(seat.status)?' · '+timer(row):'')+'</small>'+
      '</div>'+button('view',seat.paid?'View':'Review',false,row.id)+'</div>'
  }
  function browse() {
    const mine=[], open=[]
    for (const row of rows.values()) {
      const seat=seatState(row,me)
      if (seat.paid && !seat.claimed) mine.push(row)
      else if (seat.join) open.push(row)
    }
    const group = (text,list) => list.length ? '<div class="ante-group"><small>'+text+'</small>'+list.map(item).join('')+'</div>' : ''
    return '<div class="hall-row"><h3>'+icon('wallet',17)+' Funded games <em>'+open.length+'</em></h3>'+button('create','Host game')+'</div>'+
      '<div class="ante-list">'+group('Your paid tables',mine)+group('Open seats · Ante per player',open)+'</div>'+
      (open.length?'':'<small>No open seats. Host a table for 2–4 players. The first to pay get the seats.</small>')+
      button('find','Find table by ID')
  }
  function detail(row) {
    const seat = seatState(row,me)
    const t = assets.get(row.token)
    if (t === undefined) void loadAsset(row.token)
    const confirmed = row.accounts.filter((_,i)=>row.confirmed & (1<<i)).length
    const roster = row.accounts.map((name,i)=>'<span>'+ (row.confirmed & (1<<i)?'✓ ':'')+'@'+html(name)+(name===me?' · You':'')+'</span>').join('')
    let action = '', state = ''
    if (seat.status === 'open') {
      state='Open for '+timer(row)+'. '+(seat.paid?'Keep this lobby open while others pay.':'Your seat is reserved when payment succeeds.')
      if (seat.join) action=button('join','Pay '+price(row,t)+' to join',!t?.eligible || !canSeat(),row.id)
    } else if (seat.status === 'full') {
      state='Full · '+timer(row)+' to activate. '+
        (confirmed ? (row.seats-confirmed)+(row.seats-confirmed===1?' confirmation pending. ':' confirmations pending. ') : '')+
        (seat.connect?'Connect the paid players in order. ': (row.confirmed & (1<<seat.seat))?'You confirmed. Wait here. ':'Stay here to review the invitation from '+holder(row)+'. ')+
        'Each player confirms the roster using the existing deposit. No second payment.'
      if (seat.connect) action=button('connect','Connect players',!t || !canSeat(),row.id)
    } else if (seat.status === 'active') {
      state='Activated. Open the signed session to play or review settlement.'
      if (seat.paid) action=button('resume','Open session',false,row.id)
    } else state=seat.status==='cancelled'?'Table cancelled.':'Table expired.'
    if (seat.claimed) state='Your refund has been claimed.'
    if (seat.refund) {
      if (seat.status==='open') state+=' Withdrawing cancels this table for everyone.'
      action=button('refund',seat.status==='open'?'Cancel & refund my ante':'Refund my ante',false,row.id)
    }
    return title('Table · '+holder(row))+header(row,t)+
      '<small>'+(t?issuer(t):'Token #'+row.token+(t===null?' unavailable. Refresh to retry.':''))+'</small>'+
      '<div class="ante-roster">'+roster+'</div><div class="ante-status">'+state+'</div>'+
      (seat.join ? rules : '<details><summary>Rules & refunds</summary>'+rules+'</details>')+
      (seat.join || seat.connect ? (!canSeat()?'<small>Close your current room or request first.</small>':'') : '')+
      action+'<details><summary>Table ID</summary><code>'+row.id+'</code></details>'
  }
  function render() {
    if (!root.isConnected || busy || screen==='create' || screen==='find') return
    const content=$('#ante-content')
    const row=rows.get(selected)
    const markup=row ? detail(row) : browse()
    if (markup===content.lastMarkup) return
    const pos=$('.ante-list')?.scrollTop
    content.innerHTML=markup
    content.lastMarkup=markup
    if(pos && $('.ante-list')) $('.ante-list').scrollTop=pos
  }
  function form() {
    screen='create'
    asset=null
    $('#ante-content').innerHTML=title('Host a funded game')+
      '<div class="ante-fields"><label>Token<select id="ante-token" disabled><option>Loading…</option></select></label>'+
      '<label>Seats<select id="ante-seats"><option>2</option><option>3</option><option>4</option></select></label>'+
      '<label id="ante-other" hidden>Token ID<input id="ante-id" inputmode="numeric" autocomplete="off" maxlength="10"></label>'+
      '<label>Ante per player<input id="ante-amount" value="1" inputmode="decimal" maxlength="26" autocomplete="off"></label></div>'+
      '<small id="ante-token-info"></small><div id="ante-quote"></div>'+rules+
      button('post','Review in Wallet',true)
    void assetOptions($('#ante-token'),'1')
  }
  function draft() {
    if(!asset?.eligible) throw Error('Choose an eligible token.')
    return {id: '', seats:Number($('#ante-seats').value), token:asset.id, ante:String(exactUnits($('#ante-amount').value,asset.precision)),accounts:[]}
  }
  function preview() {
    if(screen!=='create') return
    const post=$('[data-ante=post]')
    post.disabled=true
    try {
      const row=draft()
      $('#ante-quote').innerHTML='<span>Full pot</span><b>'+price(row,asset,row.seats)+'</b>'
      post.innerHTML='Pay '+price(row,asset)+' &amp; post'
      post.disabled=busy || !canSeat()
    } catch (e) {
      $('#ante-quote').textContent=asset?.eligible?e.message:''
      post.textContent='Review in Wallet'
    }
  }
  async function choose() {
    const marker=++request
    asset=null
    preview()
    const select=$('#ante-token'), manual=select.value==='custom'
    $('#ante-other').hidden=!manual
    const hint=$('#ante-token-info')
    hint.textContent='Looking up token…'
    try {
      const token=tokenId(Number(manual?$('#ante-id').value:select.value))
      const t=await wallet.token(token)
      if(marker!==request || !hint.isConnected || !valid())return
      if(t?.id!==token || !t.eligible) throw Error(t?.reason || 'Ineligible token.')
      assets.set(token,t)
      asset=t
      hint.textContent=label(t)+' · Issuer @'+t.issuer+(t.balance==null?'':' · Balance '+t.balance)
    } catch (e) { if(marker===request)hint.textContent=e.message }
    preview()
  }

  function show(id='') {
    request++
    selected=id
    screen='browse'
    $('#ante-content').lastMarkup=null
    render()
  }
  async function pay(action,id) {
    const create=action==='post', refund=action==='refund'
    const original=create?{...draft(),id:random()}:rows.get(id)
    const token=create?asset:assets.get(original.token)
    if(!refund && (!token?.eligible || !canSeat())) throw Error('Finish your current table or check the token.')
    busy=true
    $('#ante-content').inert=true
    notice('Review the request in Wallet.')
    try {
      await write(async()=>{
        if (!refund && isOply(token)) await agreeOply('Continue to review your game deposit.', wallet)
        const row=create?original:await fresh(id)
        if(!create) {
          put(row)
          if(terms(row)!==terms(original)) throw Error('The roster changed. Please review the table again.')
          const seat=seatState(row,me)
          if(refund?!seat.refund:!seat.join) throw Error('The seat is no longer available for this action.')
        }
        if(!valid()) throw Error('Reopen this table in Home.')
        if(refund) return wallet.refundSeat(row.id)
        if(!canSeat()) throw Error('Finish your current table first.')
        return wallet.stakeSeat(row.id,row.seats,row.token,row.ante,create)
      })
      remember(original.id,!refund)
      if(!valid()) return
      if(refund) {
        rows.delete(id)
        show()
        notice('Refund submitted. Check Wallet for receipt.')
      } else {
        show(original.id)
        notice('Payment submitted. Updating your table…')
        try {
          const row=await fresh(original.id)
          put(row)
          if(seatState(row,me).paid) notice('Your seat is paid.')
        } catch { notice('Payment submitted. Refresh the lobby to confirm your seat.') }
      }
    } finally {
      busy=false
      $('#ante-content').inert=false
      if(screen==='create') preview()
      else render()
    }
  }
  async function act(control) {
    const {ante:action,id}=control.dataset
    if(!valid()) throw Error('Open the lobby in Home while connected.')
    if(action==='back')return show()
    if(action==='create') {
      if(!canSeat())throw Error('Finish your game, close your room or withdraw your seat request first.')
      return form()
    }
    if(action==='find') {
      screen='find'
      $('#ante-content').innerHTML=title('Find a paid table')+
        '<label>Table ID<input id="ante-recover" maxlength="64" autocomplete="off" spellcheck="false" placeholder="Paste the full table ID"></label>'+button('lookup','Find table')
      return
    }
    if(action==='lookup') {
      const row=await fresh($('#ante-recover').value.trim())
      if(!row.accounts.includes(me))throw Error('You have no paid seat at this table.')
      put(row)
      return show(row.id)
    }
    const row=rows.get(id)
    if(action==='view' && row)return show(id)
    if(action==='post'||action==='join'||action==='refund')return pay(action,id)
    if(!row)return
    const latest=await fresh(id)
    put(latest)
    render()
    if(terms(row)!==terms(latest))throw Error('The roster changed. Review the current players.')
    const seat=seatState(latest,me)
    if(action==='resume' && seat.paid && seat.status==='active')return recoverStake(latest.session)
    if(action==='connect' && seat.connect && canSeat()) return connectStake(latest,assets.get(latest.token))
    throw Error('This table is no longer ready. Review its status.')
  }
  root.innerHTML='<div id="ante-content"></div><div id="ante-notice" role="status"></div>'
  root.addEventListener('click',async event=>{
    const control=event.target.closest('[data-ante]')
    if(!control || control.disabled || busy || lookup)return
    lookup=true
    notice('')
    try {await act(control)} catch(e) {notice(e.message)}
    finally {lookup=false}
  })
  root.addEventListener('input',e=>{
    if(e.target.id==='ante-id')void choose()
    if(e.target.id==='ante-amount')preview()
  })
  root.addEventListener('change',e=>{
    if(e.target.id==='ante-token') void choose()
    if(e.target.id==='ante-seats')preview()
  })
  const checked=new Set()
  function snapshot(data) {
    if(!valid())return
    revision++
    const incoming=new Set()
    for(const item of [...(data.stakes || []),...(data.myStakes || [])]) {
      try {
        const row=checkedStake(item)
        put(row)
        incoming.add(row.id)
      } catch { /* An invalid row must not become a payment control. */ }
    }
    for(const [id,row] of rows) {
      if(!incoming.has(id) && !row.accounts.includes(me))rows.delete(id)
    }
    // A public list is bounded. Recover own older payments by ID, once per open.
    for(const id of ids) {
      if(incoming.has(id) || checked.has(id))continue
      checked.add(id)
      const start=revision
      void fresh(id).then(row=>{
        if(!valid() || (!row.accounts.includes(me)) || (revision!==start && rows.has(id)))return
        put(row)
        render()
      }).catch(()=>checked.delete(id))
    }
    render()
  }
  function tick() {
    if(!valid() || busy)return
    for(const el of root.querySelectorAll('[data-ante-until]')) {
      const n=left({until:Number(el.dataset.anteUntil)})
      if(!n){render();void read();break}
      el.textContent=time(n)
    }
  }
  render()
  return {snapshot,tick,busy:()=>busy}
}

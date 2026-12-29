import {messageActions} from './message-actions.js'
import {chatSync} from './chat-sync.js'
import {chatBlocks} from './chat-blocks.js'
import {moderatedIncoming} from './chat-moderation.js'
import {chatGuard, unavailable, limited} from './chat-guard.js'
import {validAccount} from './invitations.js'
import {random} from './receipts.js'
import {anteLobby} from './ante-lobby.js'

// A room reference addresses the host. It confers no authority to play,
// transfer funds, auto-join or choose a network.
const listingSeconds=60*60
const privateRoomSeconds=5*60
const codePattern=/^[0-9a-f]{12}$/
export function roomRef(value,home) {
  let raw=String(value).trim()
  if (raw.startsWith(home+'#invite=')) raw=raw.slice(home.length+8)
  const match=/^([a-z0-9-]{1,24})\.([0-9a-f]{12})$/.exec(raw)
  if (!match || !validAccount(match[1])) throw Error('Paste a code such as alice.0123456789ab or a link from this network.')
  return {host:match[1],code:match[2],ref:raw}
}
const remaining=until=>Math.max(0,Math.ceil((until-Date.now())/1000))
const time=seconds=>Math.floor(seconds/60)+'m '+String(seconds%60).padStart(2,'0')+'s'

// Refresh even in an empty lobby. Reading settings and checking messages
// are separate from the subscription to the public feed.
export function lobbyReview(guard,phase) {
  if(phase==='network')return {paused:true,label:'Reconnecting to your account…'}
  if(guard.suspended)return {paused:true,label:phase==='loading'?'Loading chat settings…':'Chat paused. Couldn’t open your chat settings.'}
  return {paused:guard.failed,label:guard.status}
}

export function publicLobby({inbox,wallet,html,modal,notify,play,canPlay,accountChanged,manual,connectStake,recoverStake}) {
  const me=inbox?.account
  const home=/^oply\./.test(location.host)
    ? location.protocol+'//home.'+location.host.slice(location.host.indexOf('.')+1)+'/@oply/'
    : location.origin+location.pathname
  let table,root,timer,stop,following=false,loading=false,writing=false,pending,lastRead=0,stakes
  let offGuard,offSync,offBlocks,lines=[],checking=false,room
  let games=[],source='',waitingUntil=0,waitingFor=''
  const requests=new Map(), selected=new Set()
  const $=selector=>root?.querySelector(selector)
  const active=()=>root?.isConnected
  const current=()=>me && window.cryptopolyDock?.account===me
  const publicOK=()=>current() && wallet?.lobby && navigator.onLine
  const ownRef=()=>me+'.'+table.code
  const link=()=>home+'#invite='+ownRef()
  const pwaLink=()=> 'web+psibase://oply/invite/'+ownRef()+'?network='+encodeURIComponent(new URL(home).host)
  const button=(action,label,disabled=false)=>'<button type="button" data-hall="'+action+'"'+(disabled?' disabled':'')+'>'+label+'</button>'
  const status=text=>{ if(active()) $('#room-notice').textContent=text }
  const copy=async text=>{
    try { await navigator.clipboard.writeText(text); status('Copied to clipboard.') }
    catch {
      const field=$('#room-copy')
      field.hidden=false
      field.value=text
      field.select()
      status('Select and copy this text.')
    }
  }
  function updateReview(){
    if(!active())return
    const {paused,label}=lobbyReview(chatGuard,chatSync.status.phase)
    $('#hall-review').textContent=label
    $('[data-hall=post]').disabled=checking || writing || paused || !room?.ready || !publicOK()
  }
  function dispose() {
    offGuard?.()
    offSync?.()
    checking=false
    offBlocks?.()
    closeRoom()
    window.removeEventListener('online',connectRoom)
    window.removeEventListener('offline',connectRoom)
    clearInterval(timer)
    timer=undefined
    stop?.()
    stop=undefined
    stakes=undefined
    following=false
    root=null
  }
  function release(){
    table=null
    requests.clear()
    selected.clear()
    accountChanged(0)
  }
  function updateRequests() {
    for(const [user,until] of requests) {
      if(remaining(until)) continue
      requests.delete(user)
      selected.delete(user)
    }
    accountChanged(requests.size)
    if(!active() || !table) return
    const node=$('#room-guests')
    if(!node) return
    const people=Array.from(requests.keys()).map(user=>'<label><input type="checkbox" value="'+html(user)+'" '+
      (selected.has(user)?'checked':'')+'><b>@'+html(user)+(chatBlocks.blocked('@'+user)?' · Blocked':'')+'</b></label>').join('')
    const need=table.seats-1
    const content=people ? '<div class="guest-picks">'+people+'</div>'+button('start','Invite selected · '+selected.size+'/'+need,writing||selected.size!==need) :
      '<small>Waiting for seat requests…</small>'
    if(node.dataset.snapshot!==content) { node.innerHTML=content; node.dataset.snapshot=content }
  }
  function paintHost() {
    if (!active()) return
    const own=games.find(x=>x.host===me)
    const host=$('#room-host')
    if(!table) {
      host.innerHTML=own ? '<b>Listed as @'+html(me)+'</b><small>Return to this room to receive requests here.</small>'+
        button('recover','Reopen room')+button('unlist','Remove listing',writing) :
        '<div class="hall-row"><select id="room-seats" aria-label="Table seats"><option value="2">2 players</option><option value="3">3 players</option><option value="4">4 players</option></select>'+
        button('create','Create room',!canPlay()||!current())+'</div><small>Practice game · No stake. Choose who gets a seat.</small>'
      return
    }
    host.innerHTML='<div class="hall-row"><b>'+table.seats+' players · '+(table.listed?'Listed':'By link')+'</b><time id="room-expiry"></time></div>'+
      '<code id="own-room">'+html(ownRef())+'</code><div class="hall-row">'+button('share','Share invite')+button('copy','Copy code')+'</div>'+
      (typeof navigator.registerProtocolHandler==='function' && home.startsWith('https://') ?
        '<details><summary>Desktop PWA link</summary><small>For installed Home on Chrome or Edge. Use Share invite for iPhone.</small>'+button('protocol','Copy PWA link')+'</details>':'')+
      '<div id="room-guests"></div><div class="hall-row">'+
      (table.listed?'':button('list','List publicly',writing||!publicOK()))+button('close',table.listed?'Unlist & close':'Close room',writing)+'</div>'+
      '<small>Keep this app open. '+(table.listed?'Starting removes the public listing.':'Only share with players you want to hear from.')+'</small>'
    $('#room-expiry').textContent=time(remaining(table.until))
    updateRequests()
  }
  function paintJoin(){
    if(!active())return
    const preview=$('#room-preview')
    const wait=remaining(waitingUntil)
    if(wait && waitingFor) {
      preview.innerHTML='<small>Request sent to @'+html(waitingFor)+'. Wait here for an invitation.</small>'+button('withdraw','Stop waiting')
    } else if(pending) {
      preview.innerHTML='<b>Practice with @'+html(pending.host)+'</b><code>'+html(pending.ref)+'</code>'+
        '<div class="hall-row">'+button('request','Request seat',!canPlay()||!current()||!!table||pending.host===me)+button('copy-in','Copy room code')+'</div>'+
        '<small>In the installed app, open Lobby and paste this code. You review the invitation before joining.</small>'
    } else preview.replaceChildren()
  }
  function paintGames(){
    if(!active())return
    const all=games.filter(g=>g.host!==me && remaining(g.until)>0)
    $('#game-count').textContent=String(all.length)
    const target=$('#open-games')
    const content=all.map(g=>'<div class="hall-game"><div><b>@'+html(g.host)+(chatBlocks.blocked('@'+g.host)?' · Blocked':'')+'</b><small>Practice · '+g.seats+' players · <time data-until="'+g.until+'">'+time(remaining(g.until))+'</time></small></div>'+
      '<button data-hall="join" data-code="'+html(g.host+'.'+g.code)+'" '+(!canPlay()||!!table||remaining(waitingUntil)?'disabled':'')+'>Join</button></div>').join('') ||
      '<small>'+(source || 'No open games. Create a room to start one.')+'</small>'
    target.innerHTML=content
  }
  function acceptSnapshot(data){
    if(!active() || !current() || !Array.isArray(data?.games))return
    stakes?.snapshot(data)
    const prev=games.find(g=>g.host===me)?.code
    games=data.games.filter(g=>g && validAccount(g.host) && codePattern.test(g.code) && [2,3,4].includes(g.seats) && Number(g.expiresIn)>0)
      .map(g=>({...g,until:Date.now()+1000*Math.min(listingSeconds,Number(g.expiresIn))}))
    if(table?.listed) {
      const own=games.find(g=>g.host===me && g.code===table.code)
      if(own) table.until=Math.min(table.until,own.until)
    }
    source=''
    paintGames()
    if(!table && prev!==games.find(g=>g.host===me)?.code)paintHost()
  }
  // The game stream and the Chat stream have independent lifetimes. An
  // empty room has a valid first snapshot and is created only on posting.
  function closeRoom(){
    const previous=room
    room=undefined
    lines=[]
    previous?.stop?.()
  }
  function connectRoom(){
    closeRoom()
    if(!active())return
    const feed=$('#hall-feed')
    const state=$('#hall-status')
    const input=$('#hall-message')
    const notice=(label,text,retry=false)=>{
      state.textContent=label
      feed.snapshot=null
      feed.backlog=null
      feed.innerHTML='<div class="lobby-empty"><small>'+text+'</small>'+
        (retry?button('retry-chat','Try again'):'')+'</div>'
      input.disabled=true
      updateReview()
    }
    if(!current())return notice('Sign in','Sign in through Home to chat.')
    if(!navigator.onLine)return notice('Offline','Chat will reconnect when you’re online.')
    if(!wallet?.watchRoom)return notice('Unavailable','Open Coinopoly in Home to chat.')
    notice('Connecting','Loading messages…')
    const stream=room={ready:false}
    const watching=()=>room===stream && active() && current()
    const failed=()=>{
      if(!watching())return
      closeRoom()
      notice('Unavailable','Couldn’t load lobby chat.',true)
    }
    try {
      const cancel=wallet.watchRoom((messages,live)=>{
        if(!watching())return
        if(!Array.isArray(messages))return failed()
        lines=messages.slice(-64).filter(m=>m && validAccount(m.from) && validAccount(m.via) &&
          typeof m.text==='string' && m.text.length<=240 && /^\d{1,20}$/.test(m.id))
        stream.ready=true
        input.disabled=false
        state.textContent=live?'Live':'Connected'
        updateReview()
        paintFeed()
      },failed)
      if(room===stream)stream.stop=cancel
      else cancel()
    } catch { failed() }
  }
  function paintFeed(){
    if(!active() || !current())return
    const feed=$('#hall-feed')
    const version=chatGuard.version
    // Backlog should be filtered without replying to people for old posts.
    feed.backlog??=new Set(lines.map(m=>String(m.id)))
    const rowsBefore=feed.snapshot
    const snapshot={version,lines:lines.map(m=>({...m,blocked:chatBlocks.blocked('@'+m.from)}))}
    if(rowsBefore?.version!==version || rowsBefore.lines.length!==lines.length || snapshot.lines.some((row,i)=>{
      const old=rowsBefore.lines[i]
      return old.id!==row.id || old.from!==row.from || old.via!==row.via || old.text!==row.text || old.blocked!==row.blocked
    })) {
      feed.snapshot=snapshot
      const rows=lines.map(()=>''), reasons=lines.map(()=>null)
      const render=()=>{
        if(!active() || !current() || feed!==$('#hall-feed') || feed.snapshot!==snapshot || version!==chatGuard.version)return
        const follow=feed.scrollHeight-feed.scrollTop-feed.clientHeight<30
        const note=reasons.includes(unavailable)?'Unchecked messages are hidden.':reasons.find(r=>r===limited) ||
          (reasons.includes(null)?'Checking chat…':reasons.some(Boolean)?'Some messages were filtered.':'')
        feed.innerHTML=rows.join('')+(note?'<small>'+html(note)+'</small>':'') ||
          '<div class="lobby-empty"><b>Welcome to the lobby</b><small>Say hello or ask who wants to play.</small></div>'
        if(wallet.reportRoomPost)for(const line of feed.querySelectorAll('p[data-line]')){
          const m=snapshot.lines[Number(line.dataset.line)]
          if(m && m.from!==me)messageActions(line,m.from,()=>{
            if(!current() || feed.snapshot!==snapshot || !active())throw Error('Lobby changed')
            return wallet.reportRoomPost(String(m.id),m.from,me)
          },status)
        }
        if(follow)feed.scrollTop=feed.scrollHeight
      }
      for(const [i,m] of lines.entries()){
        const complete=reason=>{
          reasons[i]=reason
          if(!reason){
            const source=m.via==='oply'?'':m.via==='chat'?'Chat':'@'+m.via
            const byline=source?'<span class="hall-via"> via '+html(source)+'</span>':''
            rows[i]='<p data-line="'+i+'"><b class="'+(m.from===me?'mine':'')+'">@'+html(m.from)+'</b>'+
              byline+' <bdi>'+html(m.text)+'</bdi></p>'
          }
        }
        const key='@'+m.from
        if(m.from!==me && chatBlocks.blocked(key)){complete('blocked');continue}
        let approved=false
        void Promise.resolve(moderatedIncoming(key,m.text,{
          id:'lobby:'+m.id,
          history:m.from===me || feed.backlog.has(String(m.id)) || !/^\d{1,20}$/.test(String(m.id)),
          show:()=>{approved=true},
          warn:n=>inbox.warnChat?.(m.from,n),
          active:()=>active() && current() && feed===$('#hall-feed') && feed.snapshot===snapshot
        })).then(reason=>{
          complete(approved?'':reason || 'hidden')
          render()
        })
      }
      render()
    }
  }
  async function read(){
    if (loading || !publicOK() || !active() || document.hidden) return
    const view=root
    loading=true
    lastRead=Date.now()
    try {
      const data=await wallet.lobby()
      if(view===root) acceptSnapshot(data)
    } catch {
      if(view!==root || !active())return
      source='Public games unavailable. Use a room code.'
      paintGames()
    } finally { loading=false }
  }
  function tick(){
    if(!active())return dispose()
    if(!current() && me) {
      release()
      connectRoom()
      $('#hall-message').value=''
      status('The active account changed. Reopen Coinopoly.')
      return dispose()
    }
    stakes?.tick()
    if(table && !writing && remaining(table.until)===0){
      release()
      games=games.filter(g=>g.host!==me)
      paintHost()
      paintGames()
      status('Your room expired. Create a new one to keep playing.')
    }
    if(table && $('#room-expiry')) $('#room-expiry').textContent=time(remaining(table.until))
    if(waitingFor && remaining(waitingUntil)===0){
      waitingFor=''
      paintJoin()
      paintGames()
      status('No reply. Check the code and ask the host to keep the app open.')
    }
    for(const el of root.querySelectorAll('[data-until]')){
      const left=remaining(Number(el.dataset.until))
      if(!left) {paintGames();break}
      el.textContent=time(left)
    }
    updateRequests()
    if(!following && Date.now()-lastRead>=5000)void read()
  }
  async function write(fn,{chat=false}={}) {
    if(writing || !publicOK()) throw Error('Connect through Home to use the public lobby.')
    writing=true
    updateReview()
    status(chat?'Posting…':'Waiting for the account to approve…')
    try {
      await fn()
      status(chat?'':'Saved to the public lobby.')
    } finally { writing=false;updateReview() }
    if(!chat && active())void read()
  }
  async function unlist(){
    if(table?.listed || games.some(g=>g.host===me)){
      await write(()=>wallet.listGame('',0))
      games=games.filter(g=>g.host!==me)
    }
    release()
    paintHost()
    paintGames()
  }
  async function act(action,el){
    if(action==='open-chat')return window.cryptopolyDock.open('chat','/rooms/oply/lobby')
    if(action==='retry-chat')return connectRoom()
    if(writing)throw Error('Finish the pending lobby action first.')
    if(action==='copy-in') return copy(pending.ref)
    if(!current())throw Error('Sign in to Psibase to request a seat.')
    if(action==='post'){
      const field=$('#hall-message'), text=field.value.trim()
      if(!text || new TextEncoder().encode(text).length>240)throw Error('Write a message of up to 240 UTF-8 bytes.')
      const version=chatGuard.version, owner=root
      const stream=room
      if(!stream?.ready || checking || lobbyReview(chatGuard,chatSync.status.phase).paused)return
      checking=true
      updateReview()
      status(chatGuard.model?'Checking message…':'')
      try {
        const reason=await chatGuard.check(text,true)
        if(owner!==root || !current() || room!==stream)return
        if(version!==chatGuard.version || field.value.trim()!==text || reason===unavailable){status('');return}
        if(reason)throw Error(reason)
        await write(()=>wallet.postLobby(text,me),{chat:true})
        if(owner===root && current()){
          if(field.value.trim()===text)field.value=''
          field.focus()
        }
      } finally {
        if(owner===root){checking=false;updateReview()}
      }
      return
    }
    if(action==='refresh') return read()
    if(action==='manual')return manual()
    if(!canPlay())throw Error('Finish your current table before joining or hosting another.')
    if(table && !remaining(table.until) && !['unlist','close'].includes(action))throw Error('Room expired. Create another room.')
    if(action==='create'||action==='recover'){
      const own=action==='recover'&&games.find(g=>g.host===me && remaining(g.until))
      if(action==='recover'&&!own)throw Error('The room has expired.')
      table=own?{...own,listed:true}:{code:random().slice(0,12),seats:Number($('#room-seats').value),until:Date.now()+privateRoomSeconds*1000,listed:false}
      paintHost()
    } else if(action==='list'){
      const t=table
      await write(()=>wallet.listGame(t.code,t.seats))
      t.listed=true
      t.until=games.find(g=>g.host===me && g.code===t.code)?.until ?? Date.now()+listingSeconds*1000
      paintHost()
    } else if(action==='close'||action==='unlist') {
      await unlist()
    } else if(action==='start'){
      updateRequests()
      if(!table || selected.size!==table.seats-1 || !remaining(table.until))throw Error('Check the selected players.')
      const players=[...selected]
      await unlist()
      if(active() && canPlay())await play(players)
    } else if(action==='copy')return copy(ownRef())
    else if(action==='protocol')return copy(pwaLink())
    else if(action==='share') {
      const url=link()
      if(navigator.share) {
        try {await navigator.share({title:'Join my Coinopoly table',text:'Coinopoly · '+ownRef(),url});return}
        catch(e){if(e.name==='AbortError')return}
      }
      return copy(url)
    } else if(action==='withdraw') {
      waitingUntil=0
      waitingFor=''
      pending=null
      paintJoin()
    } else if(['request','join','code'].includes(action)){
      if(table)throw Error('Close your own room to join another.')
      if(remaining(waitingUntil))throw Error('You already requested a seat.')
      pending=roomRef(action==='code'?$('#join-code').value:action==='join'?el.dataset.code:pending.ref,home)
      if(pending.host===me)throw Error('This is your own room.')
      await inbox.requestSeat(pending.host,pending.code)
      waitingFor=pending.host
      waitingUntil=Date.now()+90000
      paintJoin()
      status('Seat requested. The host chooses who to invite.')
    }
    paintGames()
  }
  function open(){
    dispose()
    if(table && !remaining(table.until)) release()
    modal('hall','Game lobby','<div id="public-hall">'+
      '<div class="hall-grid"><div class="hall-browser"><section id="ante-hall" hidden></section>'+
      '<section><div class="hall-row"><h3>Practice games <em id="game-count">0</em></h3>'+button('refresh','Refresh')+'</div>'+
      '<div id="open-games"></div></section>'+
      '<section><h3>Join by code</h3><div class="hall-row"><input id="join-code" placeholder="Host.code or invite link" aria-label="Room code" maxlength="256" autocomplete="off" autocapitalize="off" spellcheck="false">'+button('code','Join',!current()||!canPlay())+'</div><div id="room-preview"></div></section>'+
      '<section><h3>Host a practice room</h3><div id="room-host"></div></section></div>'+
      '<section class="hall-talk"><div class="hall-row"><h3>Lobby chat</h3><small id="hall-status" role="status"></small>'+
      (window.cryptopolyDock?.open?button('open-chat','Open in Chat <span aria-hidden="true">↗</span>'):'')+'</div>'+
      '<div id="hall-feed" role="log" aria-label="Public chat" aria-live="polite"></div>'+
      '<div class="hall-row"><input id="hall-message" aria-label="Public message" placeholder="Message everyone…" maxlength="240" autocomplete="off" '+(!publicOK()?'disabled':'')+'>'+button('post','Post',!publicOK())+'</div>'+
      '<small>Public posts stay on chain. No links, ads or personal details.</small>'+
      '<div class="hall-row hall-review"><small id="hall-review" role="status"></small><button type="button" data-do="settings">Game settings</button></div></section></div>'+
      '<input hidden id="room-copy" aria-label="Copy invite" readonly><div id="room-notice" role="status"></div>'+
      button('manual','Manual connection options')+'</div>')
    root=document.getElementById('public-hall')
    if(publicOK() && wallet.stakeSeat && wallet.stake && wallet.refundSeat) {
      const panel=$('#ante-hall')
      panel.hidden=false
      stakes=anteLobby({root:panel,me,wallet,html,available:publicOK,write,read,connectStake,recoverStake,
        canSeat:()=>canPlay() && !table && !remaining(waitingUntil)})
    }
    root.addEventListener('click',async e=>{
      const b=e.target.closest('button[data-hall]')
      if(!b || b.disabled)return
      b.disabled=true
      const owner=root
      try{await act(b.dataset.hall,b)}catch(e){if(owner===root)status(e.message)}finally{
        if(owner===root){
          if(b.dataset.hall==='post')updateReview()
          else b.disabled=false
        }
      }
    })
    root.addEventListener('change',e=>{
      const field=e.target
      if(!field.closest('#room-guests') || !table)return
      if(field.checked && selected.size<table.seats-1)selected.add(field.value)
      else {selected.delete(field.value);field.checked=false}
      updateRequests()
    })
    root.addEventListener('keydown',e=>{
      if(e.key==='Enter'&&!e.isComposing){
        if(e.target.id==='hall-message')$('[data-hall=post]').click()
        if(e.target.id==='join-code')$('[data-hall=code]').click()
      }
    })
    paintHost()
    paintJoin()
    source=publicOK()?'Loading the table list…':'Sign in through Home for public games.'
    paintGames()
    // Refilter even when a quiet lobby has no new PQL snapshot.
    updateReview()
    offSync=chatSync.subscribe(updateReview)
    offGuard=chatGuard.subscribe(()=>{updateReview();if(lines.length)paintFeed()})
    offBlocks=chatBlocks.subscribe(()=>{
      if(active() && current()){paintGames();if(lines.length)paintFeed()}
    })
    timer=setInterval(tick,1000)
    window.addEventListener('online',connectRoom)
    window.addEventListener('offline',connectRoom)
    connectRoom()
    if(publicOK()) {
      void read()
      if(wallet.watchLobby) {
        const owner=root
        try {
          stop=wallet.watchLobby((data,live)=>{
            if(root===owner){following=!!live;acceptSnapshot(data)}
          },()=>{if(root===owner)following=false})
        } catch { following=false }
      }
    }
    if(pending) $('#room-preview').scrollIntoView({block:'nearest'})
  }
  function route(path) {
    const match=/^\/?(?:\?[^#]*)?#invite=([^#?&]+)$/.exec(path)
    if(!match)return
    try{pending=roomRef(match[1],home)}catch{return notify('Invalid room code.')}
    if(location.hash.startsWith('#invite='))history.replaceState(history.state,'',location.pathname+location.search)
    if (canPlay())open()
    else notify('Invite saved. Open Lobby when you finish this game.')
  }
  return {open,route,dispose,stakeBusy:()=>!!stakes?.busy(),
    expects(host){return host===waitingFor && remaining(waitingUntil)>0},
    invited(){waitingFor='';waitingUntil=0;pending=null},
    request(user,code,expires){
      if(!current() || !table || !remaining(table.until) || code!==table.code || requests.size>=12 || !canPlay())return
      requests.set(user,Math.min(table.until,expires))
      updateRequests()
      if(!active())notify('@'+user+' requests a seat. Open Lobby to review.')
    }}
}

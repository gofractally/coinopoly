import {hasHomeAI, homeModels, modelTerms} from './home-ai.js'
import {chatGuard} from './chat-guard.js'
import {applyReview, resolveReview} from './chat-model.js'
import {chatSync} from './chat-sync.js'
import {chatBlocks} from './chat-blocks.js'

// A new strike can arrive while the settings dialog is open.
chatBlocks.subscribe?.(()=>{
  const root=document.querySelector('dialog[open] #chat-safety')
  if(root?.querySelector('.chat-blocks'))blockList(root)
})

function blockList(root) {
  const list=root.querySelector('.chat-blocks')
  const entries=chatBlocks.list()
  const date=new Intl.DateTimeFormat(undefined,{dateStyle:'medium',timeStyle:'short'})
  const expanded=new Set(Array.from(list.querySelectorAll('details[open] bdi'),el=>el.textContent))
  list.replaceChildren()
  if(!entries.length) {
    list.textContent='No warnings or blocked players.'
    return
  }
  for(const {key,count,reasons,blocked} of entries) {
    const item=document.createElement('details')
    const summary=document.createElement('summary')
    const name=document.createElement('bdi')
    const status=document.createElement('strong')
    name.textContent=key
    item.open=expanded.has(key)
    status.textContent=blocked?'Blocked · 3/3':'Warning · '+count+'/3'
    status.classList.toggle('blocked',blocked)
    summary.append(name,status)
    item.append(summary)
    for(const {reason,at} of reasons) {
      const note=document.createElement('small')
      const time=document.createElement('time')
      time.textContent=Number.isFinite(new Date(at).getTime())?date.format(at):'Date unavailable'
      note.append(time,document.createTextNode(reason))
      item.append(note)
    }
    const clear=document.createElement('button')
    clear.type='button'
    clear.textContent=blocked?'Unblock':'Clear warnings'
    clear.addEventListener('click',()=>{
      chatBlocks.unblock(key)
      if(list.contains(item))blockList(root)
    })
    item.append(clear)
    list.append(item)
  }
}

// Count Unicode code points and keep an entire character at the byte limit.
function policyField(root) {
  const input=root.querySelector('textarea'), meter=root.querySelector('.policy-count')
  const encoder=new TextEncoder()
  function update() {
    let bytes=0, count=0, text=''
    for(const char of input.value.replace(/[\x00-\x08\x0b-\x1f\x7f]/g,'')) {
      const size=encoder.encode(char).length
      if(count===400 || bytes+size>1200)break
      bytes+=size
      count++
      text+=char
    }
    if(text!==input.value)input.value=text
    meter.textContent=count+'/400 characters · '+bytes+'/1,200 bytes'
    return text.trim()
  }
  input.value=chatGuard.policy || ''
  input.addEventListener('input',event=>{if(!event.isComposing)update()})
  input.addEventListener('compositionend',update)
  update()
  return update
}

// Only the currently open settings dialog owns a form. Do not retain old
// drafts or subscribe once per visit.
function refreshSettings() {
  globalThis.document?.querySelector('dialog[open] #chat-safety')?.dispatchEvent(new Event('chat-settings'))
}
chatSync.subscribe(refreshSettings)
chatGuard.subscribe(refreshSettings)

const syncInfo={
  loading:['Loading encrypted settings…'],
  network:['Waiting for Home','Retry','Check your connection. If you switched networks, reopen Coinopoly.'],
  permission:['Enable encrypted sync','Enable sync','Saving a review change asks Files for up to 128 KiB. Sync includes your model choice, extra rules, account warnings and blocks. Future changes sync automatically and may use network resources.'],
  saving:['Saving encrypted settings…'],
  synced:['Encrypted settings synced','Refresh'],
  error:['Sync incomplete','Retry','Latest changes may still be pending. Retry before switching devices.'],
  locked:['Chat paused','Retry','Could not read your encrypted settings. Retry Files access or choose local checks only to resume without the saved rules.'],
}

function showSync(root) {
  const {phase,user}=chatSync.status
  const panel=root.querySelector('.chat-sync')
  const text=syncInfo[phase]
  panel.hidden=!text
  if(!text)return
  panel.dataset.phase=phase
  panel.querySelector('strong').textContent=text[0]+(user?' · @'+user:'')
  const note=panel.querySelector('small'), action=panel.querySelector('button')
  note.hidden=!text[2]
  note.textContent=text[2] || ''
  action.hidden=!text[1]
  action.textContent=text[1] || ''
}

const same=(a,b)=>a===b || !!(a && b && a.connection===b.connection && a.identity===b.identity && a.model===b.model && a.provider===b.provider)

export function chatPreferences(root) {
  const enabled=hasHomeAI()
  root.innerHTML='<b>Chat safety</b><small>Local text checks always run. No links, ads, product pitches or personal details.</small>'+
    '<div class="chat-sync" role="status" hidden><strong></strong><button type="button"></button><small></small></div>'+
    '<div class="chat-conflict" role="alert" hidden><small>Settings changed while you were editing. Choose which version to save.</small><button type="button">Use updated settings</button><button type="button">Keep my edits</button></div>'+
    '<label>Text review<select aria-label="Text review"></select></label>'+
    '<small class="review-status" role="status"></small><button class="quiet" type="button">Share models</button>'+
    '<div class="chat-policy" hidden><label>Extra rules (optional)<textarea rows="2" placeholder="Example: Hide messages about prices outside this game." aria-describedby="chat-policy-note"></textarea></label>'+
    '<small class="policy-count"></small><small id="chat-policy-note">Rules can only tighten safety. Your provider receives the rules and each distinct message before you send or see it, including recent public posts and bot replies. Checks may cost money. Unchecked text stays hidden if review stops.</small></div>'+
    '<b class="block-title">Warnings &amp; blocked players</b>'+
    '<small>Two warnings, then a third strike automatically blocks that player’s text and voice. Voice is unfiltered. Blocks are specific to your account. Guest blocks last for this session.</small>'+
    '<div class="chat-blocks" aria-live="polite"></div>'
  blockList(root)
  const select=root.querySelector('select'), info=root.querySelector('.review-status'), button=root.querySelector('button.quiet')
  const policy=root.querySelector('.chat-policy'), input=policy.querySelector('textarea'), readPolicy=policyField(root)
  const conflict=root.querySelector('.chat-conflict'), retry=root.querySelector('.chat-sync button')
  let version,user,models=[],dirty=false,requestId=0
  const choice=()=>models[Number(select.value)-1] || null
  function explain() {
    const model=choice()
    policy.hidden=!model
    info.textContent=select.value==='paused'?'Unchecked messages stay hidden.':
      model?.unavailable?'This model is unavailable here. Share it in AI or choose another review mode. Unchecked messages stay hidden.':
      model?((chatGuard.failed && same(model,chatGuard.model)?'Review paused. Save to retry. ':'')+modelTerms(model)):
      enabled?'No text is sent for AI review.':'Open this game in Home to add a shared AI model for text review.'
  }
  function fill(current,list,paused) {
    select.replaceChildren(new Option('Local checks only',''))
    if(paused) {
      const placeholder=new Option('Chat paused','paused',false,true)
      placeholder.disabled=true
      select.prepend(placeholder)
      select.value='paused'
    }
    models=list
    models.forEach((m,i)=>select.add(new Option((m.unavailable?'Unavailable · ':'AI + local · ')+m.label,String(i+1),false,same(m,current))))
    explain()
  }
  async function read(request) {
    const id=++requestId
    button.disabled=true
    try {
      const list=await homeModels(request)
      if(!root.isConnected || id!==requestId || version!==chatGuard.version)return
      // Keep a missing model visible until the player changes their choice.
      const selected=resolveReview(choice(),list)
      const missing=selected?.unavailable?selected:resolveReview(chatGuard.model,list)
      fill(selected,missing?.unavailable?[missing,...list]:list,select.value==='paused')
      button.textContent=list.length?'Refresh shared models':'Share models'
    } catch {
      if(root.isConnected && id===requestId)info.textContent='Could not get models. Check Home permissions.'
    } finally {if(id===requestId)button.disabled=false}
  }
  function load() {
    version=chatGuard.version
    user=chatSync.status.user
    dirty=false
    conflict.hidden=true
    input.value=chatGuard.policy
    readPolicy()
    fill(chatGuard.model,chatGuard.model?[chatGuard.model]:[],chatGuard.suspended)
    ++requestId
    if(enabled && !chatGuard.suspended)void read(false)
  }
  function refresh() {
    showSync(root)
    const loading=['loading','network'].includes(chatSync.status.phase)
    if(user!==chatSync.status.user || (version!==chatGuard.version && !dirty))load()
    else if(version!==chatGuard.version)conflict.hidden=false
    select.parentElement.hidden=!enabled && !chatGuard.suspended && !chatGuard.model
    button.hidden=!enabled || chatGuard.suspended
    select.disabled=input.disabled=loading
    explain()
  }
  root.addEventListener('chat-settings',refresh)
  select.addEventListener('change',()=>{dirty=true;explain()})
  input.addEventListener('input',()=>{dirty=true})
  button.addEventListener('click',()=>void read(true))
  retry.addEventListener('click',async()=>{
    retry.disabled=true
    try {await chatSync.retry()} finally {retry.disabled=false}
  })
  conflict.querySelector('button').addEventListener('click',load)
  conflict.querySelector('button:last-child').addEventListener('click',()=>{
    version=chatGuard.version
    conflict.hidden=true
  })
  load()
  refresh()
  return ()=>{
    refresh()
    if(!conflict.hidden || (dirty && select.disabled)) {
      ;(conflict.hidden?retry.parentElement:conflict).scrollIntoView({block:'nearest'})
      return false
    }
    if(select.disabled || select.value==='paused' || !enabled && !chatGuard.suspended)return
    const model=choice(), text=readPolicy()
    if(!same(model,chatGuard.model) || chatGuard.suspended || chatGuard.failed && !model?.unavailable || text!==chatGuard.policy) {
      dirty=false
      if(chatSync.status.phase==='local')applyReview(model,text)
      else chatSync.save(model,text)
    }
  }
}

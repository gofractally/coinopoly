import {hasHomeAI, homeModels, modelTerms, reviewWithHome} from './home-ai.js'
import {chatGuard} from './chat-guard.js'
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

export function chatPreferences(root) {
  const enabled=hasHomeAI()
  const initial=chatGuard.model
  root.innerHTML='<b>Chat safety</b><small>Local text checks always run. No links, ads, product pitches or personal details.</small>'+
    (enabled?'<label>Text review<select aria-label="Text review"><option value="">Local checks only</option></select></label>'+
      '<small class="review-status" role="status"></small><button class="quiet" type="button">Share models</button>'+
      '<div class="chat-policy" hidden><label>Extra rules (optional)<textarea rows="2" placeholder="Example: Hide messages about prices outside this game." aria-describedby="chat-policy-note"></textarea></label>'+
      '<small class="policy-count"></small><small id="chat-policy-note">Extra rules can only tighten safety. For this Home session, the provider receives your rules and each distinct message before you send or see it, including recent public posts and bot replies. Checks may cost money. Unchecked text stays hidden if review stops.</small></div>':
      '<small>Open the game in Home to add a shared AI model for text review.</small>')+
    '<b class="block-title">Warnings &amp; blocked players</b>'+
    '<small>Two warnings, then a third strike automatically blocks that player’s text and voice. Voice is unfiltered. Blocks apply to your account on this device. Guest blocks last for this session.</small>'+
    '<div class="chat-blocks" aria-live="polite"></div>'
  blockList(root)
  if(!enabled)return ()=>{}
  const select=root.querySelector('select'), info=root.querySelector('.review-status'), button=root.querySelector('button.quiet')
  const policy=root.querySelector('.chat-policy'), readPolicy=policyField(root)
  let models=initial?[initial]:[]
  const same=(a,b)=>a && b && a.connection===b.connection && a.identity===b.identity && a.model===b.model && a.provider===b.provider
  const choice=()=>select.value?models[Number(select.value)-1]:null
  const explain=()=>{
    policy.hidden=!choice()
    info.textContent=choice()?((chatGuard.failed && same(choice(),initial)?chatGuard.status+' · ':'')+modelTerms(choice())):'No text is sent for AI review.'
  }
  function fill(models,current) {
    select.length=1
    models.forEach((m,i)=>select.add(new Option('AI + local · '+m.label,String(i+1),false,same(m,current))))
    explain()
  }
  fill(models,initial)
  select.addEventListener('change',explain)
  async function read(request) {
    const version=chatGuard.version
    button.disabled=true
    try {
      const list=await homeModels(request)
      if(!root.isConnected || version!==chatGuard.version)return
      const current=choice()
      // A revoked or missing model must not silently switch the user to basic.
      models=initial && !list.some(m=>same(m,initial))?[initial,...list]:list
      fill(models,current)
      if(!list.length)info.textContent=initial?'Model unavailable. Choose another model or local checks.':'Share a model in Home to enable AI review.'
      button.textContent=list.length?'Refresh shared models':'Share models'
    } catch {
      if(root.isConnected)info.textContent='Could not get models. Check Home permissions.'
    } finally {button.disabled=false}
  }
  button.addEventListener('click',()=>void read(true))
  void read(false)
  return ()=>{
    const model=choice(), text=model?readPolicy():''
    if((!same(model,chatGuard.model) && (model || chatGuard.model)) || chatGuard.failed || text!==(chatGuard.policy || ''))
      chatGuard.configure(model,reviewWithHome,text)
  }
}

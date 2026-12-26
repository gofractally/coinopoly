import {hasHomeAI, homeModels, modelTerms, reviewWithHome} from './home-ai.js'
import {chatGuard} from './chat-guard.js'

export function chatPreferences(root) {
  const enabled=hasHomeAI()
  const initial=chatGuard.model
  root.innerHTML='<b>Chat safety</b><small>Local checks always run. Keep chat friendly. No links, ads, product pitches or personal details. Voice is unfiltered.</small>'+
    (enabled?'<label>Text review<select aria-label="Text review"><option value="">Local checks only</option></select></label>'+
      '<small class="review-status" role="status"></small><button class="quiet" type="button">Share models</button>'+
      '<small>For this Home session, a chosen model checks each distinct message before sending or showing it. This includes recent public posts, incoming table chat and bot replies. Only the message text is sent. The provider may charge for each check. Unchecked messages stay hidden if review stops.</small>':
      '<small>Open this game in Home with a shared AI model for extra text review.</small>')
  if(!enabled)return ()=>{}
  const select=root.querySelector('select'), info=root.querySelector('.review-status'), button=root.querySelector('button')
  let models=initial?[initial]:[]
  const same=(a,b)=>a && b && a.connection===b.connection && a.identity===b.identity && a.model===b.model && a.provider===b.provider
  const choice=()=>select.value?models[Number(select.value)-1]:null
  const explain=()=>{info.textContent=choice()?modelTerms(choice()):'No text is sent for AI review.'}
  function fill(models,current) {
    select.length=1
    models.forEach((m,i)=>select.add(new Option('AI + local · '+m.label,String(i+1),false,same(m,current))))
    explain()
  }
  fill(models,initial)
  if(initial)info.textContent=chatGuard.status+' · '+modelTerms(initial)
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
    if((!same(choice(),chatGuard.model) && (choice() || chatGuard.model)) || chatGuard.failed)
      chatGuard.configure(choice(),reviewWithHome)
  }
}

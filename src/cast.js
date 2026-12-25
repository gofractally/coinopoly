import { founders } from './founders.js'
import sheet from './portraits.js'
import { replyToChat } from './banter.js'
import { liveBanter } from './home-ai.js'

document.documentElement.style.setProperty('--founders', 'url("' + sheet + '")')
const defaults = [5, 0, 1, 2]
let picks = defaults.slice()
export const castNames = () => picks.map(idx => founders[idx].nick)
export const character = (s, i) => s.local && founders.find(f => f.nick === s.names[i])
export function portrait(f, size = 48, classes = '') {
  const id = founders.indexOf(f)
  return '<span aria-hidden="true" class="portrait ' + classes + '" style="--size:' + size + 'px;background-position:' +
    (id % 3)*50 + '% ' + (id < 3 ? 0 : 100) + '%"></span>'
}
function biography(f) {
  const sources = f.sources.map(s=>'<a href="'+s.url+'" rel="noopener noreferrer" target="_blank">'+s.label+' ↗</a>').join('')
  return '<p><b>' + (f.nick==='Satoshi'||f.nick==='Toly'?'Around ':'') + f.year + '</b> · '+f.entry+'</p><p>'+f.bio+'</p>'+
    '<details class="bio-links"><summary>Sources</summary>'+sources+'</details>'
}
export function bioPanel(f, badge) {
  if (!f) return ''
  return '<section class="founder-card"><div>'+badge+'<div><b>'+f.coin+'</b><h3>'+f.full+
    '</h3><small>Fictional game character</small></div></div>'+biography(f)+'</section>'
}
export function refreshLineupPieces(badge) {
  for (const select of document.querySelectorAll('#lineup select')) {
    const i = Number(select.id.slice(5))
    select.closest('.casting').querySelector('.pilot').outerHTML = badge(founders[picks[i]], i)
  }
}
export function lineup(onSwap, badge) {
  const host = document.querySelector('#lineup')
  if (!host) return
  const watch = document.querySelector('#opponent').value === 'watch'
  const count = Number(document.querySelector('#count').value)
  host.innerHTML = picks.slice(0,count).map((idx,i)=>{
    if (!watch && i===0) return ''
    const f=founders[idx]
    return '<div class="casting">'+badge(f,i)+'<div><select id="cast-'+i+'" aria-label="Character for seat '+(i+1)+'">'+
      founders.map((p,j)=>'<option value="'+j+'" '+(idx===j?'selected':'')+'>'+p.nick+' · '+p.coin+'</option>').join('')+
      '</select><details><summary>'+f.full+' · Bio</summary>'+biography(f)+'</details></div></div>'
  }).join('')
  host.onchange = event=>{
    const select = event.target.closest('select')
    if(!select) return
    const slot=Number(select.id.slice(5)), idx=Number(select.value)
    const other=picks.indexOf(idx)
    if(other>=0) picks[other]=picks[slot]
    picks[slot]=idx
    lineup(onSwap, badge)
    onSwap()
    document.getElementById(select.id).focus({preventScroll:true})
  }
}

// One reply per human message. Keep chat out of the game transcript, the
// strategy adapter and the action dispatcher. A new game drops outstanding jobs.
export function tableBanter(s, models, enabled, active) {
  let next = 0, pending, turnNumber = 0
  const cancel=()=>{pending?.abort(); pending=undefined}
  return {
    get enabled() { return enabled },
    get available() { return models?.some(Boolean) },
    disable() { enabled=false; cancel() },
    async answer(text) {
      const candidates=s.names.map((_,i)=>i).filter(i=>i!==s.me && character(s,i) && !s.state.players[i].out)
      if (!candidates.length || s.finished) return
      const addresses=text.toLowerCase().split(/[^a-z]+/)
      const named=candidates.find(i=>[character(s,i).nick,...character(s,i).full.split(' ')].some(n=>addresses.includes(n.toLowerCase())))
      const seat=named ?? candidates[next % candidates.length]
      next=candidates.indexOf(seat)+1
      const state=s.state, profile=character(s,seat)
      const request={text,state,seat,profile}
      const local=replyToChat({...request,history:s.messages,turnNumber:++turnNumber})
      let reply=local, online=false
      if(enabled && !pending && models?.[seat] && active(seat)){
        const job=pending=new AbortController()
        try {
          reply=await liveBanter(models[seat],{...request,consent:true},job.signal)
          online=true
        } catch { /* A declined or unavailable connection always falls back locally. */ }
        finally { if(pending===job) pending=undefined }
        if(job.signal.aborted) return
      }
      if(reply && !s.finished && !s.state.players[seat]?.out) s.botReply(seat,reply,online)
    },
  }
}

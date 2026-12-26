// Numbers are local display handles, never trusted wire IDs. A button on a
// replaced quote must not authorize the replacement, even for the same peer.
import { BOARD, awaitingRoll } from './engine.js'
import { legs } from './trade.js'

export function tableOffers({html, money, btn}) {
  let next = 1
  const numbers = new Map()
  function list(s) {
    const live = []
    const add = (terms, key, signed) => {
      if (terms.from!==s.me && terms.to!==s.me) return
      if (!numbers.has(key)) numbers.set(key,next++)
      live.push({number:numbers.get(key),terms,signed,key,incoming:terms.to===s.me})
    }
    const offer = s.state?.offer
    if (offer) add(offer,offer,true)
    for (const q of s.deals || []) if (s.dealRemaining(q.id)>0) add(q,q.id,false)
    for (const key of numbers.keys()) if (!live.some(row=>row.key===key)) numbers.delete(key)
    return live.sort((a,b)=>Number(b.incoming)-Number(a.incoming)||a.number-b.number)
  }
  const allowed = s => !awaitingRoll(s.state) && ['roll','buy','end'].includes(s.state.phase)
  function pick(s,number,receivedOnly=false) {
    const choices = list(s).filter(o => (!receivedOnly || o.incoming) && (number==null || number===o.number))
    if (!choices.length) throw Error('No matching offer is open. Type /offers to review.')
    if (choices.length>1) throw Error('Include the offer number, for example /yes '+choices[0].number+'.')
    return choices[0]
  }
  function render(s) {
    return list(s).map(({number,terms:o,signed,incoming})=>{
      const [give,take,gCash,tCash,gShares,tShares]=legs(o)
      const items = (ids,credits,shares) => [
        ...(credits?[money(credits)]:[]),
        ...ids.map(id=>html(BOARD[id].name)+(s.state.tiles[id].level?' (stake '+s.state.tiles[id].level+')':'')),
        ...shares.map(lot=>html(BOARD[lot.id].name)+' × '+lot.shares+' shares'),
      ].join(' + ')
      const them='<bdi>'+html(s.state.players[incoming?o.from:o.to].name)+'</bdi>'
      const offer=items(give,gCash,gShares), want=items(take,tCash,tShares)
      const request=o.type==='request'
      const message=request ? (incoming?them+' invites your offer':'Waiting for '+them) :
        (incoming?them+' offers <b>'+offer+'</b> · You give <b>'+want+'</b>':
         'You offer '+them+' <b>'+offer+'</b> for <b>'+want+'</b>')
      const blocked=s.paused || (!signed && !allowed(s))
      const control=(act,label,disabled=false)=>btn('deal-'+act,label,'','', 'data-id="'+number+'"'+(disabled?' disabled':''))
      const yes= !request ? control('yes','Yes',blocked) : ''
      const canCounter=!signed || request || ((s.state.order || !s.state.maxRounds) && s.state.managed<8)
      const counter=canCounter?control('counter',request?'Offer':'Counter',s.paused):''
      const controls=incoming?yes+control('no','No',blocked && (signed || s.paused))+counter:signed?'':control('no','Cancel',s.paused)
      return '<section class="chat-quote"><span class="deal-terms"><strong>#'+number+'</strong> '+message+
        (blocked?' · '+(s.paused?'Paused':'Wait for a trading phase'):'')+'</span>'+
        '<div><time data-quote-clock="'+number+'">'+(signed?s.offerRemaining():s.dealRemaining(o.id))+'s</time>'+controls+'</div></section>'
    }).join('')
  }
  return {list,pick,render}
}

export function packageOffer(action) {
  const [give,take,giveCash,takeCash,giveShares,takeShares]=legs(action)
  return {type:'trade',to:action.to,give,take,giveCash,takeCash,giveShares,takeShares}
}

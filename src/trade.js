// The offer record is always from the sender's perspective. A reply reverses
// both legs. Neither preview nor counter changes holdings before acceptance.
export function legs(o) {
  if (o.give) return [o.give, o.take, o.giveCash, o.takeCash, o.giveShares || [], o.takeShares || []]
  if (o.type === 'request') return [[], [], 0, 0, [], []]
  if (o.shares) {
    const lot = [{ id: o.id, shares: o.shares }]
    return o.type === 'buyShares' ? [[], [], o.price, 0, [], lot] : [[], [], 0, o.price, lot, []]
  }
  return [[o.id], [], 0, o.price, [], []]
}
export function tradeEditor({ state, seat, to, counter, preset, name, html, money, glyph, BOARD, onSend, onClose }) {
  const form = document.createElement('form')
  form.className = 'trade-editor'
  const peers = state.players.flatMap((p,i) => p.out || i===seat ? [] : [i])
  let target = counter ? state.offer.from : peers.includes(to) ? to : peers[0]
  if (!peers.includes(target)) {
    form.textContent = 'There is no active trading partner.'
    return form
  }
  const items = counter ? legs(state.offer) : [[], [], 0, 0, [], []]
  if (!counter && state.tiles[preset] && !state.tiles[preset].mortgaged) {
    const tile = state.tiles[preset]
    if (tile.shares) {
      const owner = tile.shares[seat] ? seat : target
      if (tile.shares[owner]) items[owner===seat ? 5 : 4] = [{id:preset,shares:Math.min(25,tile.shares[owner])}]
    } else if (tile.owner===seat || tile.owner===target) items[tile.owner===seat ? 1 : 0] = [preset]
  }
  const side = (key,i,label,ids,cash,lots) => {
    const entries = state.tiles.map((t,id)=>{
      if(t.mortgaged || t.owner<0) return ''
      const b=BOARD[id]
      const holding=t.shares ? t.shares[i] : t.owner===i ? 100 : 0
      if (!holding) return ''
      const offered = lots.find(l=>l.id===id)?.shares ?? (ids.includes(id) ? 100 : 0)
      const control=t.shares
        ? `<input type="number" aria-label="${html(label+' '+b.name+' shares')}" min="0" max="${holding}" value="${offered}" data-lot="${id}">`
        : `<input type="checkbox" data-asset="${id}" ${ids.includes(id)?'checked':''}>`
      return `<label class="deal-asset">${glyph(id,27)}<span>${html(b.name)}<small>${t.shares ? holding+' shares available' : money(b.price)+(t.level===5?' · Validator hub':t.level?' · '+t.level+(t.level===1?' node':' nodes'):'')}</small></span>${control}</label>`
    }).join('')
    return `<fieldset class="deal-leg" data-side="${key}"><legend>${label}</legend>
      <label>Cash · ${money(state.players[i].balance)} available<input type="number" aria-label="${label} cash" min="0" max="${state.players[i].balance}" value="${cash}" name="${key}Cash" required></label>
      ${entries || '<small>No transferable holdings</small>'}</fieldset>`
  }
  function render(){
    form.innerHTML = (counter ? '<div class="pair"><span>Trading with '+name(target)+'</span><strong data-offer-clock></strong></div>' :
      `<label>Trade with<select name="peer">${peers.map(i=>`<option value="${i}" ${i===target?'selected':''}>${name(i)}</option>`).join('')}</select></label>`) +
      '<div class="deal-sides">'+side('give',seat,'You give',items[1],items[3],items[5])+
      side('take',target,'You receive',items[0],items[2],items[4])+'</div>'+
      '<div class="deal-foot"><output aria-live="polite"></output><button class="primary wide" type="submit">'+
      (counter && state.offer.type!=='request'?'Send counteroffer':'Send offer')+'</button></div>'
    const peer=form.elements.namedItem('peer')
    if(peer) peer.onchange=()=>{
      const ourLeg = read()
      target = Number(peer.value)
      items[0]=[]
      items[1]=ourLeg.give
      items[2]=0
      items[3]=ourLeg.giveCash
      items[4]=[]
      items[5]=ourLeg.giveShares
      render()
    }
    update()
  }
  function read() {
    const a={type:counter?'counter':'trade',to:target}
    for(const key of ['give','take']) {
      const box = form.querySelector('[data-side='+key+']')
      a[key+'Cash']=Number(box.querySelector('[name='+key+'Cash]').value)
      a[key]=Array.from(box.querySelectorAll('[data-asset]:checked'),el=>Number(el.dataset.asset))
      a[key+'Shares']=Array.from(box.querySelectorAll('[data-lot]'),el=>({id:Number(el.dataset.lot),shares:Number(el.value)})).filter(l=>l.shares)
    }
    return a
  }
  function update(){
    const a=read()
    const ok=['give','take'].every(k=>a[k].length || a[k+'Shares'].length || a[k+'Cash']>0)
    const net=a.takeCash-a.giveCash
    const crossed=a.giveShares.some(from=>a.takeShares.some(to=>from.id===to.id))
    const changed=a.give.length+a.take.length+a.giveShares.length+a.takeShares.length || net
    form.querySelector('button[type=submit]').disabled=!(ok && !crossed && changed && form.checkValidity())
    form.querySelector('output').textContent= crossed ? 'Trade each network’s shares in one direction.' : !ok ? 'Choose something on each side.' : !changed ? 'Choose a different amount.' :
      'Your cash after trade  Ψ '+(state.players[seat].balance+net).toLocaleString('en-US')
  }
  form.addEventListener('input',update)
  form.addEventListener('submit',async ev=>{
    ev.preventDefault()
    if(form.querySelector('button[type=submit]').disabled)return
    const a=read()
    form.querySelector('button[type=submit]').disabled=true
    try{await onSend(a)}catch(error){update();form.querySelector('output').textContent=error.message}
  })
  render()
  return form
}

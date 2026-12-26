import { boardFor, canIPO, groupSize, marketShares, rent, sellValue, setsFor, sharesOf, splitShares } from './engine.js'
import { lastPrice, priceText } from './share-prices.js'
import { icon } from './icons.js'

// Rendering a coin draws on a canvas. Reuse its image across turn updates.
const coins = new Map()
function assetIcon(t,size,glyph) {
  const key=t.id+'-'+t.symbol+'-'+size
  if (!coins.has(key)) coins.set(key,glyph(t.id,size))
  return coins.get(key)
}

// A filled wedge and a numeric label convey the same quantity. A check
// distinguishes large positions without relying on color or implying that
// the player already has every other network required to build.
function ownership(units) {
  const high=units>=80
  return `<strong class="ownership${high?' majority':''}" title="${units}% held${high?' · 80% or more':''}">
    <i aria-hidden="true" style="--held:${units}%">${high?icon('check',13):''}</i>${units}%</strong>`
}

// Held assets are shown once. Other players' open markets remain directly
// accessible below them without mixing them into the viewer's holdings.
export function portfolioList(state,seat,{glyph,html,num,own=true,practice=''}) {
  const board=boardFor(state), sets=setsFor(state)
  const held=[], other=[]
  for (const asset of board) {
    const tile=state.tiles[asset.id]
    if (tile.owner<0) continue
    if (sharesOf(state,asset.id,seat)>0) held.push(asset)
    else if (own && tile.shares) other.push(asset)
  }
  const entry=t=>{
    const {id}=t, tile=state.tiles[id], units=sharesOf(state,id,seat)
    const meta=[]
    if (tile.mortgaged) meta.push('Mortgaged')
    else if (units) {
      if (t.kind==='pool') meta.push('Fee '+rent(state,id,1)+'× roll')
      else meta.push((t.kind==='property'?'Rent':'Fee')+' ◈ '+num(splitShares(state,id,rent(state,id))[seat]))
    }
    if (tile.pool) {
      meta.push('◈ '+num(lastPrice(state,id))+' spot',marketShares(state,id)+' pooled')
    } else if (tile.shares) {
      const price=lastPrice(state,id)
      if (price!=null) meta.push('◈ '+priceText(price)+'/sh')
    } else if (!state.route && t.kind==='property') {
      const built=board.filter(a=>a.group===t.group && state.tiles[a.id].owner===seat &&
        !state.tiles[a.id].mortgaged && state.tiles[a.id].level>0).length
      meta.push(built+' of '+groupSize(state,id)+' built')
    }
    if (own && canIPO(state,id,seat)) meta.push('<b class="eligible">'+(state.route?'ICO':'Start IPO')+'</b>')
    const dot=t.kind==='property' ? `<i class="set-dot" style="background:${sets[t.group].color}"></i>` : ''
    const stake=tile.level ? `<b class="position-stake">${tile.level===5?'Hub':icon('box',12)+tile.level}</b>` : ''
    return `<button class="tile-link position-row" data-do="tile" data-id="${id}">
      ${assetIcon(t,28,glyph)}<strong class="position-name">${html(t.name)}${dot}${stake}</strong>
      ${ownership(units)}${icon('chevron-right',14)}
      <small>${meta.map(item=>'<span>'+item+'</span>').join('')}</small>
    </button>`
  }
  const heading=held.length ? `<div class="position-heading">${own?'Your holdings':'Holdings'} · ${held.length}
    <small>${icon('check',13)} 80% or more</small></div>` : ''
  const explore=other.length ? '<div class="position-heading">'+(held.length?'Other markets':'Network markets')+'</div>'+other.map(entry).join('') : ''
  const listed=other.length || held.some(t=>state.tiles[t.id].shares)
  let empty=''
  if (!own && !held.length) empty='<div class="ipo-note">No holdings yet</div>'
  if (own && !listed) {
    const hint=state.route ? 'Buying a network gives you 80 shares. The other 20 start a pool where anyone can trade.'
      : 'Operate all three networks of a color with a node on each to open an IPO.'
    empty=`<div class="ipo-note">${icon('chart-pie',20)}<div><strong>${held.length?'Network shares':'No holdings yet'}</strong><p>${hint}</p></div></div>`+
      (!held.length ? practice : '')
  }
  return `<div class="position-list">${heading}${held.map(entry).join('')}${explore}${empty}</div>`
}

export function portfolio(state, me, { money, glyph, html }) {
  if (!Number.isInteger(me)) return ''
  const player = state?.players[me]
  if (!player) return ''
  const assets = []
  let worth = player.balance, listed = 0
  for (const t of boardFor(state)) {
    const {id,name,symbol}=t
    const units = sharesOf(state, id, me)
    if (!units) continue
    const tile = state.tiles[id]
    const value = splitShares(state, id, sellValue(state, id))[me]
    worth += value
    if (tile.shares) listed += units
    const quantity = ` · ${units}% held`
    const status = tile.mortgaged ? ' · Mortgaged' : tile.level ? ` · Stake level ${tile.level}` : ''
    const title = html(`${name}${quantity}${status} · Liquidation value ${value}`)
    assets.push(`<button data-do="tile" data-id="${id}" title="${title}" aria-label="${title}">
      ${assetIcon(t,20,glyph)}${html(symbol || name)}${ownership(units)}
      ${tile.mortgaged ? '<em>Loan</em>' : tile.level ? `<span>+${tile.level}</span>` : ''}
    </button>`)
  }
  const count = assets.length === 1 ? '1 holding' : `${assets.length} holdings`
  const shares = listed ? ` · ${listed} ${state.route ? '' : 'IPO '}${listed === 1 ? 'share' : 'shares'}` : ''
  return `<button class="portfolio-open" data-do="profile" data-id="${me}" aria-label="My portfolio" title="My portfolio">
    ${icon('wallet', 16)}<span>My portfolio</span></button>
    <span class="portfolio-stat">Cash ${money(player.balance)}</span>
    <span class="portfolio-stat" title="Cash plus your share of each property's liquidation value">
      <span>Net<span class="portfolio-worth"> worth</span></span> ${money(worth)}
    </span>
    <div class="portfolio-assets" role="group" aria-label="${count}${shares}">
      <span>${assets.length ? count + shares : 'No holdings'}</span>${assets.join('')}
    </div>`
}

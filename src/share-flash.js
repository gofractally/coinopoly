import { fills, priceText } from './share-prices.js'

// Keep the label upright when the square rotates. Reproject on camera
// changes, hover and resize, without running another animation loop.
export function shareFlashes(host, title, corners) {
  const active = new Map()
  function remove(id) {
    const item = active.get(id)
    if (!item) return
    clearTimeout(item.timer)
    item.node.remove()
    active.delete(id)
  }
  function position() {
    for (const [id,{node}] of active) {
      const points = corners(id)
      const xs = points.map(p => p.x), ys = points.map(p => p.y)
      const x = Math.min(...xs), y = Math.min(...ys)
      const w = Math.max(...xs)-x, h = Math.max(...ys)-y
      Object.assign(node.style,{ left:x+'px', top:y+'px', width:w+'px', height:h+'px' })
      node.style.setProperty('--tile', 'polygon('+points.map(p => (p.x-x)+'px '+(p.y-y)+'px').join(',')+')')
      const shift = Math.max(53-x-w/2,Math.min(host.clientWidth-53-x-w/2,0))
      node.style.setProperty('--shift',shift+'px')
      node.classList.toggle('below',y<31)
    }
  }
  function trades(state, viewer) {
    const events = fills(state)
    if (!events.length) return
    for (const {id,buyer,seller,shares,price,initiator} of events) {
      remove(id)
      // Other players see the initiating side. An IPO is a winning bid.
      const buy = (viewer >= 0 && (viewer === buyer || viewer === seller) ? viewer : initiator) === buyer
      const node = document.createElement('div')
      node.className = 'share-flash'
      node.dataset.id = id
      node.dataset.side = buy ? 'buy' : 'sell'
      node.setAttribute('role','status')
      const label = document.createElement('span')
      const value = price === undefined ? 'swap' : '◈ ' + priceText(price)
      label.textContent = (buy ? '+' : '−') + shares + ' · ' + value
      node.setAttribute('aria-label', title(id) + (buy ? ' purchase, ' : ' sale, ') + shares +
        ' shares' + (price === undefined ? ' in a package' : ' at ' + priceText(price) + ' credits each'))
      node.append(label)
      host.append(node)
      active.set(id,{node,timer:setTimeout(()=>remove(id),2400)})
    }
    position()
  }
  function clearTrades() {
    for (const id of active.keys()) remove(id)
  }
  return { trades, position, clearTrades }
}

import { boardFor, sellValue, sharesOf, splitShares } from './engine.js'
import { icon } from './icons.js'

// Rendering a coin draws on a canvas. Reuse its image across turn updates.
const coins = new Map()

export function portfolio(state, me, { money, glyph, html }) {
  if (!Number.isInteger(me)) return ''
  const player = state?.players[me]
  if (!player) return ''
  const assets = []
  let worth = player.balance, listed = 0
  for (const { id, name, symbol } of boardFor(state)) {
    const units = sharesOf(state, id, me)
    if (!units) continue
    const tile = state.tiles[id]
    const value = splitShares(state, id, sellValue(state, id))[me]
    worth += value
    if (tile.shares) listed += units
    const quantity = tile.shares ? ` · ${units} ${units === 1 ? 'share' : 'shares'}` : ''
    const status = tile.mortgaged ? ' · Mortgaged' : tile.level ? ` · Stake level ${tile.level}` : ''
    const title = html(`${name}${quantity}${status} · Liquidation value ${value}`)
    if (!coins.has(id)) coins.set(id, glyph(id, 20))
    assets.push(`<button data-do="tile" data-id="${id}" title="${title}" aria-label="${title}">
      ${coins.get(id)}${html(symbol || name)}${tile.shares ? `<span>${units}%</span>` : ''}
      ${tile.mortgaged ? '<em>Loan</em>' : tile.level ? `<span>+${tile.level}</span>` : ''}
    </button>`)
  }
  const count = assets.length === 1 ? '1 holding' : `${assets.length} holdings`
  const shares = listed ? ` · ${listed} IPO ${listed === 1 ? 'share' : 'shares'}` : ''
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

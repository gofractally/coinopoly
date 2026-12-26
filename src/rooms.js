// Human-readable amounts are just a view. The game and wallet agree on a
// token number and an integer amount, never a floating point conversion.
export function exactUnits(text, precision) {
  const m = /^(\d{1,18})(?:\.(\d+))?$/.exec(String(text).trim())
  if (!m || (m[2] || '').length > precision)
    throw Error('Use a positive amount with up to ' + precision + ' decimal places.')
  const value = BigInt(m[1] + (m[2] || '').padEnd(precision, '0'))
  if (value <= 0n || value > BigInt(Math.floor(Number.MAX_SAFE_INTEGER / 4)))
    throw Error('Choose a smaller, positive ante.')
  return Number(value)
}
export function formatUnits(units, precision) {
  const digits = BigInt(units)
    .toString()
    .padStart(precision + 1, '0')
  return precision ? digits.slice(0, -precision) + '.' + digits.slice(-precision) : digits
}
export const symbol = (s) => s.asset?.symbol || s.token
export function anteText(s, seats = 1) {
  if (s.earn) return seats === 1 ? 'Free' : (seats * 1000).toLocaleString('en-US') + ' ' + (s.token || 'OPLY')
  const amount = s.asset
    ? formatUnits(BigInt(s.anteUnits) * BigInt(seats), s.asset.precision)
    : (s.ante * seats).toLocaleString('en-US')
  return amount + ' ' + symbol(s)
}
// The native token number is assigned by Tokens. A different issuer may use
// the very same name, so use the issuer and token metadata to recognize the game icon.
export const isOply = (t) =>
  !!t &&
  t.symbol === 'OPLY' &&
  t.issuer === 'cryptopoly' &&
  t.precision === 2 &&
  Number.isSafeInteger(t.id) &&
  t.id > 0 &&
  t.eligible !== false
export const label = (t) =>
  (t.symbol === '#' + t.id || t.symbol === 'OPLY' ? t.label : t.symbol) + ' · #' + t.id
export async function officialOply(wallet = globalThis.cryptopolyEscrow) {
  const token = await wallet.oply()
  if (token && (!isOply(token) || !token.eligible || token.label !== 'cryptopoly.oply'))
    throw Error('Wallet did not return the official Coinopoly token.')
  return token
}
export function transferDetails(name, amount) {
  const user = name.trim().replace(/^@/, '').toLowerCase()
  if (!user || user.length > 24 || /[\s@]/.test(user))
    throw Error('Enter a recipient account name.')
  return { user, amount: formatUnits(exactUnits(amount, 2), 2) }
}
export async function assetOptions(select, selected, balance = false) {
  if (!select) return
  const wallet = globalThis.cryptopolyEscrow
  try {
    if (balance && !(await wallet.readWallet())) throw Error('Balance access declined.')
    const list = (await wallet.tokens()).filter((t) => t.eligible)
    if (!select.isConnected) return
    const opts = list.map(
      (t) => new Option(label(t) + (t.balance === null ? '' : ' · ' + t.balance), String(t.id)),
    )
    opts.push(new Option('Other token ID…', 'custom'))
    select.replaceChildren(...opts)
    if (selected && [...select.options].some((x) => x.value === selected)) select.value = selected
  } catch (e) {
    if (!select.isConnected) return
    if (balance) throw e
    select.replaceChildren(new Option('Enter token ID…', 'custom'))
  } finally {
    select.disabled = false
    select.dispatchEvent(new Event('change', { bubbles: true }))
  }
}

export async function revealToken(parent) {
  const picker = parent.querySelector('#token'),
    manual = parent.querySelector('#idField')
  if (!manual || !picker || picker.disabled) return
  manual.hidden = picker.value !== 'custom'
  const id = Number(manual.hidden ? picker.value : parent.querySelector('#assetId').value)
  const hint = parent.querySelector('#assetHint')
  if (!id) {
    hint.dataset.query = ''
    hint.textContent = 'Enter the token number in Wallet.'
    return
  }
  const marker = (hint.dataset.query = String(id))
  hint.textContent = 'Reading Wallet…'
  try {
    const t = await globalThis.cryptopolyEscrow.token(id)
    if (!hint.isConnected || hint.dataset.query !== marker) return
    hint.textContent = t.eligible
      ? 'Issuer @' +
        t.issuer +
        ' · ' +
        t.precision +
        ' decimal places' +
        (t.balance === null ? '' : ' · Balance ' + t.balance)
      : t.reason
  } catch (e) {
    if (hint.dataset.query === marker) hint.textContent = e.message
  }
}

export async function selectedStake(parent, funded) {
  const text = parent.querySelector('#ante').value.trim()
  const choice = parent.querySelector('#token').value.trim().toUpperCase()
  if (!funded) return { token: choice, ante: exactUnits(text, 0) }
  const asset =
    choice === 'OPLY'
      ? await officialOply()
      : await globalThis.cryptopolyEscrow.token(
          Number(choice === 'CUSTOM' ? parent.querySelector('#assetId').value : choice),
        )
  if (!asset) throw Error('This token has not been issued yet.')
  const tokenId = asset.id
  if (!asset.eligible) throw Error(asset.reason || 'This token is ineligible for escrow.')
  const ante = exactUnits(text, asset.precision)
  return { asset, tokenId, token: String(tokenId), ante, anteUnits: String(ante) }
}

export async function addContact(table, index = 1 - table.me) {
  const intro = table?.introduction
  if (!intro || !table.ready || !table.connected || table.recovery)
    throw Error('This player has no active account introduction.')
  const user = intro.accounts[index]
  if (!user || index === table.me) throw Error('Choose another seat.')
  const port = globalThis.psiPreview?.dock?.peer
  if (port?.addTestContact) return (await port.addTestContact(user)).includes(user)
  const wallet = globalThis.cryptopolyEscrow
  const target = await wallet.resolve(user)
  if ((table.funded || table.earn) && target.account !== table.terms.accounts[index])
    throw Error('This seat changed accounts.')
  return wallet.addContact(target)
}
export async function selectContact(field, box) {
  const selectName = (name) => {
    const list = field.value
      .split(/[,\s]+/)
      .map((x) => x.replace(/^@/, ''))
      .filter(Boolean)
    field.value = [...new Set([...list, name])].slice(0, 3).join(', ')
  }
  const port = globalThis.psiPreview?.dock?.peer
  if (port?.testContacts) {
    const list = await port.testContacts()
    if (!list.length)
      throw Error('Your test contacts are empty. Add a player from a verified room.')
    const select = document.createElement('select')
    select.setAttribute('aria-label', 'Choose a test contact')
    select.append(
      new Option('Choose a test contact…', ''),
      ...list.map((n) => new Option('@' + n, n)),
    )
    select.onchange = () => {
      if (select.value) {
        selectName(select.value)
        select.remove()
      }
    }
    box.replaceChildren(select)
    select.focus()
    return
  }
  const contact = await globalThis.cryptopolyEscrow.pickContact()
  if (contact) selectName(contact)
}

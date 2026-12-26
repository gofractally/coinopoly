// Home's plugin is the source of the account number and asset metadata.
// Keep numbers and balances exact when they cross the view boundary.
export function tokenId(value) {
  if (!Number.isInteger(value) || value < 1 || value > 0xffffffff)
    throw Error('Enter a positive token ID.')
  return value
}

export function walletToken(row, requested) {
  if (
    !Array.isArray(row) ||
    row.length !== 7 ||
    row.some((x) => typeof x !== 'string')
  )
    throw Error('Unreadable Wallet asset.')
  const [number, name, label, issuer, places, reason, amount] = row
  const id = tokenId(Number(number))
  const precision = Number(places)
  if (
    String(id) !== number ||
    (requested !== undefined && id !== requested) ||
    !/^[0-8]$/.test(places) ||
    !label ||
    !issuer ||
    (amount && !/^\d+(\.\d+)?$/.test(amount))
  )
    throw Error('Wallet metadata does not match the token.')
  return Object.freeze({
    id,
    symbol: name ? name.toUpperCase() : '#' + id,
    name,
    label,
    issuer,
    precision,
    eligible: reason === '',
    reason,
    // Wallet reports an unopened token balance as the literal "0".
    // Preserve the distinction between that and a denied read (empty).
    balance: amount === '0' && precision ? '0.' + '0'.repeat(precision) : amount || null,
  })
}

export function checkedIdentity(user, account) {
  if (
    typeof user !== 'string' ||
    !user ||
    typeof account !== 'string' ||
    !/^[1-9]\d{0,19}$/.test(account) ||
    BigInt(account) > 0xffffffffffffffffn
  )
    throw Error('Invalid account identity.')
  return { user, account }
}

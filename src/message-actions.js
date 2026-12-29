// Anchor each menu to a single immutable selection. Do not put private
// messages or receipts in links, data attributes, logs or saved games.
export function messageActions(line, author, review, status, disclosure = '') {
  const trigger = line.querySelector('b')
  if (!trigger) return
  trigger.tabIndex = 0
  trigger.setAttribute('role','button')
  trigger.setAttribute('aria-haspopup','dialog')
  trigger.setAttribute('aria-label','Message actions for @' + author)
  trigger.setAttribute('aria-expanded','false')
  function open() {
    if (!line.isConnected || trigger.getAttribute('aria-expanded') === 'true') return
    const panel = document.createElement('div')
    panel.className = 'oply-message-actions'
    panel.setAttribute('role','dialog')
    panel.setAttribute('aria-label','Message from @' + author)
    const action = document.createElement('button'), cancel = document.createElement('button')
    action.type = cancel.type = 'button'
    action.textContent = 'Report'
    cancel.textContent = 'Cancel'
    panel.append(action,cancel)
    line.append(panel)
    trigger.setAttribute('aria-expanded','true')
    const close = () => {
      trigger.setAttribute('aria-expanded','false')
      panel.remove()
      trigger.focus({preventScroll:true})
    }
    cancel.onclick = close
    panel.onkeydown = e => {
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close() }
    }
    // Safari moves focus away from a button on pointer-down, before click.
    // Keep focus inside until the selected action has handled that click.
    panel.onmousedown = e => { if (e.target.closest('button')) e.preventDefault() }
    panel.onfocusout = e => { if (!panel.contains(e.relatedTarget)) {
      trigger.setAttribute('aria-expanded','false')
      panel.remove()
    }}
    let confirmed = false
    action.onclick = async () => {
      if (disclosure && !confirmed) {
        confirmed = true
        const note = document.createElement('small')
        note.textContent = disclosure
        panel.prepend(note)
        action.textContent = 'Review in Civility'
        panel.scrollIntoView({block:'nearest'})
        return
      }
      if (!line.isConnected) return
      close()
      try { await review() }
      catch { status('Couldn’t open this report. Check your account and reconnect to Home.') }
    }
    action.focus({preventScroll:true})
    panel.scrollIntoView({block:'nearest'})
  }
  trigger.onclick = open
  trigger.onkeydown = event => {
    if (event.key === 'Enter' || event.key === ' ') {event.preventDefault();open()}
  }
  const avatar = line.querySelector('.pilot')
  if (avatar) avatar.onclick = open
  line.oncontextmenu = e => {e.preventDefault();open()}
}

// Use the same explicit entry points as a player, even on a cold offline reload.
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'

export async function landing(page) {
  await page.locator('#loading').waitFor({ state: 'detached' })
  await page.locator('#landing [data-do=mode-solo]').waitFor({ state: 'visible' })
  assert.equal(await page.locator('#decision [data-do=roll]:visible, #receipt code:visible').count(), 0,
    'A table opened before the player chose a mode')
}

export async function openSolo(page) {
  await landing(page)
  await page.locator('#landing [data-do=mode-solo]').click()
  await page.locator('dialog[open] #count').waitFor()
}

export async function startSolo(page) {
  await openSolo(page)
  await page.locator('dialog[open] [data-do=start]').click()
  await page.locator('#landing').waitFor({ state: 'hidden' })
  await page.locator('#decision[data-phase=order] [data-do=roll]:enabled').waitFor()
}

export async function resumeSolo(page) {
  await landing(page)
  await page.locator('#landing [data-do=resumeSolo]').click()
  await page.locator('#landing').waitFor({ state: 'hidden' })
  await page.locator('#receipt code').waitFor({ state: 'attached' })
}

// Source-based fixtures must load the landing styles in the app's own order.
export async function appStyles() {
  const main = await readFile(new URL('../src/main.js', import.meta.url), 'utf8')
  return Array.from(main.matchAll(/^import '\.\/([\w-]+\.css)'$/gm),
    ([, file]) => '<link rel="stylesheet" href="' + file + '">').join('')
}

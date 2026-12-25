import { createServer } from 'node:http'
import assert from 'node:assert/strict'
import { studioService } from '../tools/ai-service.mjs'
import { queryClient, strategyFromClient } from '../src/ai-client.js'
import { createGame, applyAction, legalActions } from '../src/engine.js'
const fixture = createServer(async (req, res) => {
  let text = ''
  for await (const b of req) text += b
  const data = JSON.parse(text)
  assert.equal(req.url, '/v1/chat/completions')
  assert.equal(data.model, 'fixture')
  assert(!text.includes('Sensitive'))
  res.writeHead(200, { 'content-type': 'application/json' })
  res.end(
    JSON.stringify({ choices: [{ finish_reason: 'stop', message: { content: '{"index":0}' } }] }),
  )
})
await new Promise((resolve) => fixture.listen(0, '127.0.0.1', resolve))
try {
  const provider = await studioService(process.argv[2], {
    origin: 'http://127.0.0.1:' + fixture.address().port,
    model: 'fixture',
  })
  const grant = provider.grant({
    app: 'cryptopoly',
    purpose: 'Return {index: integer} for your preferred move.',
    limit: 2,
  })
  const client = queryClient(grant.client)
  const state = applyAction(createGame(['Sensitive', 'Bot']), { type: 'roll', dice: [1, 2] })
  assert.equal(state.tiles.length, 40)
  assert.equal(state.phase, 'buy')
  const moves = legalActions(state)
  try {
    const i = await strategyFromClient(client).choose({ state, moves })
    assert.equal(moves[i].type, 'buy')
    console.log(
      'PsiDE local adapter + local stub model + MessageChannel grant -> legal move passed',
    )
  } finally {
    client.close()
    grant.revoke()
  }
} finally {
  fixture.close()
}

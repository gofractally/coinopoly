import { test } from 'node:test'
import assert from 'node:assert/strict'
import { chatProblem } from '../src/chat-safety.js'
import { BOARD, PIECES } from '../src/engine.js'
import { founders } from '../src/founders.js'

function blocked(lines) {
  for (const text of lines) {
    const problem = chatProblem(text)
    assert.equal(typeof problem, 'string')
    assert.ok(problem.length && problem.length < 100, 'Allowed: ' + text)
    assert.equal(problem, chatProblem(text))
    assert.ok(!/[<>\r\n]/.test(problem))
  }
}

test('Blocks links, addresses, alternate protocols and disguised hostnames', () => {
  blocked([
    'https://example.com', 't.me/game', 'ex ample [dot] com',
    'e x a m p l e . c o m', 'mail me at a@b.org', 'www dot foo dot xyz',
    'discord.gg/code', '127.0.0.1:443', 'https : / / x . co', 'hxxps://foo',
    'foo[.]io', 'www.somewhere', 'my-site (dot) org', 'EXAMPLE。COM',
    'e\u200bxample.cоm', 'foo%2ebiz', 'www．foo．io', 'ｅｘａｍｐｌｅ．ｎｅｔ',
    '[join](custom://invite)', 'tg:resolve', 'javascript:alert(1)', '//example',
    'mailto:user@example', 'user+table @ domain [dot] com', 'ipfs://bafy',
    '[::1]:9000', '127 . 0 . 0 . 1', 'localhost:8080', 'foo.one/path',
    'foo.chat', '例子.测试', 'example dot com/game', 'f o o . i o',
  ])
})

test('Crude and suggestive messages are rejected even with common disguises', () => {
  blocked([
    'f.u.c.k', 'sh1t', 'send nudes', 'sexy pics', '𝐟𝐮𝐜𝐤', 'f***',
    'Sh!t', 'f**k', 's h i t', 'sh*t', 'f\u200duck', 'a$$hole',
    'biTCh', 's3x', 'send me a selfie', 'want to hook up?', 'porn',
    'take off your clothes', '🍆💦', 'n_u_d_e_s', 'wtf', 'that was damn rude',
  ])
})

test('Rejects solicitations for personal details and external contacts', () => {
  blocked([
    'DM me', 'd.m. me', 'send me a pic', 'need your age', "what's your phone number", 'how old are you', 'where do you live',
    'send your address', 'what’s your real name?', 'send me your phone #',
    'text me on WhatsApp', 'where do you go to school?', 'send your full name',
    'where are you from', 'tell me your age', 'call +1 (222) 555-0100',
    'share your seed phrase', 'give me your private key', 'add me on telegram',
    'What is your location?', 'tell me your password', 'can I get your email?',
  ])
})

test('Rejects off-topic product mentions, advertising and promotions', () => {
  blocked([
    'buy my sneakers', 'free iPhone', 'promo code', 'click here', 'join my server',
    'buy my car', 'p r o m o c o d e', 'free gift card', 'follow me on TikTok', 'check out my store', 'Buy Nike shoes',
    'Ray-Ban', 'Xbox', 'PlayStation', 'Samsung', 'Amazon', 'Gucci', 'AirPods',
    'dіscord', 'subscribe to my channel', 'get rich', 'use my code', 'airdrop',
    'I love my iPad!', 'visit our site', 'Get free tokens', 'Nike', 'n i k e',
  ])
})

test('Preserves board names, founders, usernames, emoji, prices and ordinary negotiations', () => {
  const allowed = [
    'Want to trade Bitcoin for Ethereum?', 'I can sell you my last property',
    'Join my table', 'Nice roll!', 'Trade DOT for LINK?', 'Send me your offer',
    'I bid 3.75 PSI', 'Mt. Gox', 'Pass', 'Coinbase/Kraken/Bullish', 'Mt.Gox', 'Cash item', 'Always hit the moon', 'I bid 1000000000 PSI',
    'buy Bitcoin:3', 'I can pay 100.00 CPL', 'Great trade. GG!',
    'Trade DOT to @alice', 'DOT and LINK for my ETH?', 'Which token do we use?',
    'Earn CPL in a free game', 'What is your bid?', '/offer @bob Hive 20 for EOS BTC:3',
    'Nice assets. Let’s make a deal!', 'Every class has a chance.', 'I’m passing',
    'Join us at table #3', 'I hit doubles!', '100% 🚀🚀🌕', '👩‍🚀', '🎲', '¡Buen juego!',
    'sell Bitcoin 3', 'I can sell my last shares.', '1:00 left', 'I want to trade with @alice',
    ...PIECES,
    ...BOARD.flatMap(tile => [tile.name, tile.symbol, 'Want to buy my ' + tile.name + '?']),
    ...founders.flatMap(person => [person.full, person.nick, person.coin]),
  ]
  for (const text of allowed.filter(Boolean)) assert.equal(chatProblem(text), '', text)
})

test('Malformed input fails locally and explanations never echo user data', () => {
  blocked([null, '', ' ', {}, 'x\nmessage', '\u200b', 'one\u202etwo', 'x'.repeat(361)])
  const personal = 'example-specific-name'
  for (const msg of ['https://' + personal, 'DM me ' + personal, 'iPhone ' + personal])
    assert.ok(!chatProblem(msg).includes(personal))
})

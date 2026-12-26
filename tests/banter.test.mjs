import assert from 'node:assert/strict'
import test from 'node:test'
import { BOARD, applyAction, createGame, createIpoGame } from '../src/engine.js'
import { addressesCharacter, replyToChat } from '../src/banter.js'
import { founders } from '../src/founders.js'

const game=(rounds=12,options={})=>createGame(['You','Bot'],rounds,options)
const ask=(text,state,options={})=>replyToChat({text,state,seat:1,profile:{nick:'Vitalik'},...options})

test('each portrait has a sourced milestone and a distinct offline voice',()=>{
  const s=game()
  assert.equal(founders.length,17)
  assert.equal(new Set(founders.map(f=>f.nick)).size,founders.length)
  for(const f of founders){
    assert.ok(Number.isInteger(f.year) && f.entry && f.bio && f.coin && f.full)
    assert.ok(f.sources.length && f.sources.every(src=>src.label && new URL(src.url).protocol==='https:'))
  }
  for(const text of ['Hello!', 'Tell me a joke', 'Hmm.']){
    const lines=founders.map(profile=>ask(text,s,{profile}))
    assert.equal(new Set(lines).size,founders.length)
    assert.ok(!lines.includes(ask(text,s,{profile:{nick:'Unknown'}})))
  }
})

test('addressing a character distinguishes the two Gavins and avoids matching ordinary words',()=>{
  const recipients=text=>founders.filter(f=>addressesCharacter(text,f)).map(f=>f.nick)
  for(const f of founders){
    assert.deepEqual(recipients('@'+f.nick.toLowerCase()+', hello!'),[f.nick])
    assert.deepEqual(recipients('Hi '+f.full),[f.nick])
  }
  assert.deepEqual(recipients('How do I get back to the Moon?'),[])
  assert.deepEqual(recipients('Hey Gavin, it’s your turn!'),['Gavin'])
  assert.deepEqual(recipients('Gavin Wood, how do I make an offer?'),['Gav'])
  assert.deepEqual(recipients('Who goes next, Andresen?'),['Gavin'])
  assert.deepEqual(recipients('Can we trade, Wood?'),['Gav'])
  assert.deepEqual(recipients('Your turn, Pieter.'),['sipa'])
  assert.deepEqual(recipients('What do you think, Olaoluwa?'),['roasbeef'])
  assert.deepEqual(recipients('Obi, any offers?'),['Obi'])
  assert.deepEqual(recipients('Has anyone seen my mobile?'),[])
})

test('banter refers to the enhanced board, historical decks, and Rocket flight',()=>{
  const s=game()
  assert.match(ask('How much is the Block Reward?',s),/Block Reward.*45/)
  assert.match(ask('How does the SEC space work?',s),/SEC.*jail/i)
  assert.match(ask('How does the Community deck work?',s),/Chance and Community.*nine/)
  assert.match(ask('What is Rocket to the Moon?',s),/The Moon.*no Block Reward/)
  assert.match(ask('What is rent at Mt. Gox?',s),/Mt\. Gox/)
  assert.match(ask('How does staking work?',s),/all three unencumbered/)
  assert.match(ask('How do I get a hub?',s),/Validator hub/)
  assert.match(ask('How does an IPO work?',createIpoGame(['You','Bot'],12)),/eligible network|all three active networks/)
})

test('banter reflects rolled order, enhanced dividends, and real mortgage amounts',()=>{
  let s=game(0,{openingRoll:true})
  s=applyAction(s,{type:'roll',dice:[3,4]})
  s=applyAction(s,{type:'roll',dice:[6,5]})
  assert.match(ask('Who won the opening roll?',s),/I won the opening roll/)
  assert.match(ask('Can I trade before I roll?',s),/Roll first/)
  assert.match(ask('When do dice roll on idle?',s),/seven seconds/)
  assert.match(ask('Can I pay bail?',s),/even roll.*odd roll/i)
  assert.match(ask('How do Chance cards work?',s),/first.*last/)
  assert.match(ask('How do doubles work?',s),/Cold Storage.*Double Spend Attack|Double Spend Attack.*Cold Storage/)
  assert.match(ask('What does Lose Keys do?',s),/Cold Storage/)
  s.tiles[1]={owner:0,basis:BOARD[1].price,level:0,shares:[80,0],pool:80}
  assert.match(ask('Can I mortgage BitShares?',s),/42 credits.*47/)
  s.tiles[1].mortgaged=true
  assert.match(ask('What is rent on BitShares?',s),/mortgaged|redeems/)
  s.tiles[1]={owner:1,basis:80,level:0,shares:[5,80],pool:108}
  assert.match(ask('Can I mortgage BitShares?',s),/can’t be mortgaged.*80 shares.*no other player/)
  assert.match(ask('What is rent on BitShares?',s),/dividend/)
})

test('fictional table banter does not echo unrelated prompts or offer financial advice',()=>{
  const s=game()
  assert.match(ask('Are you really Vitalik?',s),/fictional/i)
  assert.match(ask('What should I invest in with real money?',s),/advice|outside this table/i)
  assert.doesNotMatch(ask('<script>malicious marker</script>',s),/malicious marker/)
  const a=ask('Hello!',s)
  const history=[{seat:1,text:a}]
  assert.notEqual(ask('Hello!',s,{history}),a)
})

test('answers use the active route, pairs, featured color, taxes and legacy groups',()=>{
  const s=game(0,{openingRoll:true})
  assert.match(ask('Which set is Peercoin in?',s),/Copper.*pair.*Peercoin.*Litecoin/)
  assert.match(ask('Which assets are in the Cobalt group?',s),/Cobalt.*pair.*Bitcoin Cash.*Bitcoin/)
  assert.match(ask('How do I stake Hive?',s),/Light blue.*trio.*BitShares.*Hive.*EOS/)
  assert.match(ask('What is the featured color?',s),/Copper.*50%/)
  assert.match(ask('How do I list a network?',s),/one IPO.*80 shares.*20.*pool/)
  assert.match(ask('How much does gas cost?',s),/75 credits/)
  s.players[0].balance=357
  assert.match(ask('What is my income tax?',s),/10%.*100.*36/)
  s.players[0].balance=2500
  assert.match(ask('What is my income tax?',s),/would be 100/)
  assert.match(ask('What is the next space?',s),/Peercoin/)
  assert.match(ask('What is 2 spaces ahead?',s),/Community/)
  delete s.route
  assert.match(ask('Which set is Peercoin in?',s),/all three unencumbered/)
  assert.match(ask('What is the next space?',s),/BitShares/)
  assert.match(ask('How much is the gas fee?',s),/earlier board/)
})

test('market banter distinguishes the spot price, lot quotes and the last pooled share',()=>{
  const s=createIpoGame(['You','Bot'],0,{openingRoll:true})
  assert.match(ask('How do I build on Hive?',s),/80 shares in each network/)
  assert.match(ask('What if I unstake?',s),/recover 80%.*pool keeps.*20%/)
  assert.match(ask('Can I buy 5 shares of Hive?',s),/80 shares.*inventory is 20.*1\.575.*Buying 5 costs 11/)
  assert.match(ask('Can I sell 5 shares of Hive?',s),/Selling 5 returns 6 credits/)
  assert.match(ask('Can I buy 20 shares of Hive?',s),/up to 19/)
  assert.match(ask('What about Bullish shares?',s),/sold as a whole/)
  assert.match(ask('How does an AMM work?',s),/Buying.*up.*selling lowers.*20%/)
  assert.match(ask('Can I host an ICO without a node?',s),/one ICO per turn.*No nodes required/)
  assert.match(ask('Do I earn dividends?',s),/bank.*unsold shares/)
  assert.match(ask('Can I buy shares?',game()),/player IPOs/)
})

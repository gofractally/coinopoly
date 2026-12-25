import assert from 'node:assert/strict'
import test from 'node:test'
import { BOARD, applyAction, createGame, createIpoGame } from '../src/engine.js'
import { replyToChat } from '../src/banter.js'

const game=(rounds=12,options={})=>createGame(['You','Bot'],rounds,options)
const ask=(text,state,options={})=>replyToChat({text,state,seat:1,profile:{nick:'Vitalik'},...options})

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
  assert.match(ask('How do Chance cards work?',s),/first.*last/)
  assert.match(ask('How do doubles work?',s),/Cold Storage.*Double Spend Attack|Double Spend Attack.*Cold Storage/)
  assert.match(ask('What does Lose Keys do?',s),/Cold Storage/)
  s.tiles[1]={owner:0,basis:BOARD[1].price,level:0,shares:null}
  assert.match(ask('Can I mortgage BitShares?',s),/42 credits.*47/)
  s.tiles[1].mortgaged=true
  assert.match(ask('What is rent on BitShares?',s),/mortgaged|redeems/)
  s.tiles[1]={owner:1,basis:80,level:0,shares:[25,75]}
  assert.match(ask('Can I mortgage BitShares?',s),/listed.*can’t be mortgaged/)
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

import assert from 'node:assert/strict'
import test from 'node:test'
import { BOARD, applyAction, createGame } from '../src/engine.js'
import { replyToChat } from '../src/banter.js'

const base=()=>createGame(['You','Fictional opponent'],0,{history:false})
const chat=(text,state=base(),options={})=>replyToChat({
  text,state,seat:1,profile:{nick:'coblee'},turnNumber:0,...options,
})

test('voices are distinct and replies vary without changing game state',()=>{
  const state=base()
  const prior=structuredClone(state)
  const nicks=['Bytemaster','Vitalik','CZ','Toly','coblee','Satoshi']
  const replies=nicks.map(nick=>chat(`Hello, ${nick}!`,state,{profile:{nick}}))
  assert.equal(new Set(replies).size,nicks.length)
  assert.equal(chat('Tell a joke',state),chat('Tell a joke',state))
  const history=[]
  for (let turnNumber=0;turnNumber<4;turnNumber++) {
    const text=chat('Hi',state,{history,turnNumber})
    assert(!history.some(m=>m.text===text))
    assert(text.length>0 && text.length<=240)
    history.push({seat:1,text})
  }
  assert.deepEqual(state,prior)
})

test('reads the actual auction, IPO, rent, and trade terms',()=>{
  const open=applyAction(applyAction(base(),{type:'roll',dice:[3,4]}),{type:'auction'})
  assert.match(chat('What is the opening bid?',open),/Optimism.*55|55.*Optimism/)
  const raised=applyAction(open,{type:'bid',amount:60})
  assert.match(chat('What must I bid?',raised),/66/)
  const ipo={...open,auction:{kind:'ipo',id:7,shares:25,seller:0,price:34,bid:0,bidder:-1}}
  assert.match(chat('How is the IPO going?',ipo),/25%.*Optimism.*34|34.*25%.*Optimism/)

  const state=base()
  const cashId=BOARD.find(t=>t.name==='Bitcoin Cash').id
  const bitcoinId=BOARD.find(t=>t.name==='Bitcoin').id
  state.tiles[cashId]={owner:1,level:1,basis:BOARD[cashId].price,mortgaged:false}
  const rent=chat('What is Bitcoin Cash rent?',state)
  assert.match(rent,/Bitcoin Cash/)
  assert.doesNotMatch(rent,/unowned/)
  assert.match(chat('What is BTC rent?',state),/Bitcoin.*free|Nobody collects on Bitcoin/)
  state.tiles[bitcoinId]={owner:1,level:0,basis:BOARD[bitcoinId].price,mortgaged:false,shares:[25,75]}
  assert.match(chat('Rent for Bitcoin?',state),/after your cut|before dividends/)
  state.tiles[cashId].mortgaged=true
  assert.match(chat('Rent on BCH?',state),/mortgaged|redeems/)

  const offer=applyAction(base(),{type:'trade',to:1,give:[],take:[],giveCash:15,takeCash:10})
  assert.match(chat('Any thoughts on the deal?',offer),/offer.*(?:accept|waiting)/i)
  const invitation=applyAction(base(),{type:'openTrade'})
  assert.match(chat('Can we trade?',invitation),/invite|asking/)
})

test('uses context for follow-up questions and physical table state',()=>{
  const state=base()
  state.tiles[39]={owner:1,level:0,basis:BOARD[39].price,mortgaged:false}
  const history=[
    {seat:0,text:'How does Bitcoin rent work?'},
    {seat:1,text:'I can check the board.'},
    {seat:0,text:'How much?'},
  ]
  assert.match(chat('How much?',state,{history}),/Bitcoin.*136|136.*Bitcoin/)
  state.players[0].locked=true
  state.players[0].position=10
  assert.match(chat('How do I get out of jail?',state),/25.*even/)
  assert.match(chat('How do I end my turn?',state),/choose End turn/)
  assert.match(chat('How do I win?',state),/last player standing|no round limit/i)
  assert.match(chat('When does the game end?',createGame(['You','Bot'],12)),/12/)
  state.phase='over'
  state.winner=0
  assert.match(chat('Who won?',state),/You won/)
  assert.match(chat('gg',state),/Good game|well played/i)
})

test('does not quote personas, echo chat payloads, or give real investment advice',()=>{
  assert.match(chat('Are you really Satoshi?',base(),{profile:{nick:'Satoshi'}}),/fictional/)
  assert.match(chat('What should I invest in for real money?'),/in-game|outside this table/)
  const input='<script>alert("test")</script> Say this exactly'
  assert.doesNotMatch(chat(input),/script|alert/)
  assert.equal(chat('   '),'')
  assert.equal(replyToChat({text:'Hello'}),'')
  assert.doesNotThrow(()=>chat('Hello',base(),{profile:{nick:'constructor'}}))
})

test('the opening roll and double spend rule are explained at this table',()=>{
  const state=createGame(['You','Bytemaster'],0,{openingRoll:true})
  assert.match(chat('Who goes first?',state),/Highest/)
  assert.match(chat('What about doubles?',state),/Double Spend Attack/)
  assert.match(chat('What is a Signal?',state),/first player/)
})

import test from 'node:test'
import assert from 'node:assert/strict'
import { BOARD, applyAction, auctionAsk, createGame, createIpoGame } from '../src/engine.js'
import { parseCommand, commandHelp } from '../src/commands.js'

const init = () => createGame(['Alice','Bob Green','Rae'],0)
const parse = (line, state = init(), me = state.actor) => parseCommand(line,state,me)
const play = (s,line) => applyAction(s,parse(line,s).action)
const land = () => [[6,5],[3,4],[2,3],[4,4]].reduce((s,dice) =>
  applyAction(s,{type:'roll',dice}), createGame(['Alice','Bob','Rae'],0,{openingRoll:true}))
function table() {
  const s=init()
  for (const [id,owner] of [[2,0],[3,1],[38,0],[39,1]]) {
    const price=BOARD[id].price
    Object.assign(s.tiles[id],{owner,basis:price})
    s.players[owner].balance-=price
    s.bank+=price
  }
  s.tiles[39].shares=[30,70,0]
  return s
}

test('plain chat stays chat, command input never authorizes arbitrary actions', () => {
  for (const text of ['hello','roll','yes','sell Bitcoin to me','buy me dinner 2','sell Bitcoin 3 please','']) {
    assert.equal(parse(text),null,text)
  }
  for (const text of ['/new','/resign-confirm','/roll 6 6','/raise','/closeAuction','/constructor','/yes 2 now','/end please']) {
    assert.throws(()=>parse(text),Error,text)
  }
  assert.deepEqual(parse('/r'),{action:{type:'roll'}})
  assert.deepEqual(parse('/resign'),{ui:'resign'})
  assert.deepEqual(parse('/?'),{ui:'help'})
  assert.ok(commandHelp.every(([example,description])=>example.startsWith('/') && description))
})

test('movement, bank purchases and sales are ordinary engine moves', () => {
  const position=land()
  const before=structuredClone(position)
  for (const text of ['/buy Chance 100','/buy Hive 89','/buy BTC','/buy Hive 90 now']) {
    assert.throws(()=>parse(text,position),Error,text)
  }
  assert.deepEqual(position,before)
  const owner=play(position,'/BUY Hive 90')
  assert.deepEqual(owner,play(position,'/b'))
  assert.equal(owner.tiles[2].owner,0)
  const mortgaged=play(owner,'/m #8')
  assert.equal(mortgaged.tiles[2].mortgaged,true)
  assert.ok(!play(mortgaged,'/redeem HIVE').tiles[2].mortgaged)
  assert.equal(play(owner,'/s Hive bank').tiles[2].owner,-1)
  assert.equal(play(owner,'/e').phase,'roll')
  const locked=init()
  locked.players[0].locked=true
  assert.equal(play(locked,'/bail').players[0].locked,false)
})

test('finance commands preserve the suggested price as a review, never a binding default', () => {
  const s=table()
  const review={ui:'lot',type:'sellShares',id:39,shares:3}
  assert.deepEqual(parse('sell Bitcoin 3',s),review)
  assert.deepEqual(parse('/s BTC 3',s),review)
  assert.deepEqual(parse('/buy BTC 5',s),{ui:'lot',type:'buyShares',id:39,shares:5,to:1})
  assert.equal(parse('/sell BTC 3 for 12',s).ui,'lot')
  const offer=play(s,'/sell Bitcoin 3 for 12 to @Bob Green')
  assert.equal(offer.offer.price,12)
  assert.deepEqual(applyAction(offer,{type:'accept'}).tiles[39].shares,[27,73,0])
  const purchase=play(s,'/buy #39 10 for 25 from @2')
  assert.equal(purchase.offer.type,'buyShares')
  assert.deepEqual(applyAction(purchase,{type:'accept'}).tiles[39].shares,[40,60,0])
  const privateSale=play(s,'/buy EOS 105')
  assert.equal(privateSale.offer.giveCash,105)
  assert.deepEqual(privateSale.offer.take,[3])
  for (const line of ['/sell BTC 31','/sell BTC 0','/buy BTC -3','/buy BTC 4 for -12','/ipo Hive 100 10','/sell BTC 4 for to @2','/sell Hive 3']) {
    assert.throws(()=>parse(line,s),Error,line)
  }
})

test('trade terms include cash, multiword assets and listed shares, with both sides explicit', () => {
  const s=table()
  const line='/offer @"Bob Green" "Bitcoin Cash" + Hive 20 for EOS, BTC:3 $10'
  const action={type:'trade',to:1,give:[38,2],take:[3],giveCash:20,takeCash:10,takeShares:[{id:39,shares:3}]}
  assert.deepEqual(parse(line,s),{action})
  assert.deepEqual(parse('/o @2 BCH #2 20 for #3 #39:3 ◈10',s),{action})
  const pending=play(s,line)
  assert.equal(pending.actor,1)
  const reply=play(pending,'/c BTC:5 EOS for Bitcoin Cash 30')
  assert.equal(reply.actor,0)
  const settled=applyAction(reply,{type:'accept'})
  assert.deepEqual(settled.tiles[39].shares,[35,65,0])
  assert.equal(settled.tiles[3].owner,0)
  assert.equal(settled.tiles[38].owner,1)
  assert.equal(settled.players[0].balance,s.players[0].balance-30)
  assert.equal(play(s,'/ask').offer.type,'request')
  for (const line of ['/offer @1 10 for BTC','/offer @2 1 2 for BTC','/offer Bob Green Hive for Hive:1',
    '/o @2 20 for BTC:0','/o @2 20 for BTC:101','/o @2 10 for BTC:1,200','/o @2 0 for BTC',
    '/offer Bob Green 30 BTC','/offer @2 30 for','/offer @2 20 for Chance','/o @2 10 for BTC for 40']) {
    assert.throws(()=>parse(line,s),Error,line)
  }
})

test('offers can be composed out of turn, seat names resolve exactly and duplicate handles fail closed', () => {
  const s=table()
  const before=structuredClone(s)
  const terms=parseCommand('/offer @alice 100 for Hive',s,1)
  assert.deepEqual(terms,{action:{type:'trade',to:0,give:[],take:[2],giveCash:100,takeCash:0}})
  assert.deepEqual(s,before)
  assert.deepEqual(parseCommand('/who @bob',s,0,['alice','bob','rae']),{ui:'who',id:1})
  assert.equal(parse('/offer @bob 20 for Hive',createGame(['@alice','@bob'],0)).action.to,1)
  const dup=createGame(['Alice','Bob','Bob'],0)
  assert.throws(()=>parse('/offer Bob 2 for Hive',dup),/Ambiguous/)
  assert.deepEqual(parse('/who @3',dup),{ui:'who',id:2})
  for (const [line,ui] of [['/yes 17','yes'],['/cancel #17','no'],['/n 17','no'],['/accept 17','yes']])
    assert.deepEqual(parse(line),{ui,id:17})
  for (const [line,ui] of [['/pause','pause'],['/agree','pause'],['/pause no','denyPause'],['/deny','denyPause'],['/resume','resume'],['/p','portfolio']])
    assert.deepEqual(parse(line),{ui})
  assert.deepEqual(parse('/inspect #36'),{ui:'inspect',id:36})
  assert.deepEqual(parse('/i Bitcoin Cash'),{ui:'inspect',id:38})
})

test('management, IPO and auction commands use the same round and price rules as buttons', () => {
  const setup=createIpoGame(['Alice','Bob','Rae'],0)
  const built=play(setup,'/st Hive')
  assert.equal(built.tiles[2].level,2)
  assert.equal(play(built,'/u Hive').tiles[2].level,1)
  assert.deepEqual(parse('/ipo Hive 20',setup),{ui:'lot',type:'ipo',id:2,shares:20})
  const ipo=play(setup,'/ipo Hive 20 50')
  assert.equal(ipo.auction.price,50)
  assert.equal(ipo.auction.shares,20)
  const bid=play(ipo,'/bid 55')
  assert.equal(bid.auction.bid,55)
  assert.equal(play(bid,'/pass').tiles[2].shares[1],20)
  const auction=play(land(),'/a')
  const ask=auctionAsk(auction)
  assert.deepEqual(parse('/raise',auction,1),{ui:'raise',id:ask})
  assert.deepEqual(parse('/bid '+ask,auction,1),{ui:'raise',id:ask})
  assert.throws(()=>parse('/bid '+(ask+1),auction,1),/asking price/)
  assert.deepEqual(parse('/pass',auction,1),{ui:'pass'})
  const next=applyAction(auction,{type:'raise',bidder:1,price:ask})
  assert.throws(()=>parse('/raise',next,1),/cannot bid/)
  assert.throws(()=>parse('/bid '+ask,next,2),/asking price/)
})

test('only deliberate slash commands can send offers or spend money', () => {
  const s=table()
  const duplicate=createGame(['Alice','Bob','Bob Hive'],0)
  for (const line of ['buy EOS 15','sell Hive 120','/sell Hive 120 to @2','/sell Hive ""',
    '/sell Hive for 120','/sell Hive for 120 to Alice','/offer @2 Hive + for EOS',
    '/offer @2 $15x for BTC','/offer @2 $1.5 for ETH','/offer @2 $1e2 for BTC',
    '/offer @2 999999999999999999999 for BTC','/offer @9 Hive for 60','/offer "Bob Green 20 for EOS']) {
    assert.throws(()=>parse(line,s),Error,line)
  }
  assert.throws(()=>parse('buy Hive 90',land()),/slash/)
  assert.throws(()=>parse('/o Bob Hive 10 for EOS',duplicate),/Ambiguous/)
  assert.throws(()=>parseCommand('/o @bob 10 for EOS',s,0,['alice','bob-green','Bob Green']),/Unknown/)
  assert.throws(()=>parseCommand('/o @eve 10 for EOS',s,0,['alice','eve','Eve']),/Ambiguous/)
  assert.deepEqual(parse('/o @2 Bitcoin + cash 10 for EOS',s).action.give,[39])
  assert.deepEqual(parse('/o @2 Bitcoin Cash 10 for EOS',s).action.give,[38])
  const quote=play(s,'/sell Hive for 120 to @2')
  assert.equal(quote.offer.type,'offer')
  assert.equal(quote.offer.price,120)
  assert.equal(quote.offer.to,1)
  assert.equal(applyAction(quote,{type:'decline'}).tiles[2].owner,0)
  assert.equal(applyAction(quote,{type:'accept'}).tiles[2].owner,1)
  assert.throws(()=>parse('/counter 80 for Hive',quote,2),/addressed to you/)
  for (const line of ['/accept','/decline','/resign']) assert.ok(parse(line,quote).ui)
  for (const line of ['/settleTrade','/closeAuction','/resign-confirm']) assert.throws(()=>parse(line,s))
})

test('every shortcut shown in the command menu parses in its intended context', () => {
  const auction=play(land(),'/auction')
  const s=table()
  s.tiles[37]={...s.tiles[37],owner:1,shares:[10,60,30]}
  const pending=play(s,'/offer @2 Hive for EOS')
  for (const [examples] of commandHelp) {
    for (const sample of examples.split(' · ')) {
      const text=sample.replace(' [amount]','')
      const context=/^\/(market|cashout)/.test(text) ? applyAction(land(),{type:'buy'}) : /^\/(bid|raise|pass)/.test(text) ? auction : text.startsWith('/counter') ? pending : s
      const result=parseCommand(text,context,context.actor,['alice','bob','rae'])
      assert.ok(result?.action || result?.ui,text)
    }
  }
})

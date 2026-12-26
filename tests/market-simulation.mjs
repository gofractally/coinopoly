import * as e from '../src/engine.js'
import assert from 'node:assert/strict'
let seed=587,step=0,ended=0,restructures=0,counters={}
const random=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/2**32)
const pick=xs=>xs[Math.floor(random()*xs.length)]
const die=()=>Math.floor(random()*6)+1
const choose=(s,moves)=>{
 if (s.phase==='roll'||s.phase==='order')return{type:'roll',dice:[die(),die()]}
 if (s.phase==='auction')return random()<.35 ? moves.at(-1) : pick(moves)
 if (s.phase==='offer')return random()<.75 ? moves[0]:moves.at(-1)
 if (s.maxRounds===0&&s.players.length>2&&s.round>12&&random()<.01)return{type:'resign'}
 if (s.phase==='buy'&&random()<.8)return pick(moves.filter(m=>m.type==='buy'||m.type==='auction'))
 if (s.phase==='end'&&random()<.4)return{type:'end'}
 const stake=moves.find(m=>m.type==='stake')
 if(stake&&random()<.5)return stake
 const choices=moves.filter(m=>m.type.endsWith('Market'))
 const op=random()<.5&&choices.length?pick(choices):pick(moves)
 const options=[]
 if(op.type==='buyMarket'||op.type==='sellMarket'){
   for(let k=1;k<100;k++) {
    const price=e.marketCost(s,op.id,k)
    if(op.type==='buyMarket'&&price&&price<=s.players[s.actor].balance&&price+s.bank<s.players.length*1000)options.push(k)
    if(op.type==='sellMarket'&&k<=e.sharesOf(s,op.id,s.actor)&&e.marketProceeds(s,op.id,k)>0)options.push(k)
   }
   return{...op,shares:pick(options)}
 }
 return op
}
function valid(s,p,a) {
 if(s.bank+s.players.reduce((v,x)=>v+x.balance,0)!==1000*s.players.length)throw Error('credit loss')
 if(s.players.some(x=>x.balance<0||!Number.isSafeInteger(x.balance)))throw Error('negative balance')
 const reserve=e.availableBank(s)
 if(reserve<0||!Number.isSafeInteger(reserve))throw Error('negative available '+reserve)
 let liquid=0
 for(let id=0;id<40;id++){
  const t=s.tiles[id],old=p.tiles[id]
  if(t.owner>=0&&s.players[t.owner].out)throw Error('owner out '+id)
  if(!t.pool)continue
  const n=e.marketShares(s,id)
  if(n<1||n>99)throw Error('pool shares '+n)
  const k=n*t.pool,prev=e.marketShares(p,id)*old.pool
  if(old.pool&&k<prev)throw Error('k decreased on '+a.type)
  if(old.pool&&t.shares.some((v,i)=>p.players[i].out&&v))throw Error('retired shares')
  if(old.pool&&t.shares.some((v,i)=>v!==old.shares[i])&&(a.type==='resign'||a.type==='roll')) {
    restructures++
    assert.equal(e.marketShares(p,id),n)
    assert.equal(old.pool,t.pool)
  }
  if(!t.shares[t.owner]||t.shares.some((v,i)=>v<0||(v>=80&&i!==t.owner)||!!s.players[i].out&&v>0))throw Error('owner mismatch')
  if(!t.mortgaged)liquid+=Math.ceil(e.poolCash(s,id))+t.level*e.boardFor(s)[id].price*.4
 }
 if(s.bank<liquid)throw Error('drained callable reserves')
}
for(let game=0;game<Number(process.argv[2]||100);game++) {
 let n=2+(game%3)
 let s=(game%2?e.createIpoGame:e.createGame)(['A','B','C','D'].slice(0,n),game%4===0?12:0,{openingRoll:true,history:false})
 for(let i=0;i<500;i++) {
  if(s.phase==='over'){ended++;break}
  const moves=e.legalActions(s), action=choose(s,moves),previous=s
  counters[action.type]=(counters[action.type]||0)+1
  try{
   s=e.applyAction(s,action)
   valid(s,previous,action)
   step++
  } catch(error) {
   console.log({step,game,i,phase:previous.phase,action,seed})
   console.log(previous.log.slice(-6),s.log.slice(-6))
   console.log('pre',previous.bank,e.availableBank(previous),previous.players.map(p=>p.balance))
   console.log('post',s.bank,e.availableBank(s),s.players.map(p=>p.balance))
   throw error
  }
 }
}
console.log({step,ended,restructures,counters})

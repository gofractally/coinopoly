// Run with node tools/measure-signed.mjs [samples per setting]. Fresh random signed games.
import {practice} from '../src/protocol.js'
import {replay} from '../src/receipts.js'
import {botAction} from '../src/engine.js'
// Advance a virtual clock only when all simulated bidders have stopped.
let now=0
Object.defineProperty(performance,'now',{value:()=>now})
const size=x=>Buffer.byteLength(JSON.stringify(x))
for(const seats of [2,4]) for(const maxRounds of [12,0]) for(let i=0;i<Number(process.argv[2]||3);i++) {
  const names=Array.from({length:seats},(_,i)=>'Seat '+(i+1))
  const game=await practice({names,maxRounds,openingRoll:true,idleSeconds:120})
  try {
    while(game.state.phase!=='over') {
      const action=botAction(game.state)
      if(action.type==='raise') await game.raise(action.bidder,action.price)
      else if(action.type==='closeAuction') { now+=7000; await game.closeAuction() }
      else await game.play(action)
    }
    await game.exit()
    const bundle=game.export()
    const {data,proof}=await replay(bundle)
    console.log(JSON.stringify({seats,maxRounds,round:data.state.round,rolls:data.rolls,seq:proof.sequence,
      state:size(data.state),signedData:size(data),proof:size(proof),dataAndProof:size({data,proof}),bundle:size(bundle),
      balances:proof.balances}))
  } finally { game.close() }
}

// Public escrow is paid before the roster exists. Only a fresh on-chain
// record can turn a Home invitation into a confirmation of that deposit.
import { termsId } from './receipts.js'

const check=(ok,message)=>{ if(!ok) throw Error(message) }
const same=(a,b)=>Array.isArray(a) && a.length===b.length && a.every((v,i)=>v===b[i])

export function paidOptions(row) {
  const amount=Number(row.ante)
  check(Number.isSafeInteger(amount*4) && amount>0 && String(amount)===row.ante,'Invalid public ante.')
  return {token:String(row.token),tokenId:row.token,ante:amount,anteUnits:row.ante,
    funded:true,maxRounds:0,openingRoll:true,idleSeconds:120}
}

export async function paidTable(wallet,me,id,names,offered) {
  check(/^[0-9a-f]{64}$/.test(id) && names.includes(me) && new Set(names).size===names.length,
    'Invalid paid table or roster.')
  const requireRow=row=>{
    check(row?.id===id && row.seats===names.length && same(row.accounts,names),
      'The paid seats do not match these players.')
    const rules=paidOptions(row)
    check(!offered.earn && Object.keys(rules).every(k=>offered[k]===rules[k]),
      'This invitation does not match the paid table terms.')
    return row
  }
  const requireFull=row=>{
    check(row.status==='full' && row.remaining>0,'This table closed. Check your deposits in Lobby.')
    return row
  }
  const first=requireFull(requireRow(await wallet.stake(id)))
  check(!first.confirmed && !first.session,'A connection has already been confirmed. Check the table in Lobby.')
  const seats=await Promise.all(names.map(async name=>(await wallet.resolve(name)).account))
  const mine=names.indexOf(me)
  const checkIdentity=info=>{
    check(info.user===me && info.account===seats[mine],'Your Home account changed.')
    return info
  }
  const pending=async session=>{
    const row=requireRow(await wallet.stake(id))
    check(!row.session || row.session===session,'This deposit belongs to another session. Check Lobby.')
    return row
  }
  let activated=''
  // Only the existing table protocol uses this narrow adapter. There is no
  // fallback to a wallet transfer if a player disconnects or a query fails.
  return {
    ...wallet,
    stakeId:id,
    async info(session=''){
      const info=checkIdentity(await wallet.info(session))
      if (!session || activated===session) return info
      const row=await pending(session)
      if(row.status==='active'){
        check(row.session===session,'Session does not match your paid seat.')
        const latest=info.room ? info : checkIdentity(await wallet.info(session))
        check(latest.room?.session===session,'Waiting for ledger confirmation. Refresh to retry.')
        activated=session
        return latest
      }
      requireFull(row)
      check(!info.room,'A different escrow already uses this session.')
      return {...info,stakeConfirmations:row.confirmed}
    },
    async join(terms){
      check(same(terms.accounts,seats) && terms.token===first.token && terms.ante===first.ante,
        'Players or ante changed. No funds moved.')
      const session=await termsId(terms)
      const info=checkIdentity(await wallet.info(session))
      check(terms.network===info.network && !info.room,'Check the network and session before confirming.')
      const row=requireFull(await pending(session))
      check(!(row.confirmed & (1<<mine)),'You already confirmed this session.')
      return wallet.activate(id,terms)
    },
  }
}

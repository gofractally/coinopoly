import {boardFor, rentForCount, rentSchedule} from './engine.js'

// Count the target once, and only as a projected acquisition while unowned.
// An IPO changes the shareholder mix, not the operator or the visitor's rent.
export function assetTerms(state,id,buyer) {
  const BOARD=boardFor(state)
  const asset=BOARD[id], tile=state.tiles[id]
  const projected=tile.owner<0 && Number.isInteger(buyer) && buyer>=0
  const operator=projected?buyer:tile.owner
  const members=BOARD.filter(t=>t.kind===asset.kind && t.group===asset.group)
  const active=members.filter(t=>{
    const d=state.tiles[t.id]
    return (projected && t.id===id) || (operator>=0 && d.owner===operator && !d.mortgaged)
  })
  const count=active.length
  const pool=asset.kind==='pool', network=asset.kind==='property'
  const hot=network && asset.group===state.hotGroup
  // A pool is quoted per pip so a previous roll never changes the projection.
  const fee=(n,level=0)=>rentForCount(state,id,n,level,pool?1:7)
  const actual=tile.mortgaged?0:fee(count,tile.level)
  const rows=[]
  function cell(label,value,n,level=0) {
    return {label,value,current:!tile.mortgaged && n===count && level===tile.level}
  }
  if(network) {
    const [full,...builds]=rentSchedule(state,id)
    const size=members.length
    const plain=[cell(hot?'1 in set':'Base rent',fee(1),1)]
    if(size===3)plain.push(cell('2 in set',fee(2),2))
    rows.push([...plain,cell('Full set',full,size)])
    rows.push(builds.map((value,i)=>cell(['1 node','2 nodes','3 nodes','4 nodes','Hub'][i],value,size,i+1)))
  } else {
    const labels=pool?['1 pool','Both pools']:['1 active','2 active','3 active','All 4']
    rows.push(labels.map((label,i)=>cell(label,fee(i+1),i+1)))
  }
  return {members,active,count,actual,rows,projected,pool,hot}
}

export function rateTable(terms) {
  const row=(cells,index)=>'<dl aria-label="'+(index?'Rent with a complete staked set':terms.pool?'Pool fees by dice roll':'Credits per visit')+'">'+
    cells.map(c=>'<div'+(c.current?' aria-current="true"':'')+'><dt>'+c.label+'</dt><dd>'+c.value+(terms.pool?'× roll':'')+'</dd></div>').join('')+'</dl>'
  return '<div class="rate-table">'+terms.rows.map(row).join('')+'</div>'
}

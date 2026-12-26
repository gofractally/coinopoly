import assert from 'node:assert/strict'
import test from 'node:test'
import { claimReview } from '../src/claim-review.js'

const session = 'a'.repeat(64)
const hash = 'b'.repeat(64)
const current = {
  session,hash,sequence:17,token:1,ante:'500',status:'disputed',responded:1,
  balances:[400,1000,600],payouts:['0','0','0'],deadline:Math.floor(Date.now()/1000)+300,
}
const helpers = {
  html: text => String(text).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('"','&quot;'),
  format: units => {
    assert.equal(typeof units,'string')
    return units
  },
  btn: (action,label,_icon,_style,fields) => '<button data-do="'+action+'" '+fields+'>'+label+'</button>',
}
const render = (room={}, extra={}) => claimReview({
  me:1,names:['alice','bob','charlie'],room:{...current,...room},...extra,
},helpers)
const amounts = text => [...text.matchAll(/<b>(\d+)<\/b>/g)].map(m=>m[1])
const states = text => [...text.matchAll(/data-status="(\w+)"/g)].map(m=>m[1])

test('only disputed and settled escrow rooms have a claim review',()=>{
  for(const status of ['active','lobby','cancelled',undefined])assert.equal(render({status}),'')
  assert.equal(claimReview({},helpers),'')
})

test('every seat sees the same submitted cash, confirmations and estimates, even with different local backups',()=>{
  const guest = render({}, { evidence:{sequence:23,hash:'c'.repeat(64)}, settlementBalances:[0,0,2000] })
  const host = render({}, { me:0 })
  for(const view of [guest,host]){
    assert.match(view,/Signed checkpoint <span>#17/)
    assert(view.includes('<code>'+hash+'</code>'))
    assert.match(view,/Proposed cash/)
    assert.match(view,/<td>1,000<\/td>/)
    assert.deepEqual(amounts(view),['300','750','450'])
    assert.deepEqual(states(view),['confirmed','pending','pending'])
    assert.match(view,/resets confirmations/)
  }
  assert.match(guest,/You have a newer checkpoint/)
  assert.match(guest,/data-do="confirmClaim"/)
  assert(guest.includes('data-session="'+session+'" data-sequence="17" data-hash="'+hash+'"'))
  assert.doesNotMatch(host,/confirmClaim/)
  assert.doesNotMatch(render({}, {me:-1}),/confirmClaim/)
  assert.match(render({}, {busy:true}),/disabled>Confirm this claim/)
})

test('starting balance requests explicitly confirm sequence zero with an empty hash',()=>{
  const html=render({sequence:0,hash:'',balances:[1000,1000,1000]})
  assert.match(html,/Equal starting balances/)
  assert.match(html,/data-sequence="0" data-hash=""/)
  assert.doesNotMatch(html,/Signed checkpoint/)
  assert.deepEqual(amounts(html),['500','500','500'])
})

test('the adjusted deadline takes priority and abandonment removes missing seats from the split',()=>{
  const frozen=render({responded:5,balances:[0,1000,0],ante:'5'}, { deadline:Date.now()-1000 })
  assert.deepEqual(states(frozen),['confirmed','abandoned','confirmed'])
  assert.deepEqual(amounts(frozen),['8','0','7'])
  assert.match(frozen,/Confirmation closed/)
  assert.doesNotMatch(frozen,/confirmClaim/)
  assert.deepEqual(states(render({deadline:1})),['confirmed','abandoned','abandoned'])
  assert.deepEqual(states(render({deadline:1},{deadline:Date.now()+60000})),['confirmed','pending','pending'])
})

test('settled amounts come directly from escrow, with no confirmation controls or invented exit history',()=>{
  const settled={status:'settled',deadline:0,payouts:['600','0','900'],responded:5}
  const view=render(settled)
  assert.deepEqual(amounts(view),settled.payouts)
  assert.deepEqual(states(view),['confirmed','abandoned','confirmed'])
  assert.doesNotMatch(view,/confirmClaim|countdown|Estimate|Joint exit/)
  const unanimous={...settled,responded:7,payouts:['300','750','450']}
  assert.doesNotMatch(render(unanimous),/Joint exit|Abandoned/)
  const joint=render(unanimous,{evidence:{hash,final:true}})
  assert.match(joint,/Joint exit/)
  assert.match(joint,/All players confirmed/)
  assert.doesNotMatch(joint,/confirmClaim|Abandoned|Pending/)
})

test('large unit quantities retain all digits and player names and token symbols are text',()=>{
  const view=render({ante:'3000000000000000000', balances:[0,1000,0]},
    {names:['<script>','bob','charlie'],asset:{symbol:'<img>'}})
  assert.deepEqual(amounts(view),['0','9000000000000000000','0'])
  assert.doesNotMatch(view,/<script>|<img>/)
  assert.match(view,/&lt;script>/)
  assert.match(view,/&lt;img>/)
})

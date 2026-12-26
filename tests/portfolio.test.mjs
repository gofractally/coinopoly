import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createIpoGame, applyAction } from '../src/engine.js'
import { portfolio, portfolioList } from '../src/portfolio.js'

const ui={num:String,html:String,glyph:()=>'',money:String}
function practice(){
  let state=createIpoGame(['First','Second'],0,{openingRoll:true})
  for(const dice of [[6,5],[3,4],[4,6]]) state=applyAction(state,{type:'roll',dice})
  return state
}

test('an owned network appears once, with its live quote and the 80% marker in both views',()=>{
  const state=practice()
  const sale=applyAction(state,{type:'sellMarket',id:2,shares:1})
  for(const render of [portfolio,portfolioList]){
    const initial=render(state,0,ui)
    assert.equal(initial.match(/data-id="2"/g).length,1)
    assert.equal(initial.match(/ownership majority/g).length,3)
    const updated=render(sale,0,ui)
    assert.equal(updated.match(/ownership majority/g).length,2)
    assert.match(updated,/--held:79%.*79%/)
  }
  const list=portfolioList(state,0,ui)
  assert.match(list,/1\.575 spot.*20 pooled/)
  assert.match(list,/ICO/)
  assert.doesNotMatch(list,/Other markets/)
})

test('other markets remain discoverable without claiming them as holdings',()=>{
  const state=practice()
  const second=portfolioList(state,1,ui)
  assert.match(second,/Network markets/)
  assert.equal(second.match(/--held:0%/g).length,3)
  assert.doesNotMatch(second,/Your holdings/)
  assert.doesNotMatch(portfolioList(state,1,{...ui,own:false}),/data-do="tile"/)
  const historical=createIpoGame(['A','B'],12)
  const whole=portfolioList(historical,0,ui)
  assert.equal(whole.match(/--held:100%/g).length,3)
  assert.match(whole,/Start IPO/)
  assert.doesNotMatch(whole,/pooled/)
})

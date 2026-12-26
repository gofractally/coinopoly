import test from 'node:test'
import assert from 'node:assert/strict'
import {chatGuard,createChatGuard,unavailable} from '../src/chat-guard.js'
import {applyReview,restoreReview} from '../src/chat-model.js'
import {registerHomeAI} from '../src/home-ai.js'

const saved={provider:'local',model:'chat-1',connection:'a'.repeat(32),identity:'previous device'}
const here={provider:'local',model:'chat-1',connection:'b'.repeat(32),ready:true,formats:['chat']}

function home(models) {
  const calls=[]
  registerHomeAI({
    state:()=>({user:'alex',session:8}),onState(){},
    async call(method,args) {
      calls.push({method,args})
      if(method==='ai_status')return JSON.stringify({ready:true,models})
      if(method==='ai_review')return 'job'
      if(method==='ai_poll')return JSON.stringify({state:'done',reply:JSON.stringify({choices:[{message:{content:'ALLOW'}}]})})
      throw Error('Unexpected call')
    },
  })
  return calls
}

test.afterEach(()=>{
  registerHomeAI(undefined)
  applyReview(null,'')
})

test('restore silently binds the saved provider and model to this device and session',async()=>{
  const calls=home([{...here,provider:'gemini'},here])
  const current=await restoreReview(saved)
  assert.equal(current.connection,here.connection)
  assert.equal(current.identity,JSON.stringify(['alex',8]))
  assert.deepEqual(calls,[{method:'ai_status',args:{}}])
  applyReview(current,'No spoilers')
  assert.equal(await chatGuard.check('Good roll'),'')
  assert.deepEqual(calls.map(c=>c.method),['ai_status','ai_status','ai_review','ai_poll'])
  assert.equal(calls[2].args.connection,here.connection)
  assert.equal(calls[2].args.policy,'No spoilers')
})

test('revoked, ambiguous and incompatible shares never cause a fallback or a permission prompt',async()=>{
  for(const models of [
    [],[{...here,provider:'claude'}],[{...here,model:'Chat-1'}],
    [{...here,ready:false}],[{...here,formats:['responses']}],
    [here,{...here,connection:'c'.repeat(32)}],
  ]) {
    const calls=home(models)
    const missing=await restoreReview(saved)
    assert.equal(missing.unavailable,true)
    assert.equal(missing.provider,saved.provider)
    assert.equal(missing.model,saved.model)
    assert.ok(!('connection' in missing) && !('identity' in missing))
    applyReview(missing,'No spoilers')
    assert.equal(chatGuard.failed,true)
    assert.equal(chatGuard.check('Good roll'),unavailable)
    assert.deepEqual(calls,[{method:'ai_status',args:{}}])
  }
})

test('local review retains dormant rules and works without Home',async()=>{
  const missing=await restoreReview(saved)
  assert.equal(missing.unavailable,true)
  const local=await restoreReview(null)
  assert.equal(local,null)
  applyReview(local,'No spoilers')
  assert.equal(chatGuard.policy,'No spoilers')
  assert.equal(chatGuard.check('Good roll'),'')
  assert.ok(chatGuard.check('https://example.com'))
})

test('suspending during account restoration cancels reviews and suppresses all messages',async()=>{
  const guard=createChatGuard(()=>new Promise(()=>{}))
  guard.configure(here,undefined,'Private rules')
  const pending=['First roll','Second roll','Third roll'].map(line=>guard.check(line))
  const version=guard.version
  guard.suspend()
  assert.ok(guard.version>version)
  assert.equal(guard.suspended,true)
  assert.equal(guard.failed,false)
  assert.equal(guard.model,null)
  assert.equal(guard.policy,'')
  assert.ok((await Promise.all(pending)).every(Boolean))
  assert.equal(guard.check('Good roll'),unavailable)
  // Even a link should not assign a strike under the wrong account.
  assert.equal(guard.check('https://example.com'),unavailable)
  guard.configure(null)
  assert.equal(guard.suspended,false)
  assert.equal(guard.check('Good roll'),'')
})

import assert from 'node:assert/strict'
import test from 'node:test'
import {createChatGuard} from '../src/chat-guard.js'
import {createChatBlocks} from '../src/chat-blocks.js'
import {moderator,peerKey,warningText} from '../src/chat-moderation.js'

function fixture(invoke){
  const blocks=createChatBlocks(), guard=createChatGuard(invoke)
  guard.configure({model:'chosen'},invoke,'No game spoilers')
  const feed=[], warnings=[], accept=moderator(guard,blocks)
  function receive(text,extra={},key='@bob'){
    return accept(key,text,{show:()=>feed.push(text),warn:n=>warnings.push(n),...extra})
  }
  return {blocks,guard,feed,warnings,receive}
}
test('three automatic replies, mute before a fourth queued call, persistent warning reasons and unblock', async()=>{
  const sent=[]
  const {blocks,feed,warnings,receive}=fixture(async(model,line,signal,policy)=>{
    assert.equal(policy,'No game spoilers')
    assert.equal(model.model,'chosen')
    assert(!signal.aborted)
    sent.push(line)
    return line.startsWith('Spoiler')?'BLOCK:POLICY':'ALLOW'
  })
  await Promise.all(['Spoiler one','Spoiler two','Spoiler three','No more checks'].map(text=>receive(text)))
  assert.deepEqual(warnings,[1,2,3])
  assert.match(warningText(3),/muted/)
  assert.deepEqual(sent,['Spoiler one','Spoiler two','Spoiler three'])
  assert.deepEqual(feed,[])
  assert.equal(blocks.list()[0].reasons[2].reason,'AI flagged a custom policy violation.')
  assert(blocks.blocked('@bob'))
  await receive('No more checks')
  assert.equal(sent.length,3)
  await receive('Nice play',{},'@carol')
  assert.deepEqual(feed,['Nice play'])
  blocks.unblock('@bob')
  await receive('Back again')
  assert.deepEqual(feed,['Nice play','Back again'])
})
test('lobby snapshot repetition, archived posts and outages cannot penalize senders', async()=>{
  const {blocks,warnings,receive}=fixture(async(_,line)=>line==='Quiet'?'BLOCK:LANGUAGE':'uncertain')
  await receive('Quiet',{id:'lobby:10',history:true})
  await receive('Quiet',{id:'lobby:11'})
  await receive('Quiet',{id:'lobby:11'})
  await receive('Hi',{id:'lobby:12'})
  assert.deepEqual(warnings,[1])
  assert.equal(blocks.list()[0].reasons[0].reason,'AI flagged language unsuitable for children.')
  blocks.unblock('@bob')
  await receive('Quiet',{id:'lobby:11'})
  assert.deepEqual(blocks.list(),[])
})
test('blocking is based on the verified roster, independent of a chosen display name',()=>{
  assert.equal(peerKey({introduction:{accounts:['alice','bob']},names:['A','@carol']},1),'@bob')
  assert.equal(peerKey({lan:true,names:['A','@bob']},1),'Guest:@bob')
  assert.equal(peerKey({names:['A','@bob']},1),'Guest:@bob')
})

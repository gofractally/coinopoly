import test from 'node:test'
import assert from 'node:assert/strict'
import { diceThrow, stillDice, upFace } from '../src/dice-motion.js'

const poses = stillDice([0,0])
const before = JSON.stringify(poses)
const key = 'b7a8c609'.repeat(8)

test('every signed face survives animated and instant throws and subsequent redraws', () => {
  for (let a=1;a<=6;a++) for (let b=1;b<=6;b++) {
    const faces = Object.freeze([a,b])
    const toss = diceThrow(poses,faces,key)
    assert.deepEqual(toss.sample(0),poses)
    const resting = toss.sample(1)
    assert.deepEqual(resting.map(d=>upFace(d.q)),faces)
    for (let j=0;j<=120;j++) {
      const [left,right] = toss.sample(j/120)
      assert.ok(right.x-left.x>=1.30)
      for (const die of [left,right]) {
        assert.ok(Math.abs(die.q.length()-1)<1e-8)
        assert.ok(die.hop>=0 && die.lift>=.415-1e-8)
      }
    }
    assert.deepEqual(toss.sample(1),resting)
    assert.equal(stillDice(faces,resting),resting)
    assert.deepEqual(resting.map(d=>d.hop),[0,0])
  }
  assert.equal(JSON.stringify(poses),before)
})

test('identical totals on successive moves have distinct, repeatable paths', () => {
  const a = diceThrow(poses,[4,4],key)
  const b = diceThrow(poses,[4,4],key)
  const c = diceThrow(poses,[4,4],'8e96f721'.repeat(8))
  for (const t of [.15,.4,.7,.99,1]) {
    assert.deepEqual(a.sample(t),b.sample(t))
    assert.notDeepEqual(a.sample(t),c.sample(t))
  }
  assert.deepEqual(a.impacts,b.impacts)
  assert.notDeepEqual(a.impacts,c.impacts)
  const [left,right] = a.sample(.26)
  assert.notEqual(left.hop,right.hop)
  assert.deepEqual(a.sample(1).map(d=>upFace(d.q)),[4,4])
  assert.deepEqual(c.sample(1).map(d=>upFace(d.q)),[4,4])
})

test('each impact lands on the table with continuous orientation and position', () => {
  for (let j=0;j<100;j++) {
    const toss=diceThrow(poses,[6,5],key+j)
    assert.ok(toss.duration>1 && toss.duration<2)
    assert.equal(toss.impacts.at(-1).time,toss.duration)
    for (const {time,power} of toss.impacts) {
      const t=time/toss.duration
      const a=toss.sample(t-1e-7), b=toss.sample(t+1e-7)
      assert.ok(power>0 && toss.sample(t).some(d=>d.hop<1e-10))
      for (let i=0;i<2;i++) {
        assert.ok(Math.abs(a[i].q.dot(b[i].q)) > .9999999)
        assert.ok(Math.hypot(a[i].x-b[i].x,a[i].z-b[i].z,a[i].lift-b[i].lift)<.0001)
      }
    }
  }
})

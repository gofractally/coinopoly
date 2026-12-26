import test from 'node:test'
import assert from 'node:assert/strict'
import { exactUnits, formatUnits, anteText, addContact } from '../src/rooms.js'
import { walletToken } from '../src/accounts.js'

test('decimal token input and the combined pot use exact indivisible units', () => {
  for (const [text,precision,raw] of [['2.50',2,250],['0.0001',4,1],['637',0,637],['0.00000077',8,77]]) {
    assert.equal(exactUnits(text,precision),raw)
    assert.equal(formatUnits(raw,precision),text)
  }
  assert.equal(walletToken(['23','oply','cryptopoly.oply','cryptopoly','2','','0']).balance,'0.00')
  assert.equal(walletToken(['23','oply','cryptopoly.oply','cryptopoly','2','','']).balance,null)
  const asset=walletToken(['87','cedar','issuer.cedar','issuer','3','',''],87)
  assert.equal(anteText({asset,anteUnits:'2041'},2),'4.082 CEDAR')
  assert.equal(asset.balance,null)
  assert.throws(()=>walletToken(['87','cedar','issuer.cedar','issuer','3','',''],86))
})
test('reject zero, malformed, excessive precision and out-of-range amounts',()=>{
  for(const input of ['0','0.00','0.005','Infinity','0x10','1e4','+2','-1','-0','120000000000000000.05'])
    assert.throws(()=>exactUnits(input,2))
})
test('unverified names and recovery files cannot initiate contact suggestions',async()=>{
  await assert.rejects(addContact({names:['@alice','@bob'],connected:true,ready:true}), /no active account/)
  await assert.rejects(addContact({introduction:{accounts:['alice','bob']},ready:true,connected:true,recovery:true}),/no active account/)
})


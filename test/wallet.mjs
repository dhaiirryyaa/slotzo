import {PGlite} from '@electric-sql/pglite'
import assert from 'node:assert/strict'
import {randomUUID} from 'node:crypto'
import {initWallet,ensureWallet,wallet,REFERRAL_BONUS_INR as bonus} from '../lib/wallet.js'
const db=new PGlite()
const q=async(sql,args)=>(await db.query(sql,args)).rows
await q('create schema slotzo_private')
await initWallet(q)
const a={account:randomUUID()},b={account:randomUUID()}
const read=async user=>(await wallet(q,user,'GET'))[1]
const apply=(user,code)=>wallet(q,user,'POST',{action:'applyReferral',code})
assert.equal((await wallet(q,a,'GET'))[0],409)
assert.equal((await q('select * from slotzo_private.wallets')).length,0)
await ensureWallet(q,a.account)
const code=(await read(a)).referral_code
assert.equal((await apply(a,code))[0],400)
assert.equal((await apply(b,code))[0],200)
assert.equal((await apply(b,code))[0],409)
assert.equal((await read(a)).referral_count,1)
for(const user of [a,b]){
  const w=await read(user)
  assert.equal(w.balance,bonus)
  assert.equal(w.ledger.length,1)
  assert.equal(w.slabs.length,3)
  assert.deepEqual(await read(user),w)
}
await db.close()

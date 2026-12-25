import test from 'node:test'
import assert from 'node:assert/strict'
import {DatabaseSync} from 'node:sqlite'
import {readFileSync,readdirSync} from 'node:fs'
import worker from '../server/worker.js'

async function setup(t){
 const db=new DatabaseSync(':memory:')
 t.after(()=>db.close())
 for(const file of readdirSync('migrations').sort())db.exec(readFileSync('migrations/'+file,'utf8'))
 db.exec("INSERT INTO creators(id) VALUES('other')")
 const DB={prepare:q=>({bind:(...args)=>({
   first:()=>db.prepare(q).get(...args),all:()=>({results:db.prepare(q).all(...args)}),run:()=>db.prepare(q).run(...args)
 })}),batch:statements=>statements.map(s=>s.run())}
 const env={DB,ADMIN_TOKEN:'test',PIN_PEPPER:crypto.randomUUID()}
 const post=(path,body={},creator='personal',auth=false)=>worker.fetch(new Request('http://localhost/api/'+path,{
   method:'POST',headers:{'Content-Type':'application/json',...(auth?{Authorization:'Bearer test'}:{})},body:JSON.stringify(body)
 }),{...env,CREATOR_ID:creator})
 const admin=(path,body,creator)=>post('admin/'+path,body,creator,true)
 const queue=async()=> (await (await admin('list')).json()).withdrawals
 const pin='401582'
 await post('cards',{number:1,platform:'demo',fan:'test01',channel:'email',contact:'demo@example.org',pin,agreed:true})
 const {code}=db.prepare('SELECT code FROM cards').get()
 await admin('member',{code,status:'active',identity_key:'demo',initial:0,title:''})
 for(const year of [2025,2026]){
   const budget={year,income:1000000,bps:3000}
   const {snapshot}=await (await admin('preview',budget)).json()
   assert.equal((await admin('finalize',{...budget,snapshot})).status,200)
 }
 const bill={code,year:2025}
 const withdraw=(extra={})=>post('withdraw',{...bill,pin,...extra})
 const status=async()=> (await (await post('statement',{code,pin})).json()).history.at(-1)
 const contact=()=>admin('pay',{...bill,state:'contacted'})
 return {admin,post,db,queue,bill,status,withdraw,contact}
}

test('提现按本人年度账单全额申请，退回可重提，审核和手动转账各执行一次',async t=>{
 const {admin,post,queue,bill,status,withdraw,contact}=await setup(t)
 assert.equal((await withdraw({pin:'401581'})).status,403)
 assert.equal((await withdraw({year:'2025'})).status,400)
 assert.equal((await withdraw({year:2024})).status,409)
 assert.deepEqual(await queue(),[])
 const results=await Promise.all([withdraw({amount:999999}),withdraw()])
 assert.deepEqual(results.map(r=>r.status).sort(),[200,409])
 const history=(await results.find(r=>r.ok).json()).history
 assert.deepEqual(history.map(h=>[h.year,h.amount,h.withdrawal]),[[2026,60,null],[2025,60,'pending']])
 assert.doesNotMatch(JSON.stringify(history),/request_id|contact@/)
 assert.doesNotMatch(await (await post('public',bill)).text(),/withdrawal|amount|pending/)
 const [first]=await queue()
 assert.equal(first.amount,60)
 const request=first.request_id
 const review='review-withdrawal',complete='complete-withdrawal'
 assert.equal((await post('admin/'+review,{request,state:'approved'})).status,403)
 assert.equal((await admin(review,{request,state:'approved'},'other')).status,409)
 assert.equal((await admin(complete,{request})).status,409)
 assert.equal((await contact()).status,409)
 assert.equal((await admin(review,{request,state:'returned',comment:' '})).status,400)
 assert.equal((await admin(review,{request,state:'returned',comment:'请核对联系方式'})).status,200)
 assert.equal((await status()).withdrawal_comment,'请核对联系方式')
 assert.deepEqual(await queue(),[])
 assert.equal((await withdraw()).status,200)
 const [retry]=await queue()
 assert.notEqual(request,retry.request_id)
 assert.equal((await admin(review,{request,state:'approved'})).status,409)
 const approve=()=>admin(review,{request:retry.request_id,state:'approved'})
 assert.equal((await approve()).status,200)
 assert.equal((await approve()).status,409)
 assert.equal((await status()).withdrawal_comment,null)
 assert.equal((await queue())[0].state,'approved')
 assert.equal((await contact()).status,409)
 assert.equal((await withdraw()).status,409)
 const finish=creator=>admin(complete,{request:retry.request_id},creator)
 assert.equal((await finish('other')).status,409)
 assert.equal((await post('admin/'+complete,{request:retry.request_id})).status,403)
 assert.deepEqual((await Promise.all([finish(),finish()])).map(r=>r.status).sort(),[200,409])
 const paid=await status()
 assert.equal(paid.state,'sent')
 assert.ok(paid.sent_at)
 assert.equal(paid.amount,60)
 assert.deepEqual(await queue(),[])
 assert.equal((await withdraw()).status,409)
 const [row]=await (await admin('bills',{year:2025})).json()
 assert.equal(row.withdrawal,'approved')
 assert.equal(row.state,'sent')
 assert.equal((await withdraw({year:2026})).status,200)
})

test('零金额、已联系和已转账的旧账单不能再申请提现，原登记仍可继续',async t=>{
 const {db,bill,admin,withdraw,contact,queue}=await setup(t)
 db.exec('UPDATE payouts SET amount=0 WHERE year=2026')
 assert.equal((await withdraw({year:2026})).status,409)
 assert.equal((await contact()).status,200)
 assert.equal((await withdraw()).status,409)
 for(const state of ['sent','confirmed']){
   assert.equal((await admin('pay',{...bill,state})).status,200)
   assert.equal((await withdraw()).status,409)
 }
 assert.deepEqual(await queue(),[])
})

import {test} from 'node:test'
import assert from 'node:assert/strict'
import {DatabaseSync} from 'node:sqlite'
import {readFileSync,readdirSync} from 'node:fs'
import worker from '../server/worker.js'

const pin='506318'
const short={number:'0009',pin}
const starts=Date.parse('2026-12-21T00:00:00+08:00')/1000
const draw_at=Date.parse('2026-12-27T19:00:00+08:00')/1000

function setup(t,limit){
 const db=new DatabaseSync(':memory:')
 t.after(()=>db.close())
 db.exec('PRAGMA foreign_keys=ON')
 for(const file of readdirSync('migrations').sort())db.exec(readFileSync('migrations/'+file,'utf8'))
 db.exec("INSERT INTO creators(id) VALUES('other')")
 let time=starts+86400
 db.function('unixepoch',()=>time)
 const env={PIN_PEPPER:crypto.randomUUID(),ADMIN_TOKEN:'test',CARD_LOOKUP_LIMIT:limit,DB:{
   prepare:q=>({bind:(...args)=>({
     first:()=>db.prepare(q).get(...args),run:()=>db.prepare(q).run(...args),
     all:()=>({results:db.prepare(q).all(...args)})
   })}),batch:statements=>statements.map(s=>s.run())
 }}
 const post=(path,data,creator='personal')=>worker.fetch(new Request('http://localhost/api/'+path,{
   method:'POST',headers:{'Content-Type':'application/json','CF-Connecting-IP':'192.0.2.10',
     ...(path.startsWith('admin/')?{Authorization:'Bearer test'}:{})},
   body:JSON.stringify(data)
 }),{...env,CREATOR_ID:creator})
 const query=(fields={},creator)=>post('by-number',{...short,...fields},creator)
 async function apply(number=9,password=pin,creator='personal'){
   const res=await post('cards',{number,pin:password,platform:'demo',fan:'fan'+number,channel:'email',
     contact:'private'+number+'@example.com',agreed:true},creator)
   assert.equal(res.status,201)
   const {receipt}=await res.json()
   const {code}=db.prepare('SELECT code FROM cards WHERE creator_id=? AND receipt=?').get(creator,receipt)
   return {code,receipt}
 }
 async function status(code,state,creator='personal'){
   const res=await post('admin/member',{code,status:state,identity_key:'verified-'+code,initial:0,title:''},creator)
   assert.equal(res.status,200)
 }
 return {db,post,query,apply,status,at:value=>{time=value}}
}

async function denied(response,expected){
 assert.ok(expected?response.status===expected:response.status>=400&&response.status<500,'unexpected HTTP '+response.status)
 assert.deepEqual(Object.keys(await response.json()),['message'])
}

test('编号和密码查申请，核验前仅显示进度，核验后与原申请码领卡一致',async t=>{
 const {post,apply,status,query}=setup(t)
 const {code,receipt}=await apply()
 await denied(await query({pin:'123456'}))
 assert.deepEqual(await (await query()).json(),{status:'pending'})
 await status(code,'review')
 assert.deepEqual(await (await query({number:9})).json(),{status:'pending'})
 assert.deepEqual(await (await post('statement',short)).json(),{status:'pending'})
 await denied(await post('public',short))
 for(const state of ['active','left']){
   await status(code,state)
   const expected={number:9,status:state,tier:'凝气',title:'',contribution:0}
   const res=await query()
   assert.equal(res.status,200)
   assert.equal(res.headers.get('cache-control'),'no-store')
   assert.deepEqual(await res.json(),{...expected,code})
   assert.deepEqual(await (await post('application',{receipt})).json(),{...expected,code})
   assert.deepEqual(await (await post('public',{code})).json(),expected)
   const statement=await post('statement',short)
   assert.equal(statement.status,200)
   const {card,...bill}=await statement.json()
   assert.deepEqual(card,{...expected,code})
   assert.deepEqual(bill,await (await post('statement',{code,pin})).json())
 }
})

test('编号查卡不跨创作者或复用旧申请凭证，原申请码仍可查拒绝结果',async t=>{
 const {post,apply,status,query}=setup(t)
 const first=await apply()
 await denied(await query({},'other'))
 const other=await apply(9,'600143','other')
 await status(other.code,'active','other')
 await denied(await query({},'other'))
 assert.equal((await (await query({pin:'600143'},'other')).json()).code,other.code)
 assert.equal((await post('admin/reject-member',{code:first.code})).status,200)
 await denied(await query())
 const second=await apply(9,'188452')
 await status(second.code,'active')
 await denied(await query())
 await denied(await post('statement',short))
 assert.equal((await (await query({pin:'188452'})).json()).code,second.code)
 assert.deepEqual(await (await post('application',{receipt:first.receipt})).json(),{status:'rejected'})
})

test('只接受有效编号和六位查询密码，不能混用编号和条码',async t=>{
 const {apply,status,query,post}=setup(t)
 const {code}=await apply()
 await status(code,'active')
 for(const number of [null,undefined,0,'0000',-1,1001,'1001',9.5,'00009','9e0','0x9','9.0',true,[9],{}])
   await denied(await query({number}),400)
 for(const invalid of [undefined,null,'','12345','1234567',506318,'50631x'])
   await denied(await query({pin:invalid}),400)
 for(const path of ['by-number','draw-join','draw-result','statement'])
   await denied(await post(path,{...short,code,starts}),400)
 for(const number of [1,1000]){
   const card=await apply(number)
   await status(card.code,'active')
   assert.equal((await (await query({number:String(number).padStart(4,'0')})).json()).code,card.code)
 }
})

test('短编号入口共用来源限流，被限流时不消耗卡片密码次数，原条码入口可用',async t=>{
 const calls=[]
 const {apply,status,post,db}=setup(t,{limit:async({key})=>{calls.push(key);return {success:false}}})
 const {code}=await apply()
 await status(code,'active')
 for(const path of ['by-number','draw-join','draw-result','statement'])
   await denied(await post(path,{...short,starts}),429)
 assert.deepEqual(calls,Array(4).fill('personal:192.0.2.10'))
 assert.equal(db.prepare('SELECT attempts FROM cards').get().attempts,0)
 assert.equal((await post('statement',{code,pin})).status,200)
})

test('编号与条码共用密码尝试次数，换入口不能绕开暂停查询',async t=>{
 const {apply,status,post,query,db}=setup(t)
 const {code}=await apply()
 await status(code,'active')
 const wrong='000000'
 for(let i=0;i<5;i++)await denied(i%2?await post('statement',{code,pin:wrong}):await query({pin:wrong}))
 await denied(await post('statement',{code,pin}),429)
 await denied(await query(),429)
 await denied(await post('draw-join',{...short,starts}),429)
 db.exec('UPDATE cards SET reset_at=0')
 assert.equal((await query()).status,200)
 assert.equal(db.prepare('SELECT attempts FROM cards').get().attempts,0)
})

test('编号报名与条码共用一次机会，未核验和取关不可参加，开奖结果仅限本人查询',async t=>{
 const {apply,status,post,db,at}=setup(t)
 const {code}=await apply()
 db.prepare("INSERT INTO draw_rounds(creator_id,starts,week,budget,closes,draw_at) VALUES('personal',?,1,200,?,?)")
   .run(starts,starts+518400,draw_at)
 const join=(fields={})=>post('draw-join',{...short,starts,...fields})
 await denied(await join())
 await status(code,'active')
 await status(code,'left')
 await denied(await join())
 await status(code,'active')
 await denied(await join({pin:'000000'}))
 const result=await join()
 assert.equal(result.status,200)
 assert.deepEqual(await result.json(),{starts})
 await denied(await post('draw-join',{code,pin,starts}),409)
 assert.deepEqual(await (await join({confirmExisting:true})).json(),{starts})
 assert.deepEqual(db.prepare('SELECT code FROM draw_entries').all().map(e=>e.code),[code])
 const bill=await (await post('statement',short)).json()
 assert.equal(bill.wallet.packets[0].starts,starts)
 assert.equal(bill.wallet.packets[0].drawn,null)
 const draw=(fields={})=>post('draw-result',{...short,starts,...fields})
 await denied(await draw({pin:'000000'}))
 await denied(await draw({starts:'incorrect'}),400)
 await denied(await draw({starts:starts+604800}),404)
 const before={starts,week:1,draw_at,drawn:null,joined:starts+86400,amount:0,best:0}
 assert.deepEqual(await (await draw()).json(),before)
 const other=await apply(10)
 await status(other.code,'active')
 at(draw_at-1)
 await denied(await join({confirmExisting:true}),409)
 at(draw_at)
 const after=await (await draw()).json()
 assert.ok(after.amount>0)
 assert.deepEqual(after,{...before,drawn:draw_at,amount:after.amount,best:1})
 assert.deepEqual(await (await post('draw-result',{code,pin,starts})).json(),after)
 assert.deepEqual(await (await draw({number:'10'})).json(),
   {starts,week:1,draw_at,drawn:draw_at,joined:null,amount:null,best:null})
})

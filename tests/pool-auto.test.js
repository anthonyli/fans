import test from 'node:test'
import assert from 'node:assert/strict'
import {DatabaseSync} from 'node:sqlite'
import {readFileSync,readdirSync} from 'node:fs'
import worker from '../server/worker.js'

const starts=Date.parse('2026-12-21T00:00:00+08:00')/1000
const draw_at=Date.parse('2026-12-27T19:00:00+08:00')/1000
const receipt={day:'2024-12-31',source:'ad',cents:10000}

function setup(t,through){
 const db=new DatabaseSync(':memory:')
 t.after(()=>db.close())
 const files=readdirSync('migrations').sort()
 const migrate=(count=files.length)=>{
   for(const file of files.splice(0,count))db.exec(readFileSync('migrations/'+file,'utf8'))
 }
 migrate(through)
 db.exec("INSERT INTO creators(id) VALUES('other')")
 let time=starts
 db.function('unixepoch',()=>time)
 const DB={prepare:q=>({bind:(...args)=>({
   first:()=>db.prepare(q).get(...args),all:()=>({results:db.prepare(q).all(...args)}),run:()=>db.prepare(q).run(...args)
 })}),batch:statements=>{
   db.exec('BEGIN')
   try{
     const results=statements.map(s=>s.all())
     db.exec('COMMIT')
     return results
   }catch(e){db.exec('ROLLBACK');throw e}
 }}
 const env={DB,CREATOR_ID:'personal',ADMIN_TOKEN:'test',PIN_PEPPER:crypto.randomUUID()}
 async function post(path,body={},creator='personal',status=200){
   const response=await worker.fetch(new Request('http://localhost/api/'+path,{
     method:'POST',body:JSON.stringify(body),headers:{'Content-Type':'application/json',
       ...(path.startsWith('admin/')?{Authorization:'Bearer test'}:{})}
   }),{...env,CREATOR_ID:creator})
   const data=await response.json()
   assert.equal(response.status,status,path+' '+(data.message??''))
   return data
 }
 const admin=(action,body,creator,status)=>post('admin/'+action,body,creator,status)
 const panel=async creator=>(await admin('list',{},creator)).draw
 async function fan(){
   const pin='401582'
   await post('cards',{number:1,platform:'demo',fan:'test01',channel:'email',contact:'demo@example.org',pin,agreed:true},'personal',201)
   const {code}=db.prepare('SELECT code FROM cards').get()
   await admin('member',{code,status:'active',identity_key:'demo',initial:0,title:''})
   return {code,pin}
 }
 return {db,migrate,admin,panel,fan,post,tick:at=>{time=at;return worker.scheduled({},env)}}
}

test('未结算的 100 元收入即可排 8 周，报名后退款不减预算，后续收入先补缺口',async t=>{
 const {db,admin,panel,fan,post,tick}=setup(t)
 const member=await fan()
 await admin('revenue-create',receipt)
 const pool=await panel()
 assert.deepEqual([pool.automatic,pool.annual,pool.credited,pool.available,pool.shortfall],[600,0,600,600,0])
 await admin('schedule-draw',{starts,draw_at,available:600})
 await post('draw-join',{...member,starts})
 await admin('revenue-refund',{id:1,version:1,day:receipt.day})
 const held=await panel()
 assert.deepEqual(db.prepare('SELECT funding FROM draw_rounds ORDER BY week').all().map(r=>r.funding),
   [600,null,null,null,null,null,null,null])
 assert.deepEqual(held.rounds.map(r=>r.budget),Array(8).fill(75))
 assert.deepEqual([held.credited,held.reserved,held.paid,held.available,held.shortfall],[0,600,0,0,600])
 await admin('revenue-create',{...receipt,cents:5000})
 const partial=await panel()
 assert.deepEqual([partial.credited,partial.reserved,partial.available,partial.shortfall],[300,600,0,300])
 await tick(draw_at-1)
 assert.equal((await panel()).rounds.at(-1).drawn,null)
 await tick(draw_at)
 const after=await panel(),first=after.rounds.at(-1)
 assert.deepEqual([first.drawn,first.budget,first.winners,first.best],[draw_at,75,1,1])
 assert.ok(after.paid>0&&after.paid<=66)
 assert.deepEqual([after.reserved,after.available,after.shortfall],[525,0,525+after.paid-300])
 await admin('revenue-create',{...receipt,cents:5000})
 const restored=await panel()
 assert.deepEqual([restored.credited,restored.reserved,restored.paid,restored.available,restored.shortfall],
   [600,525,after.paid,75-after.paid,0])
})

test('自动入池按创作者、年度净额取整到分，跟随勾选、编辑、跨年退款和撤销退款',async t=>{
 const {admin,panel}=setup(t)
 const credit=async creator=>(await panel(creator)).automatic
 await admin('revenue-create',receipt,'other')
 await admin('revenue-create',{...receipt,dividend:false})
 assert.equal(await credit(),0)
 await admin('revenue-dividend',{id:2,version:1,dividend:true})
 assert.equal(await credit(),600)
 await admin('revenue-edit',{...receipt,id:2,version:2,cents:16})
 assert.equal(await credit(),0)
 await admin('revenue-create',{...receipt,cents:1})
 assert.equal(await credit(),1)
 await admin('revenue-create',{...receipt,day:'2025-01-01',cents:33})
 assert.equal(await credit(),2) // 分年取整 17×6% + 33×6%，合并取整会多算 1 分
 await admin('revenue-refund',{id:2,version:3,day:'2025-01-02'})
 assert.equal(await credit(),2) // 两年净额各 17 分
 await admin('revenue-create',{...receipt,day:'2025-01-03',cents:1})
 assert.equal(await credit(),2)
 await admin('revenue-refund',{id:2,version:4,day:null})
 assert.equal(await credit(),3)
 await admin('revenue-dividend',{id:2,version:5,dividend:false})
 assert.equal(await credit(),2)
 await admin('revenue-delete',{id:4,version:1})
 assert.equal(await credit(),0)
 assert.equal(await credit('other'),600)
})

test('按 30% 结算只补足结余差额，同年追加收入继续自动入池',async t=>{
 const {admin,panel,fan}=setup(t)
 await fan()
 await admin('revenue-create',receipt)
 const bill={year:2024,income:10000,bps:3000,fromLedger:true}
 const {snapshot,reserve,autoCredit,reserveDelta}=await admin('preview',bill)
 assert.deepEqual([reserve,autoCredit,reserveDelta],[3000,600,2400])
 assert.equal((await panel()).credited,600)
 await admin('finalize',{...bill,snapshot})
 await admin('finalize',{...bill,snapshot},'personal',409)
 const settled=await panel()
 assert.deepEqual([settled.annual,settled.automatic,settled.credited,settled.available],[reserve,0,reserve,reserve])
 await admin('revenue-create',receipt)
 const extra=await panel()
 assert.deepEqual([extra.annual,extra.automatic,extra.credited,extra.available],[reserve,600,reserve+600,reserve+600])
 await admin('revenue-refund',{id:2,version:1,day:receipt.day})
 assert.equal((await panel()).available,reserve)
})

test('手动结算不能扣减已入池金额，预览后账本变化必须重新预览',async t=>{
 const {admin,panel,fan}=setup(t)
 await fan()
 await admin('revenue-create',receipt)
 const bill={year:2024,income:10000,bps:3000}
 const low={...bill,bps:500}
 const preview=await admin('preview',low)
 assert.equal(preview.reserveDelta,-100)
 await admin('finalize',{...low,snapshot:preview.snapshot},'personal',409)
 const {snapshot}=await admin('preview',bill)
 await admin('revenue-create',receipt)
 await admin('finalize',{...bill,snapshot},'personal',409)
 const pool=await panel()
 assert.deepEqual([pool.annual,pool.automatic,pool.available],[0,1200,1200])
})

test('旧账升级保留已入池结余、排期与报名，已结算收入不再重复计入',async t=>{
 const {db,migrate,admin,panel,tick}=setup(t,19)
 db.exec(`INSERT INTO periods(creator_id,year,income,bps,pool,units,snapshot,reserve)
   VALUES('personal',2024,10000,3000,3000,1,'old',1200);
   INSERT INTO revenue(creator_id,source,paid_on,cents) VALUES('personal','ad','2024-12-31',10000);
   INSERT INTO cards(creator_id,code,number,salt,verifier,status,issued)
   VALUES('personal','0000000000000001',1,'s','v','active',1);
   WITH weeks(n) AS (VALUES(0),(1),(2),(3),(4),(5),(6),(7))
   INSERT INTO draw_rounds(creator_id,starts,closes,draw_at,week,budget)
   SELECT 'personal',${starts}+n*604800,${starts+518400}+n*604800,${draw_at}+n*604800,n+1,150 FROM weeks;
   INSERT INTO draw_entries(creator_id,starts,code,joined)
   VALUES('personal',${starts},'0000000000000001',${starts})`)
 migrate()
 const old=await panel()
 assert.deepEqual([old.annual,old.automatic,old.reserved,old.available],[1200,0,1200,0])
 assert.equal(db.prepare('SELECT funding FROM draw_rounds WHERE week=1').get().funding,1200)
 await admin('revenue-create',receipt)
 assert.equal((await panel()).available,600)
 await tick(draw_at)
 const drawn=await panel()
 assert.deepEqual([drawn.rounds.at(-1).drawn,drawn.rounds.at(-1).best,drawn.reserved],[draw_at,1,1050])
 assert.ok(drawn.paid>0)
 assert.equal(drawn.available,750-drawn.paid)
})

test('连续两轮旧排期升级后，第二轮提前至周一的首场只计入第二轮预算',t=>{
 const {db,migrate}=setup(t,18)
 const first=starts+6*86400+20*3600-8*604800
 for(let i=0;i<16;i++){
   const time=first+i*604800
   db.prepare("INSERT INTO draw_rounds(creator_id,starts,closes,draw_at,week,budget) VALUES('personal',?,?,?,?,375)")
     .run(time,time+600,time+600,i%8+1)
 }
 db.prepare("UPDATE draw_rounds SET drawn=draw_at,draw_id='old-'||week,eligible=0 WHERE starts<?").run(first+8*604800)
 db.exec('BEGIN')
 migrate()
 db.exec('COMMIT')
 const series=db.prepare('SELECT starts,funding FROM draw_rounds WHERE week=1 ORDER BY starts').all()
 assert.deepEqual(series.map(r=>[r.starts,r.funding]),[[first,3000],[starts,3000]])
})

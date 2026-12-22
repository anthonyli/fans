import test from 'node:test'
import assert from 'node:assert/strict'
import {DatabaseSync} from 'node:sqlite'
import {readFileSync,readdirSync} from 'node:fs'
import worker from '../server/worker.js'

function setup(t){
 const db=new DatabaseSync(':memory:')
 t.after(()=>db.close())
 for(const file of readdirSync('migrations').sort())db.exec(readFileSync('migrations/'+file,'utf8'))
 db.exec("INSERT INTO creators(id) VALUES('other')")
 const DB={prepare:query=>{
   const stmt=db.prepare(query)
   const bind=(...args)=>({
     first:()=>stmt.get(...args),all:()=>({results:stmt.all(...args)})
   })
   return {bind,...bind()}
 },batch:stmts=>stmts.map(stmt=>stmt.all())}
 const env={DB,CREATOR_ID:'personal',COFFEE_SHARED:'1',COFFEE_OWNER_ID:'personal',ADMIN_TOKEN:'test',PIN_PEPPER:'test'}
 const api='http://localhost/api/'
 const get=(page=1,creator='personal')=>worker.fetch(new Request(api+'revenue?page='+page),{...env,CREATOR_ID:creator})
 const admin=(action,data={},vars={})=>worker.fetch(new Request(api+'admin/'+action,{
   method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer test'},body:JSON.stringify(data)
 }),{...env,...vars})
 const report=async()=> (await get()).json()
 return {db,get,admin,report}
}

test('公开收入按到账和退款日统计，私密备注、预约编号和其他创作者的收入不公开',async t=>{
 const {get,admin,report}=setup(t)
 const {date}=await report()
 const lastYear=(Number(date.slice(0,4))-1)+'-12-31'
 const entry={day:lastYear,source:'ad',cents:12345,note:'客户名称'}
 for(const action of ['revenue','revenue-create','revenue-delete','revenue-edit','revenue-refund','revenue-booking'])
   assert.equal((await admin(action,entry,{ADMIN_TOKEN:'different'})).status,403)
 assert.equal((await admin('revenue-create',entry)).status,200)
 const row=(await (await admin('revenue')).json()).items[0]
 assert.equal(row.note,entry.note)
 const key={id:row.id,version:row.version}
 assert.equal((await admin('revenue-delete',key,{CREATOR_ID:'other'})).status,409)
 assert.equal((await (await get(1,'other')).json()).items.length,0)
 const data=await report()
 assert.deepEqual(data.items,[{day:lastYear,source:'ad',cents:12345}])
 assert.deepEqual(data.totals,{total:12345,year:0,month:0,today:0})
 assert.deepEqual(data.breakdown,[{source:'ad',cents:12345}])
 assert.equal((await admin('revenue-edit',{...key,...entry,cents:12346})).status,200)
 assert.equal((await admin('revenue-delete',key)).status,409)
 key.version++
 assert.equal((await admin('revenue-refund',{...key,day:'2001-01-01'})).status,409)
 assert.equal((await admin('revenue-refund',{...key,day:date})).status,200)
 const refund=await report()
 assert.deepEqual(refund.totals,{total:0,year:-12346,month:-12346,today:-12346})
 assert.deepEqual(refund.items[0],{day:date,source:'ad',cents:-12346})
 assert.equal((await admin('revenue-refund',{...key,version:3,day:null})).status,200)
 assert.equal((await report()).totals.total,12346)
 assert.equal((await admin('revenue-delete',{...key,version:4})).status,200)
 assert.equal((await report()).items.length,0)
})

test('拒绝错误金额、日期、来源与页码，翻页不改变汇总',async t=>{
 const {admin,get,report}=setup(t)
 const entry={day:(await report()).date,source:'platform',cents:1}
 for(const patch of [{day:'2025-02-29'},{day:'2999-01-01'},{cents:0},{cents:1.2},{cents:-1},
   {cents:'1'},{source:'客户名称'},{source:'__proto__'},{note:'x'.repeat(201)}])
   assert.equal((await admin('revenue-create',{...entry,...patch})).status,400)
 for(const page of [0,-1,1.1,'x'])assert.equal((await get(page)).status,400)
 for(let i=0;i<13;i++)assert.equal((await admin('revenue-create',entry)).status,200)
 const next=await (await get(2)).json()
 assert.equal(next.pages,2)
 assert.deepEqual(next.items,[entry])
 assert.deepEqual(next.totals,{total:13,year:13,month:13,today:13})
})

test('预约确认不计收入，只有匹配的已确认预约能按最终价入账一次',async t=>{
 const {admin,report,db}=setup(t)
 const slot='2026-12-24T18:40'
 db.prepare(`INSERT INTO bookings(slot,mode,minutes,price,requested_discount,name,wechat,contact,topic,status)
   VALUES(?,'online',30,298,100,'私密姓名','私密微信','','问题','pending')`).run(slot)
 const b={slot,id:1,day:(await report()).date,price:298}
 const receive=(patch={})=>admin('revenue-booking',{...b,...patch})
 assert.equal((await receive()).status,409)
 db.exec("UPDATE bookings SET status='confirmed'")
 assert.equal((await report()).totals.total,0)
 assert.equal((await receive({price:398})).status,409)
 assert.equal((await receive({slot:'unknown'})).status,409)
 assert.equal((await receive({dividend:false})).status,200)
 assert.equal((await (await admin('revenue')).json()).dividendYear,0)
 assert.equal((await receive()).status,409)
 const bookings=await (await admin('bookings',{status:'confirmed'})).json()
 assert.equal(bookings.items[0].payment,'paid')
 assert.deepEqual((await report()).items,[{source:'coffee',day:b.day,cents:29800}])
 const key={id:1,version:1}
 assert.equal((await admin('revenue-edit',{...key,day:b.day,cents:39800,source:'coffee'})).status,409)
 assert.equal((await admin('revenue-refund',{...key,day:b.day})).status,200)
 assert.equal((await receive()).status,409)
 assert.equal((await report()).totals.total,0)
 assert.equal((await admin('revenue-delete',{...key,version:2})).status,200)
 db.exec("UPDATE bookings SET status='cancelled'")
 assert.equal((await receive()).status,409)
})

test('开发环境向 Coffee 服务核实已确认预约，不能通过请求指定任意金额',async t=>{
 const {admin,report}=setup(t)
 const b={id:44,price:598,slot:'2026-12-24T18:40',day:(await report()).date,page:2}
 const vars={COFFEE_SHARED:undefined,COFFEE_ADMIN:{fetch:async(_,init)=>{
   assert.deepEqual(JSON.parse(init.body),{action:'bookings',status:'confirmed',page:2})
   return Response.json({items:[b]})
 }}}
 assert.equal((await admin('revenue-booking',{...b,price:1},vars)).status,409)
 assert.equal((await admin('revenue-booking',b,vars)).status,200)
 assert.equal((await report()).totals.total,59800)
 assert.equal((await (await admin('revenue')).json()).dividendYear,59800)
})

test('分红默认计入，手动排除不改变公开账本，重新勾选和年度汇总按创作者隔离',async t=>{
 const {admin,report}=setup(t)
 const day=(await report()).date,year=Number(day.slice(0,4))
 const entry={day,source:'coffee',cents:9800}
 const total=async(vars={})=>(await (await admin('revenue-dividends',{year},vars)).json()).cents
 for(const action of ['revenue-dividend','revenue-dividends'])
   assert.equal((await admin(action,{year},{ADMIN_TOKEN:'wrong'})).status,403)
 assert.equal((await admin('revenue-create',{...entry,dividend:'false'})).status,400)
 assert.equal((await admin('revenue-create',entry)).status,200)
 assert.equal((await admin('revenue-create',{...entry,source:'ad',cents:29800,dividend:false})).status,200)
 const data=await (await admin('revenue')).json()
 assert.equal(data.dividendYear,9800)
 assert.deepEqual(data.items.map(r=>r.dividend),[false,true])
 const original=await report()
 assert.equal(original.totals.total,39600)
 assert.equal('dividendYear' in original,false)
 assert.equal('dividend' in original.items[0],false)
 assert.equal(await total(),9800)
 assert.equal(await total({CREATOR_ID:'other'}),0)
 const toggle={id:1,version:1,dividend:false}
 assert.equal((await admin('revenue-dividend',toggle,{CREATOR_ID:'other'})).status,409)
 assert.equal((await admin('revenue-dividend',toggle)).status,200)
 assert.equal((await admin('revenue-dividend',toggle)).status,409)
 assert.equal(await total(),0)
 const preview={fromLedger:true,year,income:9800,bps:3000}
 for(const action of ['preview','finalize'])
   assert.equal((await admin(action,preview)).status,409)
 assert.equal((await admin('revenue-edit',{...entry,id:1,version:2})).status,200)
 assert.equal(await total(),0)
 assert.equal((await admin('revenue-dividend',{id:1,version:3,dividend:true})).status,200)
 assert.equal(await total(),9800)
 assert.deepEqual(await report(),original)
})

test('仅计入分红的收款在退款年度扣减，排除同时移除原收入和对应退款',async t=>{
 const {admin,report}=setup(t)
 const day=(await report()).date,year=Number(day.slice(0,4))
 const total=async year=>(await (await admin('revenue-dividends',{year})).json()).cents
 const entry={day:(year-1)+'-12-31',source:'product',cents:12345}
 assert.equal((await admin('revenue-create',entry)).status,200)
 assert.equal((await admin('revenue-refund',{id:1,version:1,day})).status,200)
 assert.equal(await total(year-1),12345)
 assert.equal(await total(year),-12345)
 assert.equal((await admin('revenue-edit',{...entry,id:1,version:2,dividend:false})).status,200)
 assert.equal(await total(year-1),0)
 assert.equal(await total(year),0)
 assert.equal((await report()).totals.year,-12345)
})

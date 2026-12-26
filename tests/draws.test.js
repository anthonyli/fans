import test from 'node:test'
import assert from 'node:assert/strict'
import {DatabaseSync} from 'node:sqlite'
import {readFileSync,readdirSync} from 'node:fs'
import worker from '../server/worker.js'
import {drawPackets} from '../server/draws.js'
import {drawPhase,firstWeek} from '../shared/draw-calendar.ts'

// Explicit local dates cover both the UTC day boundary and a new calendar year.
const starts=Date.parse('2026-12-28T00:00:00+08:00')/1000
const closes=Date.parse('2027-01-03T00:00:00+08:00')/1000
const drawAt=Date.parse('2027-01-03T19:00:00+08:00')/1000
const week=604800
const dates=(i=0)=>({starts:starts+i*week,draw_at:drawAt+i*week})
async function setup(t,through){
 const db=new DatabaseSync(':memory:')
 t.after(()=>db.close())
 for(const file of readdirSync('migrations').sort().slice(0,through))db.exec(readFileSync('migrations/'+file,'utf8'))
 db.exec("INSERT INTO creators(id) VALUES('other')")
 let time=starts-60
 db.function('unixepoch',()=>time)
 const DB={prepare:q=>({bind:(...args)=>({
   first:()=>db.prepare(q).get(...args),all:()=>({results:db.prepare(q).all(...args)}),run:()=>db.prepare(q).run(...args)
 })}),batch:statements=>{
   db.exec('BEGIN')
   try{for(const s of statements)s.run();db.exec('COMMIT')}catch(e){db.exec('ROLLBACK');throw e}
 }}
 const env={CREATOR_ID:'personal',DB,ADMIN_TOKEN:'test',PIN_PEPPER:crypto.randomUUID()}
 const post=(path,body={},admin=false,creator='personal')=>worker.fetch(new Request('http://localhost/api/'+path,{
   method:'POST',headers:{'Content-Type':'application/json',...(admin?{Authorization:'Bearer test'}:{})},body:JSON.stringify(body)
 }),{...env,CREATOR_ID:creator})
 const admin=(path,body,creator)=>post('admin/'+path,body,true,creator)
 const panel=async()=> (await (await admin('list')).json()).draw
 const overview=async()=> (await worker.fetch(new Request('http://localhost/api/draw'),env)).json()
 const pin='401582'
 assert.equal((await post('cards',{number:1,platform:'demo',fan:'test01',channel:'email',contact:'demo@example.org',pin,agreed:true})).status,201)
 const {code}=db.prepare('SELECT code FROM cards').get()
 await admin('member',{code,status:'active',identity_key:'demo',initial:0,title:''})
 const member=(action,body={})=>post(action,{code,pin,...body})
 const wallet=async()=> (await (await member('statement')).json()).wallet
 const budget={year:2026,income:9530,bps:10000}
 const reserve=9529
 if(through===18){
   // This fixture represents a bill already locked by the previous Worker.
   db.exec("INSERT INTO periods(creator_id,year,income,bps,pool,units,invite_units,reserve,seat_limit,snapshot) VALUES('personal',2026,9530,10000,9530,10,0,9529,30,'reserve-v3-2026')")
   db.prepare("INSERT INTO payouts(creator_id,year,code,amount,units,basis,audience,base_amount,honor_amount,seat_amount) VALUES('personal',2026,?,1,10,'test','public',1,0,0)").run(code)
 }else{
   const plan=await (await admin('preview',budget)).json()
   assert.equal(plan.reserve,reserve)
   assert.equal((await panel()).available,0)
   assert.equal((await admin('finalize',{...budget,snapshot:plan.snapshot})).status,200)
 }
 const schedule=(extra={})=>admin('schedule-draw',{...dates(),available:reserve,...extra})
 function more(n){
   for(let i=2;i<=n;i++){
     const code=String(i).padStart(16,'0')
     db.prepare("INSERT INTO cards(creator_id,code,number,salt,verifier,status,issued) VALUES('personal',?,?,'s','v','active',1)").run(code,i)
     db.prepare("INSERT INTO draw_entries(creator_id,starts,code,joined) VALUES('personal',?,?,?)").run(starts,code,starts)
   }
 }
 return {db,code,post,member,admin,panel,overview,wallet,schedule,more,at:value=>{time=value},tick:()=>worker.scheduled({},env)}
}

test('拼手气始终发满十个正数红包，总额精确到分，手气最佳排第一',()=>{
 for(const cents of [10,11,12,19,43,1191,1192,1000000000000]){
   for(let i=0;i<50;i++){
     const winners=drawPackets(cents,Array.from({length:1000},(_,n)=>String(n)))
     assert.equal(new Set(winners.map(w=>w.code)).size,10)
     assert.ok(winners.every(w=>Number.isInteger(w.amount)&&w.amount>0&&w.amount<=winners[0].amount))
     assert.equal(winners.reduce((a,w)=>a+w.amount,0),cents)
   }
 }
 assert.throws(()=>drawPackets(9,[]))
 assert.equal(drawPackets(10,[]).length,0)
})

test('后台首期默认值和粉丝端状态都在北京时间的周一、周日和开奖时刻切换',()=>{
 const round={...dates(),closes}
 for(const [time,phase,first] of [
   [starts-1,'upcoming',starts],[starts,'open',starts],[closes-1,'open',starts],
   [closes,'waiting',starts+week],[drawAt-1,'waiting',starts+week],
   [drawAt,'drawing',starts+week],[starts+week,'drawing',starts+week]
 ]){
   assert.equal(drawPhase(round,time),phase)
   assert.equal(firstWeek(time),first)
 }
 assert.equal(firstWeek(starts,starts-week),starts)
 assert.equal(firstWeek(starts,starts-week+3600),starts+week)
})

test('首期按北京时间排定，周一至周六可从本周开始，周日只能排下周或更晚',async t=>{
 const {schedule,admin,at,overview,member}=await setup(t)
 for(const bad of [
   {starts:starts-60},{starts:starts+86400,draw_at:drawAt+86400},{starts:starts+28800,draw_at:drawAt+28800},
   {draw_at:closes-60},{draw_at:closes},{draw_at:drawAt-1},{draw_at:drawAt+60},{draw_at:drawAt+week},
   {draw_at:starts+week},{draw_at:String(drawAt)}
 ])assert.equal((await schedule(bad)).status,400,JSON.stringify(bad))
 assert.equal((await admin('schedule-draw',{starts,available:9529})).status,400)
 assert.equal((await admin('schedule-draw',{draw_at:drawAt,available:9529})).status,400)
 assert.equal((await schedule(dates(-1))).status,409)
 at(closes)
 assert.equal((await schedule()).status,409)
 assert.equal((await schedule(dates(1))).status,200)
 const {current}=await overview()
 assert.deepEqual([current.starts,current.closes,current.draw_at],[starts+week,closes+week,drawAt+week])
 assert.equal((await member('draw-join',{starts:starts+week})).status,409)
})

test('周六最后一秒还能报名，周日零点封盘，19 点之前查询和定时任务都不会提前开奖',async t=>{
 const {schedule,member,at,tick,overview,panel,wallet,db,code}=await setup(t)
 at(closes-1)
 assert.equal((await schedule()).status,200)
 assert.equal((await member('draw-join',{starts})).status,200)
 assert.equal(db.prepare('SELECT joined FROM draw_entries').get().joined,closes-1)
 for(const time of [closes,drawAt-1]){
   at(time)
   await tick()
   const {current,history}=await overview()
   assert.deepEqual([current.starts,current.closes,current.draw_at,current.joined],[starts,closes,drawAt,1])
   assert.deepEqual(history,[])
   assert.equal((await wallet()).packets[0].drawn,null)
   assert.equal((await panel()).reserved,9529)
 }
 at(drawAt)
 await tick()
 const draw=await overview()
 assert.equal(draw.history[0].draw_at,drawAt)
 assert.equal(draw.history[0].winners,1)
 assert.equal(draw.current.starts,starts+week)
 const result=await wallet()
 assert.equal(result.packets[0].drawn,drawAt)
 assert.ok(result.balance>0)
 at(starts+week-1)
 assert.equal((await member('draw-join',{starts:starts+week})).status,409)
 at(starts+week)
 assert.equal((await member('draw-join',{starts:starts+week})).status,200)
 assert.equal((await member('draw-join',{starts:starts+week})).status,409)
 assert.equal(db.prepare('SELECT count(*) AS n FROM draw_entries WHERE code=?').get(code).n,2)
})

test('连续六天均可参加，同一张卡整周限一次，周日不接收本期或下期报名',async t=>{
 const {schedule,member,at,tick,overview}=await setup(t)
 assert.equal((await schedule()).status,200)
 for(let i=0;i<6;i++){
   const when=starts+i*week
   at(when+i*86400+12*3600)
   assert.equal((await member('draw-join',{starts:when})).status,200)
   at(closes+i*week-1)
   assert.equal((await member('draw-join',{starts:when})).status,409)
   at(drawAt+i*week)
   await tick()
 }
 for(const time of [closes,drawAt-1]){
   at(time+6*week)
   for(const i of [6,7])assert.equal((await member('draw-join',{starts:starts+i*week})).status,409)
   assert.equal((await overview()).current.joined,0)
 }
 at(drawAt+6*week)
 assert.equal((await overview()).history[0].winners,0)
})

test('期数只接受 1 到 52 的整数，单期 10 分就能发满十个红包',async t=>{
 const {db,schedule,panel,member,more,at,tick}=await setup(t)
 for(const weeks of [0,-1,1.5,53,'3',true,null,[]])
   assert.equal((await schedule({weeks})).status,400,JSON.stringify(weeks))
 assert.equal((await schedule({available:2**48,weeks:1})).status,400)
 db.exec('UPDATE periods SET income=10,pool=10,reserve=10;UPDATE payouts SET amount=0,base_amount=0')
 assert.equal((await schedule({available:10,weeks:2})).status,400)
 assert.equal((await schedule({available:11,weeks:1})).status,409)
 assert.deepEqual((await panel()).rounds,[])
 assert.equal((await schedule({available:10,weeks:1})).status,200)
 at(starts)
 assert.equal((await member('draw-join',{starts})).status,200)
 more(10)
 at(drawAt)
 await tick()
 const {rounds,paid,reserved,available}=await panel()
 assert.deepEqual([rounds.length,rounds[0].weeks,paid,reserved,available],[1,1,10,0,0])
 assert.deepEqual(rounds[0].prizes.map(p=>p.amount),Array(10).fill(1))
})

test('自定三期按整分分完余额，无人或不足十人时未发部分回池，后续预算不变',async t=>{
 const {schedule,member,panel,overview,at,tick}=await setup(t)
 assert.equal((await schedule({weeks:3})).status,200)
 const initial=await panel()
 assert.deepEqual([initial.available,initial.reserved],[0,9529])
 assert.deepEqual(initial.rounds.reverse().map(r=>[r.week,r.weeks,r.budget]),[[1,3,3177],[2,3,3176],[3,3,3176]])
 at(drawAt)
 await tick()
 const empty=await panel()
 assert.deepEqual([empty.available,empty.paid,empty.reserved],[3177,0,6352])
 const {current,history}=await overview()
 assert.deepEqual([current.week,current.weeks,current.budget],[2,3,3176])
 assert.deepEqual(history[0],{...dates(),week:1,weeks:3,winners:0,best:null})
 assert.equal((await schedule({...dates(3),available:3177,weeks:1})).status,409)
 at(starts+week)
 assert.equal((await member('draw-join',{starts:starts+week})).status,200)
 at(drawAt+week)
 await tick()
 const partial=await panel()
 assert.ok(partial.paid>=1&&partial.paid<=3176-9)
 assert.deepEqual([partial.available,partial.reserved],[3177+3176-partial.paid,3176])
 const last=(await overview()).current
 assert.deepEqual([last.week,last.weeks,last.budget],[3,3,3176])
 at(drawAt+2*week)
 await tick()
 assert.equal((await overview()).current,null)
 assert.equal((await panel()).available,9529-partial.paid)
})

test('52 期排期失败整轮回滚，并发只锁一次，后台能查看首尾各期',async t=>{
 const {db,schedule,panel,overview,at,tick}=await setup(t)
 const plan=()=>schedule({weeks:52})
 db.exec("CREATE TRIGGER busy BEFORE INSERT ON draw_rounds WHEN NEW.week=50 BEGIN SELECT RAISE(ABORT,'busy'); END")
 assert.equal((await plan()).status,503)
 db.exec('DROP TRIGGER busy')
 assert.equal((await panel()).reserved,0)
 assert.deepEqual((await Promise.all([plan(),plan()])).map(r=>r.status).sort(),[200,409])
 assert.throws(()=>db.exec('UPDATE draw_rounds SET weeks=51 WHERE week=1'),/Draw calendar locked/)
 assert.throws(()=>db.exec('UPDATE draw_rounds SET week=1 WHERE week=2'),/Draw calendar locked/)
 const {available,reserved,rounds}=await panel()
 assert.deepEqual([available,reserved,rounds.length],[0,9529,52])
 assert.deepEqual(rounds.reverse().map(r=>[r.week,r.weeks,r.starts,r.closes,r.draw_at,r.budget]),
   Array.from({length:52},(_,i)=>[i+1,52,starts+i*week,closes+i*week,drawAt+i*week,i<13?184:183]))
 assert.equal((await overview()).current.weeks,52)
 at(starts+51*week)
 await tick()
 const last=(await overview()).current
 assert.deepEqual([last.week,last.weeks,last.budget],[52,52,183])
 at(drawAt+51*week)
 await tick()
 const {current,history}=await overview()
 assert.equal(current,null)
 assert.deepEqual([history[0].week,history[0].weeks],[52,52])
 assert.equal((await panel()).available,9529)
})

test('省略期数默认锁八周、单卡单次、开奖时排除取关、定时和访问并发只开奖一次',async t=>{
 const {db,code,post,member,admin,panel,overview,wallet,schedule,more,at,tick}=await setup(t)
 assert.deepEqual(await overview(),{current:null,history:[]})
 assert.equal((await post('admin/schedule-draw',{...dates(),available:9529})).status,403)
 assert.equal((await admin('schedule-draw',{...dates(),available:9529},'other')).status,409)
 assert.equal((await schedule({available:79})).status,400)
 assert.equal((await schedule({available:9528})).status,409)
 assert.deepEqual((await Promise.all([schedule(),schedule()])).map(r=>r.status).sort(),[200,409])
 const first=await panel()
 assert.equal(first.available,0)
 assert.equal(first.reserved,9529)
 assert.deepEqual(first.rounds.reverse().map(r=>[r.week,r.starts,r.closes,r.draw_at,r.budget]),
   Array.from({length:8},(_,i)=>[i+1,starts+i*week,closes+i*week,drawAt+i*week,i?1191:1192]))
 const join=(extra={})=>member('draw-join',{starts,...extra})
 assert.equal((await join()).status,409)
 at(starts)
 assert.equal((await join({pin:'000000'})).status,403)
 db.exec("UPDATE cards SET status='left'")
 assert.equal((await join()).status,409)
 db.exec("UPDATE cards SET status='active'")
 at(closes-1)
 const attempts=await Promise.all([join(),join()])
 assert.deepEqual(attempts.map(r=>r.status).sort(),[200,409])
 assert.deepEqual(await attempts.find(r=>r.ok).json(),{starts})
 more(15)
 at(closes)
 db.exec("UPDATE cards SET status='left' WHERE number=15")
 assert.equal((await overview()).current.joined,15)
 await tick()
 assert.equal((await wallet()).packets[0].drawn,null)
 at(drawAt)
 await Promise.all([tick(),overview(),tick()])
 const prizes=()=>db.prepare('SELECT * FROM draw_entries WHERE amount>0 ORDER BY amount DESC').all()
 const saved=prizes()
 assert.equal(saved.length,10)
 assert.equal(saved.reduce((s,w)=>s+w.amount,0),1192)
 assert.equal(saved.filter(w=>w.best).length,1)
 assert.equal(saved.find(w=>w.best).amount,saved[0].amount)
 assert.equal(saved.some(w=>w.code===String(15).padStart(16,'0')),false)
 const publicResult=await overview()
 assert.equal(publicResult.current.starts,starts+week)
 assert.equal(publicResult.history[0].winners,10)
 assert.ok(publicResult.history[0].best)
 assert.doesNotMatch(JSON.stringify(publicResult),/code|pin|contact|amount|request|test01|verifier/)
 assert.doesNotMatch(await (await post('public',{code})).text(),/balance|prize|wallet|amount/)
 const report=(await panel()).rounds.at(-1)
 assert.equal(report.eligible,14)
 assert.equal(report.prizes.length,10)
 assert.equal(report.prizes[0].best,1)
 assert.equal(report.prizes[0].amount,saved[0].amount)
 assert.equal((await panel()).reserved,8337)
 assert.equal((await panel()).available,0)
 at(drawAt+week)
 assert.equal((await join({starts:starts+week})).status,409)
 const second=await overview()
 assert.deepEqual(second.history[0],{week:2,weeks:8,...dates(1),winners:0,best:null})
 assert.equal((await panel()).available,1191)
 assert.equal((await schedule({...dates(9),available:1191})).status,409)
 at(drawAt+7*week)
 await tick()
 assert.deepEqual(prizes(),saved)
 const {history}=await overview()
 assert.equal(history.length,8)
 assert.deepEqual(history[7],publicResult.history[0])
 const closed=await panel()
 assert.deepEqual([closed.available,closed.paid,closed.reserved],[8337,1192,0])
 assert.equal((await schedule({...dates(7),available:8337})).status,409)
 assert.equal((await schedule({...dates(8),available:8337})).status,200)
})

test('未领回池，失败重试不重复发奖，余额可跨期累计，兑换和提现互斥',async t=>{
 const {db,code,member,admin,panel,overview,wallet,schedule,at,tick}=await setup(t)
 await schedule()
 at(starts)
 await member('draw-join',{starts})
 at(drawAt)
 db.exec("CREATE TRIGGER busy BEFORE UPDATE ON draw_entries BEGIN SELECT RAISE(ABORT,'busy'); END")
 await assert.rejects(tick)
 assert.equal(db.prepare('SELECT count(drawn) AS n FROM draw_rounds').get().n,0)
 db.exec('DROP TRIGGER busy')
 await overview()
 const first=await wallet()
 assert.ok(first.balance>=1&&first.balance<=1183)
 assert.equal(first.packets[0].best,1)
 assert.equal((await panel()).available,1192-first.balance)
 // Known second packet to cover whole-yuan conversion with fractional change.
 db.prepare('INSERT INTO draw_entries(creator_id,starts,code,joined,amount,best) VALUES(?,?,?,?,321,1)').run('personal',starts+week,code,starts+week)
 at(drawAt+week)
 db.prepare("UPDATE draw_rounds SET drawn=unixepoch(),eligible=1,draw_id='second' WHERE week=2").run()
 const {balance,version}=await wallet()
 assert.equal(balance,first.balance+321)
 const convert=(amount=100)=>member('prize-convert',{version,amount})
 const withdraw=(amount=balance)=>member('prize-withdraw',{version,amount})
 assert.equal((await convert(99)).status,400)
 assert.equal((await convert(10000001)).status,400)
 assert.equal((await convert(10000)).status,409)
 assert.equal((await withdraw(balance+1)).status,409)
 db.exec("CREATE TRIGGER busy BEFORE INSERT ON points BEGIN SELECT RAISE(ABORT,'busy'); END")
 assert.equal((await convert()).status,503)
 assert.equal((await wallet()).balance,balance)
 db.exec('DROP TRIGGER busy')
 const results=await Promise.all([convert(),convert(),withdraw()])
 assert.deepEqual(results.map(r=>r.status).sort(),[200,409,409])
 const response=await results.find(r=>r.ok).json()
 if(response.contribution===0){
   const [{request_id}]=(await (await admin('list')).json()).withdrawals
   await admin('review-prize',{request:request_id,state:'returned',comment:'重试'})
   assert.equal((await member('prize-convert',{version:(await wallet()).version,amount:100})).status,200)
 }else assert.equal(response.tier,'筑基')
 assert.equal((await wallet()).balance,balance-100)
 assert.equal(db.prepare('SELECT sum(score) AS n FROM points').get().n,1)
 const apply=async()=>member('prize-withdraw',{amount:balance-100,version:(await wallet()).version})
 const queue=async()=> (await (await admin('list')).json()).withdrawals
 assert.equal((await apply()).status,200)
 assert.equal((await wallet()).balance,0)
 const [item]=await queue()
 assert.deepEqual([item.kind,item.amount],['prize',balance-100])
 const request=item.request_id
 assert.equal((await admin('complete-prize',{request})).status,409)
 assert.equal((await admin('review-prize',{request,state:'approved'},'other')).status,409)
 assert.equal((await admin('review-prize',{request,state:'returned'})).status,400)
 assert.equal((await admin('review-prize',{request,state:'returned',comment:'核实'})).status,200)
 assert.equal((await wallet()).balance,balance-100)
 assert.equal((await wallet()).actions[0].comment,'核实')
 assert.equal((await apply()).status,200)
 const retry=(await queue())[0].request_id
 assert.notEqual(retry,request)
 const approve=()=>admin('review-prize',{request:retry,state:'approved'})
 assert.equal((await approve()).status,200)
 assert.equal((await approve()).status,409)
 const complete=()=>admin('complete-prize',{request:retry})
 assert.deepEqual((await Promise.all([complete(),complete()])).map(r=>r.status).sort(),[200,409])
 assert.deepEqual(await queue(),[])
 const final=await wallet()
 assert.equal(final.balance,0)
 assert.ok(final.actions[0].sent_at)
 assert.equal(final.actions[0].state,'sent')
 assert.equal((await panel()).paid,balance)
 assert.equal((await panel()).available,1192+1191-balance)
 assert.equal(db.prepare('SELECT amount FROM payouts').get().amount,1)
 assert.deepEqual(db.prepare('PRAGMA foreign_key_check').all(),[])
})

async function backupTools(t,db){
 const {mkdtempSync,rmSync,writeFileSync}=await import('node:fs')
 const {tmpdir}=await import('node:os')
 const {spawnSync}=await import('node:child_process')
 db.exec("DELETE FROM creators WHERE id='other'")
 const dir=mkdtempSync(tmpdir()+'/fans-draw-backup-')
 t.after(()=>rmSync(dir,{recursive:true,force:true}))
 const schema=readdirSync('migrations').sort()
 const backup=()=>({schema,tables:Object.fromEntries(db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT IN ('creators','admin_sessions')").all()
   .map(({name})=>[name,db.prepare('SELECT * FROM '+name).all()]))})
 function check(data,success){
   const path=dir+'/backup.json'
   writeFileSync(path,JSON.stringify(data))
   const run=spawnSync(process.execPath,['scripts/db.js','check',path],{encoding:'utf8'})
   assert.equal(run.status,success?0:1,run.stderr)
   return run.stdout
 }
 return {backup,check,schema}
}

test('旧账单沿用 40% 的校验并保留提现，恢复时拒绝超发、错误最佳和重复扣款',async t=>{
 const {db,code,schedule,member,more,at,tick}=await setup(t)
 const {backup,check,schema}=await backupTools(t,db)
 await member('withdraw',{year:2026})
 const old=backup()
 old.schema=schema.slice(0,16)
 for(const name of ['draw_rounds','draw_entries','prize_actions'])delete old.tables[name]
 const annual=old.tables.periods[0]
 delete annual.auto_credit
 const line=old.tables.payouts[0]
 annual.snapshot=annual.snapshot.replace('reserve-v3','reserve-v2')
 annual.invite_units=line.units
 line.audience='invited'
 line.honor_amount=Math.floor(annual.pool*0.4)
 line.amount+=line.honor_amount
 annual.reserve-=line.honor_amount
 assert.match(check(old,true),/withdrawals=1/)
 annual.snapshot=annual.snapshot.replace('reserve-v2','reserve-v3')
 check(old,false)
 await schedule()
 at(starts)
 await member('draw-join',{starts})
 more(10)
 at(drawAt)
 await tick()
 const current=backup()
 check(current,true)
 const wrongCredit=structuredClone(current)
 wrongCredit.tables.periods[0].auto_credit=1
 check(wrongCredit,false)
 const wrongFunding=structuredClone(current)
 wrongFunding.tables.draw_rounds[0].funding++
 check(wrongFunding,false)
 const legacy=structuredClone(current)
 legacy.schema=schema.slice(0,17)
 legacy.tables.periods.forEach(p=>{delete p.auto_credit})
 legacy.tables.draw_rounds.forEach(r=>{delete r.closes;delete r.draw_at;delete r.funding;delete r.weeks})
 legacy.tables.draw_entries.forEach(e=>{delete e.legacy_joined})
 assert.match(check(legacy,true),/draw_entries=10/)
 const late=structuredClone(current)
 late.tables.draw_entries[0].joined=closes
 check(late,false)
 const tooEarly=structuredClone(current)
 tooEarly.tables.draw_rounds[0].drawn=drawAt-1
 check(tooEarly,false)
 const badBudget=structuredClone(current)
 badBudget.tables.draw_rounds[1].budget+=1
 check(badBudget,false)
 const wrong=structuredClone(current)
 wrong.tables.draw_entries.forEach(e=>e.best=0)
 check(wrong,false)
 const overdraft=structuredClone(current)
 overdraft.tables.prize_actions.push({id:1,creator_id:'personal',code,request_id:'bad',amount:1193,state:'pending',
   created:'2026-01-01',decided:null,sent_at:null,comment:null})
 check(overdraft,false)
})

test('兼容 0020 退款后有缺口的备份，混合 8、1、52 期逐轮核对期数和预算',async t=>{
 const {db,admin,schedule,member,panel,at,tick}=await setup(t)
 const {backup,check,schema}=await backupTools(t,db)
 const day='2025-01-01'
 assert.equal((await admin('revenue-create',{source:'ad',day,cents:10000})).status,200)
 assert.equal((await schedule({available:10129})).status,200)
 at(starts)
 assert.equal((await member('draw-join',{starts})).status,200)
 assert.equal((await admin('revenue-refund',{id:1,version:1,day})).status,200)
 assert.equal((await panel()).shortfall,600)
 const old=backup()
 old.schema=schema.slice(0,20)
 old.tables.draw_rounds.forEach(r=>{delete r.weeks})
 assert.match(check(old,true),/draw_rounds=8/)
 at(drawAt+7*week)
 await tick()
 const {available}=await panel()
 assert.equal((await schedule({...dates(8),available,weeks:1})).status,200)
 at(drawAt+8*week)
 await tick()
 assert.equal((await schedule({...dates(9),available,weeks:52})).status,200)
 const previous=(await panel()).rounds.find(r=>r.starts===starts)
 assert.deepEqual([previous.weeks,previous.winners,previous.prizes[0].amount],[8,1,9529-available])
 const mixed=backup()
 assert.match(check(mixed,true),/draw_rounds=61/)
 for(const corrupt of [
   rows=>rows.pop(),
   rows=>{rows.at(-2).weeks=51},
   rows=>{rows.at(-1).weeks=53},
   rows=>{rows.at(-1).week=51},
   rows=>{rows.at(-1).budget++;rows.at(-2).budget--}
 ]){
   const invalid=structuredClone(mixed)
   corrupt(invalid.tables.draw_rounds.sort((a,b)=>a.starts-b.starts))
   check(invalid,false)
 }
})

test('从 0017 升级保留已发红包和待开奖报名，旧场次仍按原定时间截止',t=>{
 const db=new DatabaseSync(':memory:')
 t.after(()=>db.close())
 const schema=readdirSync('migrations').sort()
 for(const file of schema.slice(0,17))db.exec(readFileSync('migrations/'+file,'utf8'))
 const old=starts-3600,code='0000000000000001'
 db.prepare(`INSERT INTO cards(creator_id,code,number,salt,verifier,status,issued)
   VALUES('personal',?,1,'s','v','active',1)`).run(code)
 for(let i=0;i<8;i++){
   db.prepare("INSERT INTO draw_rounds(creator_id,starts,week,budget) VALUES('personal',?,?,100)").run(old+week*i,i+1)
 }
 db.prepare("UPDATE draw_rounds SET drawn=starts+600,draw_id='first',eligible=1 WHERE week=1").run()
 db.prepare(`INSERT INTO draw_entries(creator_id,starts,code,joined,amount,best)
   VALUES('personal',?,?,?,11,1),('personal',?,?,?,0,0)`).run(old,code,old,old+week,code,old+week+599)
 db.exec(readFileSync('migrations/'+schema[17],'utf8'))
 assert.deepEqual(db.prepare('PRAGMA foreign_key_check').all(),[])
 assert.equal(db.prepare('SELECT balance FROM prize_accounts').get().balance,11)
 const rounds=db.prepare('SELECT * FROM draw_summary ORDER BY starts').all()
 assert.equal(rounds.length,8)
 assert.deepEqual([rounds[0].winners,rounds[0].best,rounds[0].paid],[1,1,11])
 assert.deepEqual([rounds[1].joined,rounds[1].drawn],[1,null])
 for(const r of rounds){
   assert.equal(r.closes,r.starts+600)
   assert.equal(r.draw_at,r.closes)
 }
 assert.throws(()=>db.exec('UPDATE draw_entries SET joined=starts+600'))
})

function legacySeries(db,first){
 const budgets=[254,254,254,254,254,253,253,253]
 db.exec('UPDATE periods SET income=2029,pool=2029,reserve=2029;UPDATE payouts SET amount=0,base_amount=0')
 const insert=db.prepare(`INSERT INTO draw_rounds(creator_id,starts,closes,draw_at,week,budget)
   VALUES('personal',?,?,?,?,?)`)
 budgets.forEach((budget,i)=>{
   const time=first+i*week
   insert.run(time,time+600,time+600,i+1,budget)
 })
 return budgets
}

function reschedule(db){
 db.exec('PRAGMA foreign_keys=ON; BEGIN')
 for(const file of readdirSync('migrations').sort().slice(18))db.exec(readFileSync('migrations/'+file,'utf8'))
 db.exec('COMMIT')
 assert.deepEqual(db.prepare('PRAGMA foreign_key_check').all(),[])
}

test('0019 把周日 20 点旧场次改为同周周一开放，周日零点封盘、19 点开奖，八期预算逐期保留',async t=>{
 const {db,at,member,post,admin,panel,overview,tick}=await setup(t,18)
 const monday=Date.parse('2026-12-21T00:00:00+08:00')/1000
 const saturday=Date.parse('2026-12-26T12:00:00+08:00')/1000
 const sunday=Date.parse('2026-12-27T00:00:00+08:00')/1000
 const draw=sunday+19*3600,old=sunday+20*3600
 at(saturday)
 const budgets=legacySeries(db,old)
 reschedule(db)
 const {reserved,available,rounds}=await panel()
 assert.deepEqual([reserved,available],[2029,0])
 assert.ok(rounds.every(r=>r.weeks===8))
 assert.deepEqual(rounds.reverse().map(r=>[r.week,r.starts,r.closes,r.draw_at,r.budget]),
   budgets.map((budget,i)=>[i+1,monday+i*week,sunday+i*week,draw+i*week,budget]))
 const {current}=await overview()
 assert.deepEqual([current.now,current.starts,current.closes,current.draw_at],[saturday,monday,sunday,draw])
 assert.equal((await member('draw-join',{starts:monday})).status,200)
 // A second, otherwise eligible card distinguishes a closed window from a duplicate.
 assert.equal((await post('cards',{number:2,platform:'demo',fan:'test02',channel:'email',contact:'two@example.org',pin:'401582',agreed:true})).status,201)
 const {code}=db.prepare('SELECT code FROM cards WHERE number=2').get()
 assert.equal((await admin('member',{code,status:'active',identity_key:'two',initial:0,title:''})).status,200)
 at(sunday)
 assert.equal((await member('draw-join',{code,starts:monday})).status,409)
 at(draw-1)
 await tick()
 assert.equal((await overview()).current.joined,1)
 at(draw)
 await tick()
 const {history}=await overview()
 assert.deepEqual([history[0].starts,history[0].draw_at,history[0].winners],[monday,draw,1])
 assert.throws(()=>db.exec('UPDATE draw_rounds SET starts=starts+604800 WHERE week=8'),/Draw calendar locked/)
 assert.throws(()=>db.prepare(`INSERT INTO draw_rounds(creator_id,starts,closes,draw_at,week,budget)
   VALUES('personal',?,?,?,1,100)`).run(old,old+600,old+600),/Weekly calendar required/)
})

test('0019 不改已开奖的第一期，第二期周六的报名随未开奖场次迁移且不能重复报名',async t=>{
 const {db,at,code,member,wallet,panel}=await setup(t,18)
 const old=Date.parse('2026-12-19T10:00:00+08:00')/1000
 const budgets=legacySeries(db,old)
 db.exec("UPDATE draw_rounds SET drawn=draw_at,draw_id='first',eligible=1 WHERE week=1")
 db.prepare(`INSERT INTO draw_entries(creator_id,starts,code,joined,amount,best)
   VALUES('personal',?,?,?,11,1),('personal',?,?,?,0,0)`).run(old,code,old+30,old+week,code,old+week+30)
 const first=()=>db.prepare('SELECT * FROM draw_summary WHERE week=1').get()
 const before=first()
 at(old+week+60)
 reschedule(db)
 assert.deepEqual({...first()},{...before,weeks:8})
 const {rounds,paid}=await panel()
 assert.equal(paid,11)
 assert.deepEqual(rounds.reverse().slice(1).map(r=>[r.week,r.starts,r.closes,r.draw_at,r.budget]),
   budgets.slice(1).map((budget,i)=>[i+2,starts+(i-1)*week,closes+(i-1)*week,drawAt+(i-1)*week,budget]))
 const second=starts-week
 const {balance,packets}=await wallet()
 assert.equal(balance,11)
 assert.deepEqual(packets.map(p=>[p.starts,p.drawn,p.amount,p.best]),[[second,null,0,0],[old,old+600,11,1]])
 const result=await (await member('draw-result',{starts:second})).json()
 assert.equal(result.joined,old+week+30)
 assert.equal((await member('draw-join',{starts:second})).status,409)
 assert.equal((await member('draw-join',{starts:second,confirmExisting:true})).status,200)
})

test('0019 保留旧周日报名原始时间，转入同周后可正常获奖',async t=>{
 const {db,code,at,tick,wallet}=await setup(t,18)
 const old=drawAt+3600
 legacySeries(db,old)
 db.prepare("INSERT INTO draw_entries(creator_id,starts,code,joined) VALUES('personal',?,?,?)").run(old,code,old+30)
 at(old+60)
 reschedule(db)
 const entry=db.prepare('SELECT * FROM draw_entries').get()
 assert.deepEqual([entry.starts,entry.joined,entry.legacy_joined],[starts,closes-1,old+30])
 await tick()
 const {balance,packets}=await wallet()
 assert.ok(balance>0)
 assert.equal(packets.length,1)
 assert.deepEqual([packets[0].starts,packets[0].best,packets[0].drawn],[starts,1,old+60])
})

test('0019 对已按周一至周六排好的新场次及报名不作修改',async t=>{
 const {db,at,member}=await setup(t,18)
 at(starts)
 for(let i=0;i<8;i++)db.prepare("INSERT INTO draw_rounds(creator_id,starts,closes,draw_at,week,budget) VALUES('personal',?,?,?,?,?)")
   .run(starts+i*week,closes+i*week,drawAt+i*week,i+1,i?1191:1192)
 assert.equal((await member('draw-join',{starts})).status,200)
 const rounds=()=>db.prepare('SELECT * FROM draw_summary ORDER BY starts').all()
 const before=rounds()
 reschedule(db)
 assert.deepEqual(rounds().map(r=>({...r})),before.map(r=>({...r,weeks:8})))
 const entry=db.prepare('SELECT * FROM draw_entries').get()
 assert.deepEqual([entry.starts,entry.joined,entry.legacy_joined],[starts,starts,null])
})

test('整轮 8 周可供 1,000 人报名，每周 10 名且 80 个红包合计不超支',async t=>{
 const {db,schedule,at,tick,panel,overview}=await setup(t)
 assert.equal((await schedule()).status,200)
 db.exec(`WITH RECURSIVE numbers(i) AS (VALUES(2) UNION ALL SELECT i+1 FROM numbers WHERE i<1000)
   INSERT INTO cards(creator_id,code,number,salt,verifier,status,issued)
   SELECT 'personal',printf('%016d',i),i,'s','v','active',1 FROM numbers`)
 for(let i=0;i<8;i++){
   const when=starts+i*week
   at(when)
   db.prepare(`INSERT INTO draw_entries(creator_id,starts,code,joined)
     SELECT creator_id,?,code,unixepoch() FROM cards WHERE creator_id='personal'`).run(when)
   at(drawAt+i*week)
   await tick()
   const {rounds,available,reserved,paid}=await panel()
   assert.equal(available,0)
   assert.equal(reserved,1191*(7-i))
   assert.equal(paid+reserved,9529)
   const r=rounds.find(r=>r.starts===when)
   assert.deepEqual([r.joined,r.eligible,r.winners,r.paid],[1000,1000,10,i?1191:1192])
   assert.equal(r.prizes.filter(p=>p.best).length,1)
   assert.equal(new Set(r.prizes.map(p=>p.code)).size,10)
 }
 const result=await overview()
 assert.equal(result.current,null)
 assert.deepEqual(result.history.map(r=>r.week),[8,7,6,5,4,3,2,1])
 assert.equal(db.prepare('SELECT count(*) AS n FROM draw_entries WHERE amount>0').get().n,80)
 assert.equal(db.prepare('SELECT sum(balance) AS cents FROM prize_accounts').get().cents,9529)
})

test('最低八周预算每包一分，金额并列时只产生一位手气最佳',async t=>{
 const {db,schedule,at,tick,more,member,panel}=await setup(t)
 db.exec('UPDATE periods SET income=80,pool=80,reserve=80;UPDATE payouts SET amount=0,base_amount=0')
 assert.equal((await schedule({available:80})).status,200)
 at(starts)
 await member('draw-join',{starts})
 more(10)
 at(drawAt)
 await tick()
 const {rounds,reserved,paid}=await panel()
 assert.deepEqual([reserved,paid],[70,10])
 assert.equal(rounds.at(-1).prizes.filter(p=>p.best).length,1)
 assert.ok(rounds.at(-1).prizes.every(p=>p.amount===1))
})

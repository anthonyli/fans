import {test} from 'node:test'
import assert from 'node:assert/strict'
import {DatabaseSync} from 'node:sqlite'
import {readFileSync,readdirSync} from 'node:fs'
import worker from '../server/worker.js'

function setup(t,seed){
 const db=new DatabaseSync(':memory:')
 t.after(()=>db.close())
 db.exec('PRAGMA foreign_keys=ON')
 for(const file of readdirSync('migrations').sort()){
   if(file==='0013_card_review.sql')seed?.(db)
   db.exec(readFileSync('migrations/'+file,'utf8'))
 }
 db.exec("INSERT INTO creators(id) VALUES('other')")
 const env={PIN_PEPPER:crypto.randomUUID(),ADMIN_TOKEN:'test',DB:{
   prepare:q=>({bind:(...args)=>({
     first:()=>db.prepare(q).get(...args),run:()=>db.prepare(q).run(...args),
     all:()=>({results:db.prepare(q).all(...args)})
   })})
 }}
 const request=(path,data,admin=false,creator='personal')=>worker.fetch(new Request('http://localhost/api/'+path,{
   method:data?'POST':'GET',headers:{'Content-Type':'application/json',...(admin?{Authorization:'Bearer test'}:{})},
   body:JSON.stringify(data)
 }),{...env,CREATOR_ID:creator})
 const manage=(path,data={},creator)=>request('admin/'+path,data,true,creator)
 const list=async()=> (await manage('list')).json()
 const get=async path=> (await request(path)).json()
 const check=async application=> (await request('application',application)).json()
 return {db,request,manage,list,get,check}
}

const applicant={number:100,platform:'demo',fan:'test',channel:'qq',contact:'123456',pin:'162357',agreed:true}
const approve=code=>({code,status:'active',initial:0,title:'',identity_key:'verified'})

test('审核前只返回申请码，拒绝后原号、账号和联系方式立即可重用，旧凭证不能串到新卡',async t=>{
 const {db,request,manage,list,get,check}=setup(t)
 const first=await (await request('cards',applicant)).json()
 assert.deepEqual(Object.keys(first).sort(),['receipt','status'])
 assert.match(first.receipt,/^\d{20}$/)
 const [{code}]=(await list()).members
 assert.deepEqual(await get('numbers'),[100])
 assert.deepEqual(await get('card-wall'),[])
 assert.deepEqual(await check(first),{status:'pending'})
 assert.equal((await request('application',first,false,'other')).status,404)
 assert.equal((await request('public',{code})).status,403)
 assert.equal((await request('cards',applicant)).status,409)
 assert.equal((await manage('member',{...approve(code),status:'left'})).status,409)
 assert.equal((await manage('member',{code,status:'review',initial:0,title:''})).status,200)
 assert.equal((await request('admin/reject-member',{code})).status,403)
 assert.equal((await request('admin/rejections',{})).status,403)
 assert.equal((await manage('reject-member',{code},'other')).status,409)
 assert.deepEqual(await check(first),{status:'pending'})
 // If archiving fails, the number must stay reserved.
 db.exec("CREATE TRIGGER archive_error BEFORE INSERT ON rejected_cards BEGIN SELECT RAISE(ABORT,'archive error'); END;")
 assert.equal((await manage('reject-member',{code})).status,503)
 assert.deepEqual(await get('numbers'),[100])
 db.exec('DROP TRIGGER archive_error')
 assert.equal((await manage('reject-member',{code})).status,200)
 assert.deepEqual(await get('numbers'),[])
 assert.deepEqual((await list()).members,[])
 assert.deepEqual(await check(first),{status:'rejected'})
 const second=await (await request('cards',applicant)).json()
 const [next]=(await list()).members
 assert.notEqual(next.code,code)
 assert.equal((await manage('reject-member',{code})).status,409)
 assert.equal((await manage('member',approve(code))).status,409)
 assert.equal((await manage('member',approve(next.code))).status,200)
 assert.deepEqual(await check(second),{code:next.code,number:100,status:'active',tier:'凝气',title:'',contribution:0})
 assert.deepEqual(await check(first),{status:'rejected'})
 assert.equal((await request('public',{code})).status,404)
 assert.deepEqual(await get('card-wall'),[{number:100,tier:'凝气'}])
 assert.equal((await manage('reject-member',{code:next.code})).status,409)
 assert.equal((await manage('member',{...approve(next.code),status:'review'})).status,200)
 assert.equal((await manage('reject-member',{code:next.code})).status,409)
 const {records}=await (await manage('rejections')).json()
 assert.equal(records.length,1)
 assert.equal(records[0].number,100)
 assert.equal(records[0].fan,applicant.fan)
 assert.ok(records[0].rejected_at)
 assert.doesNotMatch(JSON.stringify(records),/code|receipt|verifier|salt|pin/)
 assert.deepEqual((await (await manage('rejections',{},'other')).json()).records,[])
})

test('升级后可拒绝旧申请并归档旧证明，撤销专属邀请，不影响已发卡成员',async t=>{
 const code='1234567890123456',invite='old-invite'
 const {db,request,manage,list}=setup(t,db=>{
   db.prepare("INSERT INTO invitations(creator_id,token,label,kind) VALUES('personal',?,'old label','colleague')").run(invite)
   db.prepare("INSERT INTO cards(creator_id,code,number,salt,verifier,status,invite) VALUES('personal',?,100,'s','v','pending',?)").run(code,invite)
   db.prepare("INSERT INTO proofs(creator_id,code,request_id,description,images,fingerprint) VALUES('personal',?,'p','old proof','[]','f')").run(code)
   db.exec("INSERT INTO cards(creator_id,code,number,salt,verifier,status) VALUES('personal','1111111111111111',101,'s','v','active')")
 })
 assert.equal((await request('public',{code})).status,403)
 assert.equal((await manage('reject-member',{code})).status,200)
 assert.equal((await request('public',{code})).status,404)
 assert.equal((await request('cards',{...applicant,invite})).status,403)
 const data=await list()
 assert.equal(data.capacity.issued,0)
 assert.equal(data.proofs.length,0)
 assert.equal(data.members[0].issued,1)
 assert.equal((await (await manage('rejections')).json()).records[0].label,'old label')
 assert.equal(db.prepare('SELECT description FROM rejected_proofs').get().description,'old proof')
 assert.deepEqual(db.prepare('PRAGMA foreign_key_check').all(),[])
})

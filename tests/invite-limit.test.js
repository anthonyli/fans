import {test} from 'node:test'
import assert from 'node:assert/strict'
import {DatabaseSync} from 'node:sqlite'
import {readFileSync,readdirSync} from 'node:fs'
import worker from '../server/worker.js'

test('邀请上限、撤回、最后一席与领卡在数据库内互斥',async t=>{
 const db=new DatabaseSync(':memory:')
 t.after(()=>db.close())
 for(const file of readdirSync('migrations').sort()) db.exec(readFileSync('migrations/'+file,'utf8'))
 const env={CREATOR_ID:'personal',PIN_PEPPER:crypto.randomUUID(),ADMIN_TOKEN:'test',
   DB:{prepare:q=>({bind:(...args)=>({first:()=>db.prepare(q).get(...args),run:()=>db.prepare(q).run(...args),
     all:()=>({results:db.prepare(q).all(...args)})})})}}
 const post=(path,data={},admin=true)=>worker.fetch(new Request('http://localhost/api/'+path,{
   method:'POST',headers:{'Content-Type':'application/json',...(admin?{Authorization:'Bearer test'}:{})},body:JSON.stringify(data)
 }),env)
 const capacity=async()=> (await (await post('admin/list')).json()).capacity
 const set=seats=>post('admin/limit',{seats})
 const issue=()=>post('admin/invite',{label:'test',kind:'colleague'})
 const claim=invite=>post('cards',{number:1,invite,fan:'demo',platform:'test',contact:'abcdef',channel:'wechat',pin:'135790',agreed:true},false)
 assert.deepEqual(await capacity(),{seats:30,issued:0,ordinary:0})
 assert.equal((await post('admin/limit',{seats:2},false)).status,403)
 for(const bad of [-1,0.5,1001,null,'1'])assert.equal((await set(bad)).status,400)
 assert.equal((await set(0)).status,200)
 assert.equal((await issue()).status,409)
 await set(1)
 const pair=await Promise.all([issue(),issue()])
 assert.deepEqual(pair.map(r=>r.status).sort(),[200,409])
 const {token}=await pair.find(r=>r.ok).json()
 assert.equal((await set(0)).status,409)
 assert.equal((await post('admin/revoke',{token},false)).status,403)
 assert.equal((await post('admin/revoke',{token})).status,200)
 assert.equal((await claim(token)).status,403)
 assert.equal((await capacity()).issued,0)
 const last=await (await issue()).json()
 const add=db.prepare("INSERT INTO cards(creator_id,code,number,salt,verifier) VALUES('personal',?,?,'s','v')")
 for(let i=2;i<=1000;i++) add.run(String(i).padStart(16,'0'),i)
 assert.equal((await claim('')).status,409)
 assert.equal((await claim(last.token)).status,201)
 assert.equal((await post('admin/revoke',last)).status,409)
 assert.deepEqual(await capacity(),{seats:1,issued:1,ordinary:999})
 await set(30)
 assert.equal((await issue()).status,409)
})

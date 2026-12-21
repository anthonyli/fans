import test from 'node:test'
import assert from 'node:assert/strict'
import worker from '../server/worker.js'

test('预约仅限绑定的创作者从已验证的后台处理',async()=>{
 const calls=[]
 const env={
   CREATOR_ID:'personal',COFFEE_OWNER_ID:'personal',PIN_PEPPER:'test',ADMIN_TOKEN:'test',DB:{},
   COFFEE_ADMIN:{fetch:async(url,init)=>{
     calls.push(JSON.parse(init.body))
     return Response.json({items:[],counts:{pending:0,confirmed:0,cancelled:0},pageSize:20})
   }}
 }
 function post(action,body={},overrides={},key='test',origin='http://localhost'){
   const headers={'Content-Type':'application/json',Origin:origin}
   if(key)headers.Authorization='Bearer '+key
   const req=new Request('http://localhost/api/'+action,{method:'POST',headers,body:JSON.stringify(body)})
   return worker.fetch(req,{...env,...overrides})
 }
 for(const route of ['admin/bookings','admin/booking-update']){
   assert.equal((await post(route,{}, {},'')).status,403)
   assert.equal((await post(route,{}, {},'incorrect')).status,403)
   assert.equal((await post(route,{}, {},'test','https://elsewhere.example')).status,403)
   assert.equal((await post(route,{}, {CREATOR_ID:'second'})).status,404)
   assert.equal((await post(route,{}, {COFFEE_ADMIN:undefined})).status,404)
   assert.equal((await post(route,{}, {COFFEE_OWNER_ID:undefined})).status,404)
 }
 assert.equal((await post('bookings')).status,400)
 assert.equal(calls.length,0)
 const list=await post('admin/bookings',{action:'booking-update',status:'pending',price:0})
 assert.equal(list.status,200)
 assert.equal(list.headers.get('cache-control'),'no-store')
 assert.deepEqual(calls,[{action:'bookings',status:'pending'}])
 const unavailable=await post('admin/bookings',{}, {COFFEE_ADMIN:{fetch:async()=>new Response('unavailable',{status:503})}})
 assert.equal(unavailable.status,503)
})

test('共享 Worker 只公开预约资源和访客接口，管理仍需 Fans 鉴权',async()=>{
 const env={
   CREATOR_ID:'personal',COFFEE_OWNER_ID:'personal',COFFEE_SHARED:'1',
   ADMIN_TOKEN:'test',PIN_PEPPER:'test',
   ASSETS:{fetch:async()=>new Response('Coffee')},
   DB:{prepare:()=>({bind:()=>({all:async()=>({results:[]})})}),batch:async()=>[{results:[]},{results:[]}]}
 }
 const get=(path,vars={})=>worker.fetch(new Request('http://localhost/coffee/'+path),{...env,...vars})
 const post=(path,key)=>worker.fetch(new Request('http://localhost/'+path,{
   method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+key},
   body:JSON.stringify({status:'pending'})
 }),env)
 for(const path of ['','app.js','history.js','style.css','icon.svg','wechat.png','api/availability']){
   assert.equal((await get(path)).status,200)
   assert.equal((await get(path,{COFFEE_SHARED:undefined})).status,404)
   assert.equal((await get(path,{CREATOR_ID:'another'})).status,404)
 }
 for(const path of ['admin','admin.js','api/admin/bookings','api/cards','api/numbers','_headers'])
   assert.equal((await get(path)).status,404)
 assert.equal((await post('coffee/api/admin/bookings','test')).status,404)
 assert.equal((await post('api/admin/bookings','no')).status,403)
 assert.equal((await post('api/admin/bookings','test')).status,200)
})

test('Pages 按域名分流，并保留请求体和同源校验',async t=>{
 const {default:gateway}=await import('../deploy/pages/_worker.js')
 t.mock.method(globalThis,'fetch',async req=>Response.json({
   url:req.url,origin:req.headers.get('origin'),body:await req.text()
 }))
 for(const [host,prefix] of [['fans.sangmu.me',''],['coffee.sangmu.me','/coffee']]){
   const request=origin=>new Request('https://'+host+'/api/bookings?x=1',{method:'POST',headers:{origin},body:'{}'})
   const response=await gateway.fetch(request('https://'+host))
   const {url,origin,body}=await response.json()
   assert.equal(url,origin+prefix+'/api/bookings?x=1')
   assert.equal(body,'{}')
   assert.equal((await gateway.fetch(request('https://example.org'))).status,403)
 }
 assert.equal((await gateway.fetch(new Request('https://example.org/'))).status,404)
})

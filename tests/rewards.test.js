import {test} from 'node:test'
import assert from 'node:assert/strict'
import '../shared/rewards.js'

const {settle, settleGroups, levels, weights, promotionTenths}=globalThis.demoRewards
const member=(initial=0,prior=0,requests=[])=>({
 initial,prior,requests,follow:'active',counts:weights.map(()=>0),extra:0
})
const pool=30000000n // 30 万元，单位为分

test('首页六境的全额、晋升和免折扣权重与实际结算一致',()=>{
 assert.equal(promotionTenths,7)
 assert.deepEqual(levels.map(r=>r.min),[0,1,10,40,100,200])
 for(const [i,rank] of levels.entries()){
  const waived=member(0,rank.min,[{tier:i,status:'approved'}])
  const invited={...member(i),invited:true}
  const {profiles}=settle([invited,member(i),member(0,rank.min),waived,{...waived,follow:'left'}],weights,pool)
  const discounted=i?rank.weight*promotionTenths/10:1
  assert.deepEqual(profiles.map(r=>r.tier),[i,i,i,i,i])
  assert.deepEqual(profiles.map(r=>r.units/10),[rank.weight,discounted,discounted,rank.weight,0])
 }
})

const direct=()=>({...member(2),invited:true})
const sum=values=>values.reduce((a,b)=>a+b,0n)
test('网上粉丝手动升级和贡献晋升同级同权，受邀授予全额，只有受邀者有专享',()=>{
 const r=settleGroups([member(),member(2),member(0,10),member(2,10),direct()],weights,pool,30)
 assert.deepEqual(r.scores,[0,70,70,70,100])
 // Equal weights can differ by one cent when the last cents are allocated.
 const honors=r.parts.slice(1,4).map(p=>Number(p.honor))
 assert.ok(Math.min(...honors)>0&&Math.max(...honors)-Math.min(...honors)<=1)
 assert.deepEqual(r.parts.map(p=>p.seat),[0n,0n,0n,0n,300000n])
 assert.ok(r.parts.every(p=>p.base===6000n))
 assert.equal(sum(r.amounts)+r.reserve,pool)
})

test('手动升级不叠加折扣，免折扣限本级，贡献更高时按更高境界计',()=>{
 const waiver=[{tier:2,status:'approved'}]
 const r=settleGroups([member(2,0,waiver),member(3,10,waiver),member(1,40),
   {...member(1,40),invited:true},{...member(2),follow:'left'}],weights,pool,30)
 assert.deepEqual(r.scores,[100,140,140,140,0])
 assert.deepEqual(r.profiles.map(p=>p.tier),[2,3,3,3,2])
 assert.equal(r.amounts[4],0n)
})

test('30 个受邀名额只到 10 位，专享空席 6 万与固定 6 万入池，全额对账',()=>{
 const members=[...Array.from({length:10},direct),...Array.from({length:990},()=>member())]
 const r=settleGroups(members,weights,pool,30)
 assert.deepEqual(r.paid,{base:6000000n,honor:9000000n,seat:3000000n})
 assert.deepEqual(r.held,{base:0n,honor:0n,seat:6000000n})
 assert.equal(r.reserve,12000000n)
 assert.equal(r.parts[0].seat,300000n)
 assert.equal(sum(r.amounts)+r.reserve,pool)
 members[0].follow='left'
 const next=settleGroups(members,weights,pool,30)
 assert.equal(next.amounts[0],0n)
 assert.equal(next.reserve,12306000n)
 assert.equal(next.parts[1].seat,300000n)
})

test('晋升、免折扣、取关不增加基础份额；升上来没有专享',()=>{
 for(const n of [0,70,300,600,969,970]){
   const members=[...Array.from({length:30},direct),...Array.from({length:970},(_,i)=>member(0,i<n?10:0))]
   const r=settleGroups(members,weights,pool,30)
   assert.ok(r.parts.every(p=>p.base===6000n))
   assert.ok(r.parts.slice(30).every(p=>p.seat===0n))
   assert.ok(r.amounts.slice(30,30+n).every(p=>p>6000n))
   assert.ok(r.amounts.slice(30+n).every(p=>p===6000n))
   assert.equal(r.reserve,6000000n)
   assert.equal(sum(r.amounts)+r.reserve,pool)
   if(n){
     const approved=member(0,10,[{tier:2,status:'approved'}])
     members[30]=approved
     const after=settleGroups(members,weights,pool,30)
     assert.ok(after.parts[30].honor>r.parts[30].honor)
     assert.equal(after.parts[30].seat,0n)
     assert.equal(sum(after.amounts)+after.reserve,pool)
   }
 }
})

test('零名额、零荣誉权重、尾差、空席都进入公共奖池',()=>{
 for(const amount of [0n,1n,4999n,30000001n,1000000000000n]){
   const r=settleGroups([member()],weights,amount,0)
   assert.equal(r.amounts[0],amount/5000n)
   assert.equal(r.held.honor,amount*3n/10n)
   assert.equal(r.reserve+sum(r.amounts),amount)
   const active=settleGroups([direct(),member(0,10),member()],weights,amount,31)
   assert.equal(active.parts[0].seat,amount*3n/10n/31n)
   assert.equal(active.reserve+sum(active.amounts),amount)
 }
 assert.throws(()=>settleGroups([direct()],weights,pool,0))
})

test('试算和年度结算使用同样的分配规则',async()=>{
 const {modelPlan}=await import('../web/admin/model-plan.ts')
 for(const [active,invited,promoted] of [[1000,10,300],[800,30,300],[1,0,0],[0,0,0]]){
  const r=modelPlan(30000000,active,invited,promoted,30)
  const members=Array.from({length:active},(_,i)=>i<invited?direct():member(0,i<invited+promoted?10:0))
  const bill=settleGroups(members,weights,pool,30)
  assert.equal(r.held,Number(bill.reserve))
  assert.equal(r.groups.reduce((s,g)=>s+g.amount,0),Number(sum(bill.amounts)))
 }
})

test('年度预览示例，53 张卡、33 位荣誉成员、27 个受邀席位，公共奖池 95.29 元',()=>{
 const members=Array.from({length:53},(_,i)=>i<27?direct():member(0,i<33?1:0))
 const r=settleGroups(members,weights,22632n,30)
 assert.deepEqual(r.paid,{base:212n,honor:6789n,seat:6102n})
 assert.deepEqual(r.held,{base:4314n,honor:0n,seat:687n})
 assert.equal(r.publicShare,4526n)
 assert.equal(r.reserve,9529n)
 assert.equal(sum(r.amounts)+r.reserve,22632n)
})

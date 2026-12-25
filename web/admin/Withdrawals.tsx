import {useState} from 'react'
import {call,num,yuan,type Data,type Member,type Reload,type Withdrawal} from './model'
import {useAction} from './Shared'

type Props={open:(code:string)=>void,reload:Reload}
function RequestRow({item,member,open,reload}:{item:Withdrawal,member:Member}&Props){
 const {run,busy,notice}=useAction()
 const [returning,setReturning]=useState(false),[reason,write]=useState('')
 const approved=item.state==='approved'
 const source=item.kind==='prize'?'每周红包':item.year+' 年'
 const kind=item.kind==='prize'?'prize':'withdrawal'
 const label=num(member.number)+' · '+source+' · '+yuan(item.amount)
 function decide(state:'approved'|'returned'|'complete'){
   if(state==='approved'&&!confirm('通过 '+label+' 的提现申请？通过后请联系本人，手动转账。'))return
   if(state==='complete'&&!confirm('确认已联系本人，并已手动转账给 '+label+'？标记完成后不能撤销。'))return
   run(async()=>{
     const request=item.request_id
     if(state==='complete')await call('complete-'+kind,{request})
     else await call('review-'+kind,{request,state,comment:reason})
     await reload()
   })
 }
 return <article className="cashout">
  <div className="byline">
   <button className="subtle" onClick={()=>open(item.code)}>{num(member.number)}　{member.fan}</button>
   <span>{source}</span><b>{yuan(item.amount)}</b>
   <small>{item.created} UTC</small>
  </div>
  <div className="review-form">
   {approved?<><span>待转账</span>
    <button className="secondary" onClick={()=>open(item.code)}>查看联系方式</button>
    <button className="primary" disabled={busy} onClick={()=>decide('complete')}>已转账，标记完成</button></>
   :returning?<><input aria-label="退回原因" placeholder="填写退回原因，粉丝可见" maxLength={300} value={reason} onChange={e=>write(e.target.value)}/>
    <button className="secondary" disabled={busy} onClick={()=>setReturning(false)}>取消</button>
    <button className="primary" disabled={busy||!reason.trim()} onClick={()=>decide('returned')}>确认退回</button></>
   :<><span>待审核</span>
    <button className="secondary" disabled={busy} onClick={()=>setReturning(true)}>退回</button>
    <button className="primary" disabled={busy} onClick={()=>decide('approved')}>通过审核</button></>}
  </div>
  {notice}
 </article>
}
export function Withdrawals({data,open,reload}:{data:Data}&Props){
 const members=new Map(data.members.map(m=>[m.code,m]))
 const pending=data.withdrawals.filter(w=>w.state==='pending').length
 return <section className="ledger budget">
  <div className="bar"><h2>提现申请</h2><span>待审核 {pending}　待转账 {data.withdrawals.length-pending}</span></div>
  {data.withdrawals.length?<><p>点击编号查看联系方式。审核通过后，请联系本人核对，手动转账后再标记完成。</p>
   <div className="scroll">{data.withdrawals.map(item=><RequestRow key={item.request_id} item={item} member={members.get(item.code)!} open={open} reload={reload}/>)}</div></>
   :<p>暂无待处理的提现申请。已处理记录可在公共奖池或年度账单查看。</p>}
 </section>
}

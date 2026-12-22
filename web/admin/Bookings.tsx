import {beijingDate} from '../shared/Revenue'
import {useEffect,useState} from 'react'
import {ChevronLeft,ChevronRight} from 'lucide-react'
import {call} from './model'
import {CopyField,Empty,useAction} from './Shared'

const states={pending:'待确认',confirmed:'已确认',cancelled:'已取消'}
type Status=keyof typeof states
type Booking={
 id:number,slot:string,mode:'online'|'offline',minutes:number,price:number,requested_discount:number,
 payment?:'paid'|'refunded',name:string,wechat:string,contact:string,topic:string
}
type List={counts:Record<Status,number>,items:Booking[],pageSize:number}
type Decision='confirm'|'original'|'cancel'

export function Bookings({refresh}:{refresh:number}){
 const [status,filter]=useState<Status>('pending')
 const [page,go]=useState(1)
 const [list,setList]=useState<List>()
 const [error,setError]=useState('')
 const [revision,reload]=useState(0)
 const {busy,notice,run}=useAction()
 useEffect(()=>{
   let active=true
   setError('')
   setList(undefined)
   call<List>('bookings',{status,page}).then(result=>{
     if(!active)return
     if(page>1&&!result.items.length)go(Math.max(1,Math.ceil(result.counts[status]/result.pageSize)))
     else setList(result)
   }).catch(e=>{if(active)setError(e.message||'预约加载失败。')})
   return ()=>{active=false}
 },[status,page,revision,refresh])

 function decide(item:Booking,decision:Decision){
   const cancel=decision==='cancel',original=decision==='original'
   const amount=item.price+(original?item.requested_discount:0)
   const subject=item.name+' · '+item.slot.replace('T',' ')
   const question=cancel?'取消 '+subject+' 的预约并释放时段？'+(item.payment==='paid'?'已入账金额将保留，实际退款后请到公开账本登记。':''):
     subject+'\n'+(original?'已与对方商定按原价':item.requested_discount?'已核实关注满 7 天，按粉丝价':'按预约价')+' ¥'+amount+' 确认预约？'
   if(!window.confirm(question))return
   run(async()=>{
     await call('booking-update',{id:item.id,slot:item.slot,status,decision})
     reload(n=>n+1)
   },cancel?'预约已取消，时段已释放。':'已确认预约，金额 ¥'+amount+'。')
 }

 const pages=list?Math.ceil(list.counts[status]/list.pageSize):0
 return <>
   <div className="title"><h1>咨询预约</h1>
    <p>时间均为北京时间。请在微信核对粉丝资格、费用和安排。这里的操作不会自动通知对方。</p>
   </div>
   <div className="tabs">{(Object.keys(states) as Status[]).map(key=>
     <button key={key} disabled={busy} aria-pressed={status===key} onClick={()=>{filter(key);go(1)}}>
       {states[key]} <span>{list?.counts[key]}</span>
     </button>)}</div>
   {notice}
   {error?<p className="alert" role="alert">{error}<button className="subtle" onClick={()=>reload(n=>n+1)}>重试</button></p>:
    !list?<div className="skeleton" role="status">正在加载预约…</div>:
    <section className="ledger" aria-label={states[status]+'的预约'}>
     {!list.items.length&&<Empty title={'暂无'+states[status]+'的预约'}/>}
     {list.items.map(item=><article className="booking" key={item.id}>
       <div className="byline">
         <h3>{item.slot.replace('T','　')}</h3>
         <span>{item.mode==='online'?'线上':'线下'}咨询 · {item.minutes} 分钟</span>
         <strong>¥{item.price}</strong>
         {status==='pending'&&item.requested_discount>0&&<span className="state">已申请减 ¥{item.requested_discount}，待核对关注时间</span>}
         {item.payment&&<span className="state">{item.payment==='paid'?'已入账':'已退款'}</span>}
         <small>预约 #{item.id}</small>
       </div>
       <div className="booking-details">
         <div><strong>{item.name}</strong>
          {item.contact&&<small>备用联系方式　{item.contact}</small>}
          <p>{item.topic||'未填写咨询问题'}</p>
         </div>
         <CopyField label="微信号" value={item.wechat}/>
       </div>
       {status!=='cancelled'&&<div className="review-form">
         {status==='pending'&&<>
           <button className="primary" disabled={busy} onClick={()=>decide(item,'confirm')}>{item.requested_discount?'按粉丝价确认':'确认预约'}</button>
           {item.requested_discount>0&&<button className="secondary" disabled={busy} onClick={()=>decide(item,'original')}>按原价 ¥{item.price+item.requested_discount} 确认</button>}
         </>}
         {status==='confirmed'&&!item.payment&&<form className="receive" onSubmit={event=>{
           event.preventDefault()
           const fields=new FormData(event.currentTarget)
           const day=fields.get('day'),dividend=fields.has('dividend')
           if(!window.confirm('已收到 ¥'+item.price+'？确认后，公开账本将显示 '+day+' 的付费咨询收入，'+(dividend?'计入分红。':'不计入分红。')))return
           run(async()=>{
             await call('revenue-booking',{id:item.id,slot:item.slot,price:item.price,page,day,dividend})
             reload(n=>n+1)
           },'收款已记入公开账本。')
         }}>
           <label>到账日期<input name="day" type="date" required max={beijingDate()} defaultValue={beijingDate()}/></label>
           <label className="dividend-option"><input type="checkbox" name="dividend" defaultChecked/>计入分红</label>
           <button className="primary" disabled={busy}>确认收款并入账</button>
         </form>}
         <button className="subtle" disabled={busy} onClick={()=>decide(item,'cancel')}>取消预约</button>
       </div>}
     </article>)}
     {pages>1&&<div className="pager">
       <span>第 {page} / {pages} 页</span>
       <button aria-label="上一页" disabled={busy||page===1} onClick={()=>go(page-1)}><ChevronLeft/></button>
       <button aria-label="下一页" disabled={busy||page===pages} onClick={()=>go(page+1)}><ChevronRight/></button>
     </div>}
    </section>}
 </>
}

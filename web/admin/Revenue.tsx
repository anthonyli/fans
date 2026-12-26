import {useState} from 'react'
import {ArrowUpRight,Plus} from 'lucide-react'
import {amount,beijingDate,Entry,Report,sources,TotalsRow,useReport} from '../shared/Revenue'
import {call} from './model'
import {Empty,Sheet,useAction} from './Shared'

type Receipt=Entry&{dividend:boolean,id:number,version:number,booking_id:number|null,note:string,refunded_on:string|null}
type Edit={mode:'create'}|{mode:'edit'|'refund'|'delete',row:Receipt}
const load=(page:number)=>call<Report<Receipt>>('revenue',{page})
const titles={create:'记一笔收入',edit:'修改收入',refund:'登记退款',delete:'删除记录'}

function Editor({edit,close,saved,coffeeEnabled}:{edit:Edit,close:()=>void,saved:()=>void,coffeeEnabled:boolean}){
 const {busy,run,notice}=useAction()
 const {mode}=edit
 const row=edit.mode==='create'?undefined:edit.row
 const today=beijingDate()
 const undo=mode==='refund'&&!!row?.refunded_on
 const title=undo?'撤销退款':titles[mode]
 return <Sheet title={title} close={()=>{if(!busy)close()}}>
   {row&&<p>{row.day}　{sources[row.source]}　{amount(row.cents)}{row.booking_id&&' · 预约 #'+row.booking_id}</p>}
   <form onSubmit={event=>{
     event.preventDefault()
     const fields=new FormData(event.currentTarget)
     const key={id:row?.id,version:row?.version}
     const day=fields.get('day')
     run(async()=>{
       if(mode==='delete')await call('revenue-delete',key)
       else if(mode==='refund')await call('revenue-refund',{...key,day:undo?null:day})
       else {
         const [yuan,fen='']=String(fields.get('amount')).split('.')
         const cents=Number(yuan)*100+Number(fen.padEnd(2,'0'))
         if(!cents)throw Error('请填写大于 0 的到账金额。')
         await call('revenue-'+mode,{...key,day,cents,source:fields.get('source'),note:fields.get('note'),dividend:fields.has('dividend')})
       }
       saved()
     })
   }}>
     {mode==='delete'?<p>这笔收入和对应的退款将从公开账本中删除，无法恢复。{row?.booking_id&&'原预约保留，可重新登记收款。'}</p>:
      mode==='refund'?undo?<p>撤销 {row?.refunded_on} 的退款后，这笔收入将重新计入合计。</p>:<>
       <label>退款日期<input name="day" type="date" required min={row?.day} max={today} defaultValue={today}/></label>
       <small>请在实际全额退款后登记。账本将在退款当天扣减，系统不会发起转账。</small>
      </>:<>
       <label>收入来源<select name="source" defaultValue={row?.source||''} required>
         <option value="" disabled>请选择来源</option>
         {Object.entries(sources).filter(([key])=>!row?.booking_id||key==='coffee').map(([key,label])=>
           <option key={key} value={key}>{label}</option>)}
       </select></label>
       <label>到账金额（元）<input name="amount" inputMode="decimal" placeholder="0.00" required
         readOnly={!!row?.booking_id} defaultValue={row?(row.cents/100).toFixed(2):''}
         pattern="[0-9]{1,9}([.][0-9]{1,2})?" title="请输入正数，最多九位整数、两位小数"/></label>
       <label>到账日期<input name="day" type="date" required defaultValue={row?.day||today} max={row?.refunded_on||today}/></label>
       <label className="dividend-option"><input type="checkbox" name="dividend" defaultChecked={row?.dividend??true}/>计入分红</label>
       <small>勾选后，净收入的 6% 自动进入公共奖池。取消勾选后只公开收入，不参与分红和入池。</small>
       <label>内部备注（选填）<input name="note" defaultValue={row?.note} maxLength={200} placeholder="仅后台可见"/></label>
       <small>保存后，所有人都能看到日期、来源和金额。{!row&&coffeeEnabled&&'Coffee 预约请在「咨询预约」里确认收款，避免重复记账。'}</small>
      </>}
     {notice}
     <button className={mode==='delete'?'secondary reject':'primary'} disabled={busy}>
       {busy?'保存中…':mode==='delete'?'确认删除':mode==='refund'?title:'保存并公开'}
     </button>
   </form>
 </Sheet>
}

export function Revenue({refresh,coffeeEnabled}:{refresh:number,coffeeEnabled:boolean}){
 const {report,status,pager,reload,go}=useReport(load,refresh)
 const [edit,open]=useState<Edit>()
 const {busy,run,notice}=useAction()
 function toggle({id,version,dividend}:Receipt){
   run(async()=>{
     await call('revenue-dividend',{id,version,dividend:!dividend})
     reload()
   },dividend?'已从分红计算中排除，公开收入不变。':'已计入分红。')
 }
 return <>
   <div className="title">
     <div className="bar"><h1>公开账本</h1>
       <button className="primary" onClick={()=>open({mode:'create'})}><Plus/>记一笔收入</button>
     </div>
     <p>所有收入都会公开。勾选「计入分红」的净收入按 6% 自动进入公共奖池，退款按退款日扣减。　<a href="/#ledger" target="_blank" rel="noopener">查看公开页<ArrowUpRight/></a></p>
   </div>
   {notice}
   {status}
   {report&&<>
     <TotalsRow totals={report.totals}/>
     <div className="bar">
       <h2>收款记录</h2>
       <span>今年计入分红　<strong className="gold-sum">{amount(report.dividendYear!)}</strong></span>
     </div>
     <section className="ledger" aria-label="收款记录">
       {!report.items.length&&<Empty title="暂无收入记录" hint="收到第一笔款项后，在这里记账。"/>}
       {report.items.map(row=><article className="receipt-line" key={row.id}>
         <time>{row.day}</time>
         <div>{sources[row.source]}{row.booking_id&&' · 预约 #'+row.booking_id}
           {row.note&&<small>{row.note}</small>}
         </div>
         <div><strong>{amount(row.cents)}</strong>{row.refunded_on&&<small>{row.refunded_on} 已退款</small>}</div>
         <label className="dividend-option"><input type="checkbox" checked={row.dividend} disabled={busy}
           onChange={()=>toggle(row)}/>计入分红</label>
         <div className="receipt-actions">
           <button disabled={busy} onClick={()=>open({mode:'edit',row})}>修改</button>
           <button disabled={busy} onClick={()=>open({mode:'refund',row})}>{row.refunded_on?'撤销退款':'登记退款'}</button>
           <button disabled={busy} onClick={()=>open({mode:'delete',row})}>删除</button>
         </div>
       </article>)}
       {pager}
     </section>
   </>}
   {edit&&<Editor coffeeEnabled={coffeeEnabled} edit={edit} close={()=>open(undefined)} saved={()=>{
     if(edit.mode==='create')go(1)
     open(undefined);reload()
   }}/>}
 </>
}

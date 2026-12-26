import {Withdrawals} from './Withdrawals'
import {payoutLabel,type PayoutStatus} from '../shared/payout'
import {useState,useEffect} from 'react'
import {beijingDate} from '../shared/Revenue'
import {ArrowRight} from 'lucide-react'
import {Data,Reload,call,yuan,num} from './model'
import {Empty,useAction} from './Shared'
import {type Audience,groupNames,shares} from '../shared/groups'
const poolLabels={base:'基础',honor:'荣誉',seat:'受邀专享'}
type Plan={summary:Array<{key:keyof typeof poolLabels,count:number,amount:number,held:number}>,seats:number,reserve:number,publicShare:number,
 year:number,income:number,fromLedger:boolean,bps:number,snapshot:string,pool:number,autoCredit:number,reserveDelta:number,
 lines:Array<{number:number,basis:string,base:number,honor:number,seat:number,amount:number}>}
const names={due:'待联系',contacted:'已联系',sent:'已转账',confirmed:'已确认'}
const next={due:'contacted',contacted:'sent',sent:'confirmed',confirmed:null} as const
type Bill=PayoutStatus&{base_amount:number|null,honor_amount:number|null,seat_amount:number|null,audience:Audience|null,code:string,sent_at:string|null}
export function Settlement({data,open,reload,toPool}:{data:Data,open:(code:string)=>void,reload:Reload,toPool:()=>void}){
 const [plan,set]=useState<Plan>(),[year,pick]=useState(data.years[0]?.year),[rows,list]=useState<Bill[]>([])
 const {run,busy,notice}=useAction()
 const [draftYear,setYear]=useState(()=>beijingDate().slice(0,4))
 const [manual,setManual]=useState<string>()
 const [ledger,setLedger]=useState<number|null>()
 const [revision,retry]=useState(0)
 const validYear=/^2[01][0-9]{2}$/.test(draftYear)
 const income=manual??(ledger==null?'':(ledger/100).toFixed(2))
 useEffect(()=>{
   let active=true
   setLedger(undefined)
   if(validYear)call<{cents:number}>('revenue-dividends',{year:Number(draftYear)})
     .then(({cents})=>{if(active)setLedger(cents)})
     .catch(()=>{if(active)setLedger(null)})
   return ()=>{active=false}
 },[draftYear,validYear,data,revision])
 const saved=data.years.find(y=>y.year===year)
 const base=plan?.summary.find(g=>g.key==='base')
 const baseBudget=base&&base.amount+base.held
 const members=new Map(data.members.map(m=>[m.code,m]))
 useEffect(()=>{
   let stale=false
   set(undefined);list([])
   if(year)call<Bill[]>('bills',{year}).then(r=>{if(!stale)list(r)}).catch(e=>{if(!stale)run(async()=>{throw e})})
   return ()=>{stale=true}
 },[year,data])
 function finalize(){
  if(!plan||plan.reserveDelta<0||!confirm('确认锁定 '+plan.year+' 年账单？应发 '+yuan(plan.pool-plan.reserve)+'。本年已自动入池 '+yuan(plan.autoCredit)+'，本次补入 '+yuan(plan.reserveDelta)+'。确认后金额不可更改，不会自动转账。'))return
  const {year,snapshot,bps,income,fromLedger}=plan
  set(undefined)
  run(async()=>{await call('finalize',{year,snapshot,bps,income,fromLedger});await reload();pick(year)},'年度账单已锁定')
 }
 return <>
  <div className="title">
   <div className="bar"><h1>年度结算</h1><button className="secondary" onClick={toPool}>公共奖池<ArrowRight/></button></div>
   <p>基础 {shares.base}% 按 1,000 席，荣誉 {shares.honor}% 按权重，专享 {shares.seat}% 按 {data.capacity.seats} 个受邀名额。其余 {shares.public}% 和结余进入公共奖池，已自动入池的金额不重复计算。</p>
  </div>
  <Withdrawals data={data} open={open} reload={reload}/>
  <section className="ledger budget"><h2>新建年度账单</h2>
   <form onInput={()=>set(undefined)} onSubmit={e=>{
    e.preventDefault()
    const f=new FormData(e.currentTarget)
    const values={year:Number(f.get('year')),fromLedger:manual===undefined,income:Math.round(Number(f.get('income'))*100),bps:Math.round(Number(f.get('bps'))*100)}
    set(undefined)
    run(async()=>{const result=await call<Plan>('preview',values);set({...result,...values})})
   }}>
    <fieldset disabled={busy}><label>年度<input type="number" name="year" required min="2000" max="2199" value={draftYear} onChange={e=>{setYear(e.target.value);setLedger(undefined);setManual(undefined)}}/></label>
    <label>可分配净收益（元）<input type="number" name="income" value={income} onChange={e=>setManual(e.target.value)} required placeholder="输入净收益" min=".01" step=".01" max="10000000000"/></label>
    <label>回馈比例（%）<input name="bps" type="number" min=".01" step=".01" max="100" required defaultValue="30"/></label>
    <button className="primary">预览分配<ArrowRight/></button></fieldset>
    {validYear&&<div className="ledger-fill">
     <small aria-live="polite">{ledger===undefined?'正在汇总账本…':ledger===null?'账本加载失败，可以重试或手动填写。':
       draftYear+' 年计入分红 '+yuan(ledger)+'，已扣除对应退款。'+(manual===undefined?'可按实际净收益调整。':'当前使用手动金额。')}</small>
     {(manual!==undefined||ledger===null)&&<button type="button" className="subtle" disabled={busy} onClick={()=>{
       set(undefined);setManual(undefined);setLedger(undefined);retry(n=>n+1)
     }}>{ledger===null?'重试':'恢复账本金额'}</button>}
    </div>}
   </form>
   {!data.members.length&&<p>还没有人领卡。先在「成员与邀请」分享领卡地址，核验后再结算。</p>}
   {notice}
   {plan&&<>
    <h3>{plan.year} 年分红池　{yuan(plan.pool)}</h3>
    <div className="allocations">{plan.summary.map(g=><section key={g.key}>
     <small>{poolLabels[g.key]} · {shares[g.key]}%　{g.count} {g.key==='base'?'/ 1,000 席':g.key==='seat'?'/ '+plan.seats+' 席':'人'}</small>
     <b>{yuan(g.amount)}</b>
     <small>结余入池 {yuan(g.held)}</small>
    </section>)}<section>
     <small>公共奖池 · {shares.public}%</small>
     <b>{yuan(plan.publicShare)}</b>
     <small>另加结余及尾差 {yuan(plan.reserve-plan.publicShare)}</small>
    </section></div>
    {baseBudget!==undefined&&baseBudget<1000&&<p className="warning">基础池 {yuan(baseBudget)} 固定按 1,000 席分，每席 {baseBudget/1000} 分，不足 1 分，本次基础分红为 0。凝气普通卡只参与基础分红。</p>}
    <div className="reserve-line">
     <span>本年应发 {yuan(plan.pool-plan.reserve)}</span>
     <span>本年应入池 {yuan(plan.reserve)}</span>
     <span>已自动入池 {yuan(plan.autoCredit)}</span>
     {plan.reserveDelta>=0&&<b>本次补入 {yuan(plan.reserveDelta)}</b>}
    </div>
    {plan.reserveDelta<0&&<p role="alert" className="alert">已自动入池的金额比本年应入池多 {yuan(-plan.reserveDelta)}。已入池资金将保留，请核对分红收入或回馈比例后重新预览。</p>}
    <div className="scroll distribution-lines">{plan.lines.map(l=><div className="line" key={l.number}>
      <strong>{num(l.number)}<small>{l.basis}</small></strong><span>基础 {yuan(l.base)}</span><span>荣誉 {yuan(l.honor)}</span>
      <span>专享 {yuan(l.seat)}</span><b>{yuan(l.amount)}</b>
    </div>)}</div>
    <button className="primary" disabled={busy||plan.reserveDelta<0} onClick={finalize}>确认年度结算</button>
   </>}
  </section>
  <section className="budget"><div className="bar"><h2>转账登记</h2>
   {!!year&&<select aria-label="账单年度" disabled={busy} value={year} onChange={e=>pick(+e.target.value)}>{data.years.map(y=><option key={y.year} value={y.year}>{y.year} 年 · {yuan(y.pool)}</option>)}</select>}</div>
   {saved&&saved.reserve!==null&&<p>本年应发 {yuan(saved.pool-saved.reserve)}　入池合计 {yuan(saved.reserve)}（含自动入池）</p>}
   {saved&&saved.invite_pool!==null&&<p>邀请与晋升组 {yuan(saved.invite_pool)}　普通粉丝组 {yuan(saved.pool-saved.invite_pool)}</p>}
   <p>已有提现申请的账单在上方处理。未申请的账单仍可主动联系并登记转账。</p>
   {!year?<Empty title="还没有已结算的账单"/>:rows.map(b=>{
    const member=members.get(b.code)!,step=b.withdrawal?null:next[b.state]
    return <div className="line" key={b.code}><button className="subtle" onClick={()=>open(b.code)}>{num(member.number)}</button>
     {b.base_amount!==null?<small>基础 {yuan(b.base_amount)} · 荣誉 {yuan(b.honor_amount!)} · 专享 {yuan(b.seat_amount!)}</small>:<span>{b.audience?groupNames[b.audience]:'历史账单'}</span>}<b>{yuan(b.amount)}</b><span>{b.amount&&!b.withdrawal&&b.state==='due'?'未申请':payoutLabel(b)}</span><small>{b.withdrawal_comment||b.sent_at}</small>
     {step&&b.amount>0&&<button className="secondary" disabled={busy} onClick={()=>{
       if(confirm('确认把 '+num(member.number)+' 的 '+yuan(b.amount)+' 登记为「'+names[step]+'」？'))
         run(async()=>{await call('pay',{year,code:b.code,state:step});list(await call('bills',{year}))})
     }}>登记{names[step]}</button>}
    </div>
   })}
  </section>
 </>
}

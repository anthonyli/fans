import {useState} from 'react'
import {CalendarDays} from 'lucide-react'
import {drawTime,localInput,weekSeconds,prizeLabels} from '../shared/draw'
import {type Data,type Reload,call,num,yuan} from './model'
import {useAction} from './Shared'

function nextSunday(min:number){
 const day=new Date((min+28800)*1000)
 day.setUTCHours(20,0,0,0)
 const sunday=day.getTime()/1000-28800-day.getUTCDay()*86400
 return localInput(sunday<min?sunday+weekSeconds:sunday)
}
export function weeklyRange(cents:number){
 const floor=Math.floor(cents/8)
 return cents<80?'未满 0.80 元':cents%8?yuan(floor)+' – '+yuan(floor+1):yuan(floor)
}
export function DrawPanel({data,reload,open}:{data:Data,reload:Reload,open:(code:string)=>void}){
 const {credited,paid,reserved,available,rounds,actions,now}=data.draw
 const {busy,run,notice}=useAction()
 const minimum=Math.max((Math.floor(now/60)+1)*60,rounds.length?rounds[0].starts+weekSeconds:0)
 const [date,change]=useState('')
 const value=date||nextSunday(minimum)
 const starts=Date.parse(value+':00+08:00')/1000
 const pending=rounds.filter(r=>!r.drawn).reverse()
 const next=pending[0]
 const members=new Map(data.members.map(m=>[m.code,m]))
 function schedule(){
   if(!confirm('确认使用 '+yuan(available)+' 排定 8 周红包？北京时间 '+drawTime(starts)+' 首场，每周开放 10 分钟。确认后排期和预算将锁定。'))return
   run(async()=>{await call('schedule-draw',{starts,available});change('');await reload()},'8 周红包已排期')
 }
 return <section className="ledger budget draw-panel">
  <div className="bar"><h2>公共奖池</h2><strong className="gold-sum">可排期 {yuan(available)}</strong></div>
  <p>累计入池 {yuan(credited)}　已发红包 {yuan(paid)}　待开奖 {yuan(reserved)}</p>
  {next?<div className="draw-schedule">
   <span>第 {next.week} / 8 周 · {drawTime(next.starts)}（北京时间）<small>{now<next.starts?'即将开放':'报名中'} · {next.joined} 人已报名 · 本周 {yuan(next.budget)}</small></span>
   <a href="/#draw" target="_blank" rel="noopener" className="secondary">查看活动</a>
  </div>:available>=80?<form className="draw-schedule" onSubmit={e=>{e.preventDefault();schedule()}}>
   <label>首场时间（北京时间）<input type="datetime-local" min={localInput(minimum)} max={localInput(now+31536000)} required value={value} onChange={e=>change(e.target.value)}/></label>
   <span>每周 {weeklyRange(available)}<small>{Number.isFinite(starts)&&'最后一场 '+drawTime(starts+7*weekSeconds)}</small></span>
   <button className="primary" disabled={busy}><CalendarDays/>排定 8 周红包</button>
  </form>:<p>年度账单确认后入池。满 ¥0.80 即可排定 8 周，每周至少 10 个 1 分钱红包。</p>}
  <small>每周同一时间开放 10 分钟，截止后随机抽 10 人拼手气。每人每周限一次，不足 10 人时未发金额回池。排期后新增入池金额留给下轮。</small>
  {notice}
  {rounds.length>0&&<details><summary>排期与开奖明细 · 最近 {rounds.length} 场</summary>
   {[...pending,...rounds.filter(r=>r.drawn)].map(r=><div className="line" key={r.starts}>
    <span>第 {r.week} 周 · {drawTime(r.starts)}</span><b>{yuan(r.budget)}</b>
    {r.drawn?<div>{r.eligible} 人符合条件 · {r.winners} 人中奖 · 发出 {yuan(r.paid)} · 回池 {yuan(r.budget-r.paid)}
     {r.best&&<details><summary>手气最佳 {num(r.best)} · 查看中奖名单</summary>
       {r.prizes.map(p=><div key={p.code} className="packet-winner"><button className="subtle" onClick={()=>open(p.code)}>{num(members.get(p.code)!.number)}</button>
         {p.best===1&&<small>手气最佳</small>}<b>{yuan(p.amount)}</b></div>)}
     </details>}</div>:<span>{r.joined} 人已报名</span>}
   </div>)}
  </details>}
  {actions.length>0&&<details><summary>红包提现及兑换 · 最近 {actions.length} 笔已处理记录</summary>
   {actions.map((a,i)=><div className="line" key={i}>
    <button className="subtle" onClick={()=>open(a.code)}>{num(members.get(a.code)!.number)}</button>
    <span>{prizeLabels[a.state]}{a.state==='converted'&&' · '+a.amount/100+' 分'}{a.comment&&<small>{a.comment}</small>}</span>
    <b>{yuan(a.amount)}</b><small>{a.sent_at||a.created} UTC</small>
   </div>)}
  </details>}
  {data.years.some(y=>y.reserve!==null)&&<details><summary>历年入池记录</summary>
   {data.years.filter(y=>y.reserve!==null).map(y=><div className="line" key={y.year}><span>{y.year} 年 · 受邀上限 {y.seat_limit} 席</span><b>+ {yuan(y.reserve!)}</b></div>)}
  </details>}
 </section>
}

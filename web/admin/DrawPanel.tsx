import {useState} from 'react'
import {ArrowRight,CalendarDays,LockKeyhole,Minus,Plus} from 'lucide-react'
import {drawTime,drawDay,weekSeconds,prizeLabels,drawPhase,firstWeek,sundayDraw,defaultDrawWeeks,maxDrawWeeks,minDrawBudget} from '../shared/draw'
import {type Data,type Reload,call,num,yuan} from './model'
import {Sheet,useAction} from './Shared'
import {Withdrawals} from './Withdrawals'
import {shares} from '../shared/groups'

const phases={upcoming:'待开放',open:'报名中',waiting:'已截止，待开奖',drawing:'开奖中'}
type Plan={starts:number,draw_at:number,available:number,weeks:number}
const lastDraw=(plan:Plan)=>plan.draw_at+(plan.weeks-1)*weekSeconds
const periods=(start:number,end:number)=>'第 '+(start===end?start:start+'–'+end)+' 期'

function ConfirmDraw({plan,now,busy,close,submit}:{plan:Plan,now:number,busy:boolean,close:()=>void,submit:()=>void}){
 const {starts,draw_at,available,weeks}=plan
 const base=Math.floor(available/weeks),extra=available%weeks
 return <Sheet centered title="确认红包排期" busy={busy} close={close}>
  <div className="draw-review">
   <div className="draw-total"><span>本轮总金额</span><strong>{yuan(available)}</strong><span>共 {weeks} 期</span></div>
   {weeks>1&&<dl className="draw-split">
    {extra>0&&<><dt>{periods(1,extra)}</dt><dd>每期 {yuan(base+1)}</dd></>}
    <dt>{periods(extra+1,weeks)}</dt><dd>每期 {yuan(base)}</dd>
   </dl>}
   <dl className="draw-calendar">
    <dt>开放报名</dt><dd>{starts<=now?'确认后立即开放':drawDay(starts)+' 00:00'}</dd>
    <dt>{weeks===1?'开奖时间':'首次开奖'}</dt><dd>{drawDay(draw_at)} 周日 19:00</dd>
    {weeks>1&&<><dt>末期开奖</dt><dd>{drawDay(lastDraw(plan))} 周日 19:00</dd></>}
   </dl>
   <small>按北京时间开奖。无人领取的红包自动回池。</small>
   <p className="draw-lock"><LockKeyhole/>确认后，期数、开奖时间和预算将锁定。</p>
   <div className="draw-choices">
    <button className="secondary" disabled={busy} onClick={close}>返回修改</button>
    <button className="primary" disabled={busy} onClick={submit}>{busy?'正在排期…':'确认排定 '+weeks+' 期'}</button>
   </div>
  </div>
 </Sheet>
}
type Props={data:Data,reload:Reload,open:(code:string)=>void,toSettlement:()=>void,refreshing:boolean}
export function DrawPanel({data,reload,open,toSettlement,refreshing}:Props){
 const {annual,automatic,credited,paid,reserved,available,shortfall,rounds,actions,now}=data.draw
 const {busy,run,notice}=useAction()
 const first=firstWeek(now,rounds[0]?.starts)
 const options=Array.from({length:53},(_,i)=>first+i*weekSeconds).filter(start=>sundayDraw(start)<=now+31536000)
 const [selected,select]=useState<number>()
 const starts=selected&&options.includes(selected)?selected:first
 const draw_at=sundayDraw(starts)
 const immediate=starts<=now
 const limit=Math.min(maxDrawWeeks,Math.floor(available/minDrawBudget))
 const [draft,setDraft]=useState<string>()
 const [review,setReview]=useState<Plan>()
 const input=draft??String(Math.min(defaultDrawWeeks,limit))
 const weeks=Number(input)
 const invalid=!/^\d+$/.test(input)||weeks<1||weeks>limit
 const plan={starts,draw_at,available,weeks}
 const pending=rounds.filter(r=>!r.drawn).reverse()
 const next=pending[0]
 const members=new Map(data.members.map(m=>[m.code,m]))
 function schedule(){
   if(!review||refreshing||busy)return
   run(async()=>{
     try{await call('schedule-draw',review)}
     finally{setReview(undefined)}
     select(undefined);setDraft(undefined)
     await reload()
   },'已排定 '+review.weeks+' 期红包')
 }
 return <>
  <div className="title">
   <div className="bar"><h1>公共奖池</h1><button className="secondary" onClick={toSettlement}>年度结算<ArrowRight/></button></div>
   <p>每 100 元计入分红的净收入，自动入池 <b className="gold-sum">6 元</b>（默认回馈 30% × 奖池 {shares.public}%）。无需等待年度结算，年结时只补差额。</p>
  </div>
  <section className="ledger budget draw-panel" aria-busy={refreshing}>
  <dl className="pool-totals">
   <div><dt>{next?'下轮可用':'可排期'}</dt><dd>{yuan(available)}</dd></div>
   <div><dt>累计净入池</dt><dd>{yuan(credited)}</dd></div>
   <div><dt>待开奖</dt><dd>{yuan(reserved)}</dd></div>
   <div><dt>已发红包</dt><dd>{yuan(paid)}</dd></div>
  </dl>
  <p>已结算入池 {yuan(annual)}（含当年自动入池）　未结算自动入池及结算后调整 {yuan(automatic)}</p>
  {shortfall>0&&<p className="warning" role="status">还有 {yuan(shortfall)} 待抵扣。已排期和已发红包不受影响，后续入池金额将优先补足。</p>}
  <h2>每周红包</h2>
  {next?<div className="draw-schedule">
   <span>第 {next.week} / {next.weeks} 期 · {phases[drawPhase(next,now)]} · {yuan(next.budget)}
    <small>{drawTime(next.draw_at)} 开奖（北京时间） · {next.joined} 人已报名</small>
    <small>报名时间　{drawTime(next.starts)} 至 {drawTime(next.closes-1)}</small>
   </span>
   <a href="/#draw" target="_blank" rel="noopener" className="secondary">查看活动</a>
  </div>:limit>=1?<form className="draw-planner" onSubmit={e=>{
   e.preventDefault()
   if(!invalid&&!busy&&!refreshing&&!review)setReview(plan)
  }}>
   <label>首次开奖（北京时间）<select value={starts} onChange={e=>select(Number(e.target.value))}>
    {options.map(start=><option key={start} value={start}>{drawDay(sundayDraw(start))} 周日 19:00</option>)}
   </select><small>{immediate?'确认后立即开放报名':drawDay(starts)+' 00:00 开始报名'}</small></label>
   <div className="draw-count">
    <label htmlFor="draw-weeks">活动期数</label>
    <div className="draw-stepper">
     <button type="button" aria-label="减少一期" disabled={invalid||weeks<=1} onClick={()=>setDraft(String(weeks-1))}><Minus/></button>
     <input id="draw-weeks" inputMode="numeric" value={input} onChange={e=>setDraft(e.target.value)}
      aria-invalid={invalid} aria-describedby="draw-limit"/>
     <button type="button" aria-label="增加一期" disabled={invalid||weeks>=limit} onClick={()=>setDraft(String(weeks+1))}><Plus/></button>
    </div>
    <small id="draw-limit" className={invalid?'count-error':''}>{invalid?'请填写 1 到 '+limit+' 的整数':'每周一期，最多 '+limit+' 期'}</small>
   </div>
   <div className="draw-estimate" aria-live="polite">{invalid?'请检查期数':<>
    <b>每期 {yuan(Math.floor(available/weeks))}{available%weeks>0&&' – '+yuan(Math.ceil(available/weeks))}</b>
    <small>{weeks>1?'末期开奖 '+drawDay(lastDraw(plan)):'本轮只开 1 期'}</small>
   </>}</div>
   <button className="primary" disabled={busy||refreshing||invalid}><CalendarDays/>预览排期</button>
  </form>:<p>每期至少 {yuan(minDrawBudget)}，还差 {yuan(minDrawBudget-available+shortfall)} 即可排期。</p>}
  <small>周一至周六报名，周日 19:00 开奖。每人每周一次，最多 10 人中奖。无人领取的红包自动回池，留给下一轮。</small>
  {review&&<ConfirmDraw plan={review} now={now} busy={busy||refreshing} close={()=>setReview(undefined)} submit={schedule}/>}
  {notice}
  {rounds.length>0&&<details><summary>排期与开奖明细 · 最近 {rounds.length} 场</summary>
   {[...pending,...rounds.filter(r=>r.drawn)].map(r=><div className="line" key={r.starts}>
    <span>第 {r.week} / {r.weeks} 期 · {drawTime(r.draw_at)} 开奖</span><b>{yuan(r.budget)}</b>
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
  {data.years.some(y=>y.reserve!==null)&&<details><summary>历年结算入池记录（含自动入池）</summary>
   {data.years.filter(y=>y.reserve!==null).map(y=><div className="line" key={y.year}><span>{y.year} 年 · 受邀上限 {y.seat_limit} 席</span><b>{yuan(y.reserve!)}</b></div>)}
  </details>}
  </section>
  <Withdrawals data={data} open={open} reload={reload}/>
 </>
}

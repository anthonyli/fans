import {useState} from 'react'
import {ArrowRight,CalendarDays} from 'lucide-react'
import {drawTime,weekSeconds,prizeLabels,drawPhase,firstWeek,sundayDraw} from '../shared/draw'
import {type Data,type Reload,call,num,yuan} from './model'
import {useAction} from './Shared'
import {Withdrawals} from './Withdrawals'
import {shares} from '../shared/groups'

const phases={upcoming:'待开放',open:'报名中',waiting:'已截止，待开奖',drawing:'开奖中'}
function weeklyRange(cents:number){
 const floor=Math.floor(cents/8)
 return cents<80?'未满 0.80 元':cents%8?yuan(floor)+' – '+yuan(floor+1):yuan(floor)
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
 const pending=rounds.filter(r=>!r.drawn).reverse()
 const next=pending[0]
 const members=new Map(data.members.map(m=>[m.code,m]))
 function schedule(){
   if(refreshing||busy)return
   if(!confirm('确认使用 '+yuan(available)+' 排定 8 周红包？'+(immediate?'本期立即开放报名':drawTime(starts)+' 开放报名')+'，首次开奖为 '+drawTime(draw_at)+'（北京时间）。确认后排期和预算将锁定。'))return
   run(async()=>{await call('schedule-draw',{starts,draw_at,available});select(undefined);await reload()},'8 周红包已排期')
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
   <span>第 {next.week} / 8 周 · {phases[drawPhase(next,now)]} · {yuan(next.budget)}
    <small>{drawTime(next.draw_at)} 开奖（北京时间） · {next.joined} 人已报名</small>
    <small>报名时间　{drawTime(next.starts)} 至 {drawTime(next.closes-1)}</small>
   </span>
   <a href="/#draw" target="_blank" rel="noopener" className="secondary">查看活动</a>
  </div>:available>=80?<form className="draw-schedule" onSubmit={e=>{e.preventDefault();schedule()}}>
   <label>首次开奖（北京时间）<select value={starts} onChange={e=>select(Number(e.target.value))}>
    {options.map(start=><option key={start} value={start}>{drawTime(sundayDraw(start))}</option>)}
   </select><small>{immediate?'确认后立即开放报名':drawTime(starts)+' 开始报名'}</small></label>
   <span>每周 {weeklyRange(available)}<small>最后一期 {drawTime(draw_at+7*weekSeconds)} 开奖</small></span>
   <button className="primary" disabled={busy||refreshing}><CalendarDays/>排定 8 周红包</button>
  </form>:<p>可用余额满 ¥0.80 即可排定 8 周，还差 {yuan(80-available+shortfall)}。</p>}
  <small>周一至周六随时报名，周日 19:00 自动开奖。每人每周一次，随机抽取最多 10 人。未发金额回池，新增金额留给下轮。</small>
  {notice}
  {rounds.length>0&&<details><summary>排期与开奖明细 · 最近 {rounds.length} 场</summary>
   {[...pending,...rounds.filter(r=>r.drawn)].map(r=><div className="line" key={r.starts}>
    <span>第 {r.week} 周 · {drawTime(r.draw_at)} 开奖</span><b>{yuan(r.budget)}</b>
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

import {useEffect,useState,type FormEventHandler,type ReactNode} from 'react'
import {ArrowLeft,ArrowRight,Trophy,Gift,Check} from 'lucide-react'
import {amount} from '../shared/Revenue'
import {drawDate,drawDay,drawPhase,isCalendarRound,prizeLabels,type Overview,type Round,type Wallet} from '../shared/draw'
import {CardAccess,type Credentials} from './CardAccess'
import './draw.css'

type Api=<T>(path:string,body?:object)=>Promise<T>
type Access={submit:FormEventHandler<HTMLFormElement>,waiting:boolean,password:(id:string)=>ReactNode,active:boolean}
type Schedule={api:Api,access:Access,wallet?:Wallet,joined?:number}
type Result={starts:number,week:number,draw_at:number,drawn:number|null,joined:number|null,amount:number|null,best:number|null}
type HistoryEntry=Overview['history'][number]
const serial=(number:number)=>'#'+String(number).padStart(4,'0')
const phaseLabels={upcoming:'即将开放',open:'报名中',waiting:'报名已截止',drawing:'开奖中'}

// Use the server clock and refresh at each transition, including a Sunday
// with no open registration. A hidden tab resyncs when it becomes visible.
function useSchedule(api:Api){
 const [data,set]=useState<Overview>()
 const [error,fail]=useState(false),[attempt,retry]=useState(0)
 const refresh=()=>retry(n=>n+1)
 useEffect(()=>{
   let active=true,timer=0
   async function load(){
     try{
       const result=await api<Overview>('draw')
       if(!active)return
       fail(false);set(result)
       const r=result.current
       const next=r&&[r.starts,r.closes,r.draw_at].find(time=>time>r.now)
       const seconds=r?next?Math.min(next-r.now,r.now<r.starts?900:90):3:300
       timer=window.setTimeout(load,seconds*1000)
     }catch{if(active){fail(true);timer=window.setTimeout(load,15000)}}
   }
   const resume=()=>{if(!document.hidden)refresh()}
   document.addEventListener('visibilitychange',resume)
   void load()
   return ()=>{active=false;clearTimeout(timer);document.removeEventListener('visibilitychange',resume)}
 },[api,attempt])
 const state=error?<button className="text" onClick={refresh}>活动加载失败，点击重试</button>:!data?<small>正在查询红包活动…</small>:null
 return {data,state,refresh}
}

function Board({data,compact,children,showLast}:{data:Overview,compact?:boolean,children?:ReactNode,showLast?:boolean}){
 const {current:r,history}=data
 const last=history[0]
 const phase=r&&drawPhase(r,r.now)
 const calendar=showLast&&last?isCalendarRound(last):!r||isCalendarRound(r)
 const featured=showLast?last:r
 return <section className="weekly" aria-label="每周红包">
  {!compact&&<div aria-hidden="true" className="packet-seal"><span>福</span></div>}
  <div className="between"><span className="weekly-heading"><Gift/>每周红包</span>{featured&&<span>第 {featured.week} / 8 期</span>}</div>
  {showLast&&last?<><div className="between weekly-value">
    <strong>{last.winners} 人中奖</strong><span>已开奖</span>
   </div>
   <div className="draw-dates">
    <div><span>开奖</span><b>{drawDate(last.draw_at)}</b></div>
    {last.best&&<div><span>手气最佳</span><b><Trophy/> {serial(last.best)}</b></div>}
   </div>
   <small>{r&&phase?phase==='upcoming'?drawDate(r.starts)+' 开放下期报名（北京时间）':'当前活动为第 '+r.week+' 期 · '+phaseLabels[phase]:'本轮 8 期已结束'}</small>
  </>:r&&phase?<><div className="between weekly-value">
    <div><span>本期奖池</span><strong>{amount(r.budget)}</strong></div><span>{phaseLabels[phase]}</span>
   </div>
   <div className="draw-dates">
    <div><span>报名</span><b>{calendar?drawDay(r.starts).slice(5)+' 周一 至 '+drawDay(r.closes-1).slice(5)+' 周六':drawDate(r.starts)+' 起 10 分钟'}</b></div>
    <div><span>开奖</span><b>{drawDate(r.draw_at)}</b></div>
   </div>
   <small>北京时间 · {r.joined} 人已参加 · 10 个中奖名额</small>
  </>:<>
    <p>{last?'本轮 8 期已结束':'首期尚未排期'}</p>
    <div className="draw-dates"><div><span>报名</span><b>周一至周六，任选一天</b></div><div><span>开奖</span><b>周日 19:00（北京时间）</b></div></div>
   </>}
  {children}
  {!showLast&&last&&<div className="weekly-last"><span>{drawDay(last.draw_at).slice(5)} 开奖 · {last.winners} 人中奖</span>
    {last.best&&<span><Trophy/>手气最佳 {serial(last.best)}</span>}</div>}
  {history.length>1&&<details><summary>最近 {history.length} 期开奖结果</summary>
   {history.map(h=><div key={h.starts} className="packet-log">
    <span>{drawDay(h.draw_at)} · 第 {h.week} 期</span>
    <span>{h.best?'手气最佳 '+serial(h.best):'无人中奖'}</span>
   </div>)}
  </details>}
  <details><summary>拼手气规则</summary>
   <p>{calendar?'每轮 8 期。周一零点起到周六结束前都能报名，周日 19:00 自动开奖（北京时间）。':'本轮沿用原排期，报名和开奖时间以上方显示为准。'}已核验且仍在关注的粉丝每周免费参加一次，报名先后不影响中奖机会。</p>
   <p>随机抽 10 人，每人一个随机金额红包。人数不足时每人一个，未发金额回池。金额最高者为「手气最佳」，并列时随机选一人，仅公布编号。</p>
   <p>中奖后红包自动到账，可在「我的收益」申请提现，或按 1 元兑换 1 贡献分。</p>
  </details>
 </section>
}

function Participation({api,round,open,recentNumber,refresh}:{api:Api,round:Round|HistoryEntry,open:boolean,recentNumber?:number,refresh:()=>void}){
 const [result,show]=useState<Result>()
 const [joined,confirm]=useState(false)
 const closed='winners' in round
 useEffect(()=>{
   if(!result)return
   const hide=()=>show(undefined)
   const onChange=()=>{if(document.hidden)hide()}
   const timer=setTimeout(hide,60000)
   window.addEventListener('pagehide',hide)
   document.addEventListener('visibilitychange',onChange)
   return ()=>{clearTimeout(timer);window.removeEventListener('pagehide',hide);document.removeEventListener('visibilitychange',onChange)}
 },[result])
 async function submit(input:Credentials,current:()=>boolean){
   let credentials=input
   if('receipt' in input){
     const card=await api<{code?:string,status:string}>('application',{receipt:input.receipt})
     if(!current())return
     if(!card.code)throw Error(card.status==='rejected'?'申请未通过，原编号已释放。':'身份卡还在审核中，通过后才能参加。')
     credentials={code:card.code,pin:input.pin}
   }
   const body={...credentials,starts:round.starts}
   if(open){
     await api('draw-join',{...body,confirmExisting:true})
     if(current()){confirm(true);refresh()}
   }else{
     const outcome=await api<Result>('draw-result',body)
     if(current())show(outcome)
   }
 }
 if(joined||result)return <div className="draw-response" role="status">
   <small>第 {round.week} 期 · {drawDate(round.draw_at)} 开奖</small>
   {joined||result?.joined&&!result.drawn?<><h2><Check/>本期已参加</h2><p>开奖时无需在线，中奖后红包会自动存入你的余额。</p></>:
    !result?.joined?<><h2>第 {round.week} 期未参加</h2><p>报名期间任选一天参加即可。</p></>:
    result.amount?<><h2>{result.best?'手气最佳':'恭喜中奖'}</h2><strong>{amount(result.amount)}</strong><p>红包已到账，可在「我的收益」提现或兑换贡献分。</p></>:
    <><h2>第 {round.week} 期未中奖</h2><p>感谢参加，欢迎再来试试手气。</p></>}
   <a href="#income" className="outline wide">我的收益<ArrowRight/></a>
   <button className="text" onClick={()=>{show(undefined);confirm(false)}}>{result?'隐藏结果':'切换身份卡'}</button>
  </div>
 return <>
   <h2>{open?'参加本期':closed?'查看第 '+round.week+' 期结果':'等待开奖'}</h2>
   <p>{open?'每周免费参加一次，报名早晚不影响中奖机会。':closed?'输入身份卡编号和查询密码，看看你有没有中奖。':'本期报名已截止，'+drawDate(round.draw_at)+' 自动开奖。'}</p>
   <CardAccess action={open?'参加本期':closed?'查看我的结果':'查询报名状态'} initial={recentNumber} allowLong submit={submit}/>
  </>
}

export function WeeklyDrawPage({api,back,recentNumber}:{api:Api,back:()=>void,recentNumber?:number}){
 const {data,state,refresh}=useSchedule(api)
 const r=data?.current,last=data?.history[0]
 const phase=r&&drawPhase(r,r.now)
 const [checking,check]=useState<number>()
 const showLast=!!last&&(!r||phase==='upcoming'||checking===last.starts)
 const target=showLast?last:r
 return <main>
  <div className="display">{state||(data&&<Board data={data} showLast={showLast}/>)}</div>
  <div className="copy">
   <button className="back" onClick={back}><ArrowLeft/>返回</button>
   {!state&&data&&<div className="step">
    {target&&phase!=='drawing'&&(showLast||phase!=='upcoming')?<>
     <Participation key={target.starts+'-'+(showLast?'last':phase)} api={api} round={target} open={phase==='open'&&!showLast} recentNumber={recentNumber} refresh={refresh}/>
     {r&&last&&phase!=='upcoming'&&<button className="text" onClick={()=>check(showLast?undefined:last.starts)}>{showLast?'返回本期':'查看上期结果'}</button>}
    </>:<><h2>{phase==='drawing'?'正在开奖':r?'报名还没开始':'每周一次，周日开奖'}</h2>
     <p>{phase==='drawing'?'正在随机抽取中奖者，结果将自动更新。':r?drawDate(r.starts)+' 开始报名。到时输入身份卡编号和查询密码，点击「参加本期」。':'活动排期后，周一到周六任选一天，输入身份卡编号和查询密码，点击「参加本期」。周日晚上 7 点自动开奖。'}</p>
     <a className="outline wide" href="#income">查看我的身份卡<ArrowRight/></a></>}
    {!recentNumber&&!showLast&&(!r||phase==='upcoming'||phase==='open')&&<a className="text new-card" href="#pick">还没有身份卡？先去申请<ArrowRight/></a>}
   </div>}
  </div>
 </main>
}

export function WeeklyDraw({api,access,wallet,joined}:Schedule){
 const {data,state,refresh}=useSchedule(api)
 const entry=Math.max(joined??0,wallet?.packets[0]?.starts??0)
 useEffect(()=>{if(joined)refresh()},[joined])
 if(state||!data)return state
 const {current:r,history}=data
 const last=history[0]
 if(!r&&!last)return null
 const phase=r&&drawPhase(r,r.now)
 const awaiting=last&&entry===last.starts&&!wallet?.packets.some(p=>p.starts===last.starts&&p.drawn)
 return <Board data={data} compact>
  {r&&(phase==='open'||phase==='waiting')&&(entry===r.starts?<div className="draw-joined" role="status"><Check/>本期已参加，等待开奖</div>:
    phase==='open'&&(!access.active?<small>仅已核验且仍在关注的粉丝可以参加。</small>:
    <form className="inline" onSubmit={access.submit}>
     <input type="hidden" name="starts" value={r.starts}/>{access.password('join-pin')}
     <button className="primary" disabled={access.waiting}>参加本期</button>
    </form>))}
  {awaiting&&wallet&&<form className="inline" onSubmit={access.submit}>{access.password('result-pin')}<button className="primary" disabled={access.waiting}>查看开奖结果</button></form>}
  {awaiting&&!wallet&&<small>本期已开奖，输入密码查看金额。</small>}
 </Board>
}

export function PrizeWallet({wallet,access}:{wallet:Wallet,access:Access}){
 const {balance,packets,actions,version}=wallet
 const [mode,choose]=useState<'withdraw'|'convert'>()
 const max=Math.min(100000,Math.floor(balance/100))
 const [points,change]=useState('1')
 const convert=mode==='convert'
 const latest=packets[0]
 if(!latest&&!actions.length)return null
 return <div className="prize-wallet">
   <div className="between">红包可用余额<b>{amount(balance)}</b></div>
   {latest&&<small role="status">{drawDay(latest.draw_at)} 第 {latest.week} 期 · {!latest.drawn?'已报名，等待开奖':latest.amount?('获得 '+amount(latest.amount)+(latest.best?' · 手气最佳':'')):'未中奖'}</small>}
   {balance>0&&!mode&&<div className="prize-controls">
    <button className="primary" disabled={access.waiting} onClick={()=>choose('withdraw')}>红包提现</button>
    {access.active&&<button className="outline" disabled={access.waiting||!max} onClick={()=>choose('convert')}>兑换贡献分</button>}
   </div>}
   {balance>0&&!max&&access.active&&<small>余额可累计，满 1 元即可兑换 1 贡献分。</small>}
   {mode&&<form onSubmit={access.submit}>
    <input type="hidden" name="prize" value={mode}/>
    <input type="hidden" name="version" value={version}/>
    {convert?<><label>兑换贡献分（本次最多 {max} 分）
     <input type="number" required min={1} max={max} step={1} name="points" value={points} onChange={e=>change(e.target.value)}/></label>
     <small>每 1 元兑换 1 分，确认后立即计入贡献，不能撤销。剩余零钱保留。</small></>:<>
     <input type="hidden" name="balance" value={balance}/>
     <p>申请提取全部红包余额 {amount(balance)}。审核通过后，我会联系你核对并转账。</p></>}
    <div className="inline">{access.password('prize-pin')}<button className="primary" disabled={access.waiting}>{convert?'确认兑换':'确认提现'}</button></div>
    <button className="text" type="button" disabled={access.waiting} onClick={()=>choose(undefined)}>取消</button>
   </form>}
   {actions[0]&&<small role="status">{prizeLabels[actions[0].state]}{actions[0].state==='converted'&&' +'+actions[0].amount/100+' 分'} · {amount(actions[0].amount)} {actions[0].comment}</small>}
   <details><summary>红包与兑换记录</summary>
    {packets.map(p=><div key={p.starts} className="between"><span>{drawDay(p.draw_at)} · 第 {p.week} 期</span>
     <b>{!p.drawn?'待开奖':p.amount?(p.best?'手气最佳 ':'')+'+'+amount(p.amount):'未中奖'}</b></div>)}
    {actions.map((a,i)=><div key={i}><div className="between"><span>{prizeLabels[a.state]}{a.state==='converted'&&' · '+a.amount/100+' 分'}</span>
     <b>{amount(a.amount)}</b></div><small>{a.sent_at||a.created} UTC　{a.comment}</small></div>)}
   </details>
 </div>
}

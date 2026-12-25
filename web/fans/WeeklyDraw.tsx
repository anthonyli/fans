import {useEffect,useState,type FormEventHandler,type ReactNode} from 'react'
import {Trophy,Gift,Check} from 'lucide-react'
import {amount} from '../shared/Revenue'
import {drawTime,prizeLabels,type Overview,type Wallet} from '../shared/draw'
import './draw.css'

type Access={submit:FormEventHandler<HTMLFormElement>,waiting:boolean,password:(id:string)=>ReactNode,active:boolean}
type Schedule={api:<T>(path:string)=>Promise<T>,access?:Access,wallet?:Wallet,joined?:number}
function countdown(seconds:number){
 const pair=(n:number)=>String(n).padStart(2,'0')
 return pair(Math.floor(seconds/60))+':'+pair(seconds%60)
}
export function WeeklyDraw({api,access,wallet,joined}:Schedule){
 const [data,setData]=useState<Overview>()
 const [error,fail]=useState(false),[attempt,retry]=useState(0)
 const [now,setTime]=useState(0)
 const [entry,remember]=useState<number>()
 useEffect(()=>{
   if(wallet?.packets[0]||joined)remember(Math.max(joined??0,wallet?.packets[0]?.starts??0))
 },[wallet,joined])
 useEffect(()=>{
   let active=true,timer=0,clock=0
   async function load(){
     clearInterval(clock)
     try{
       const result=await api<Overview>('draw')
       if(!active)return
       fail(false);setData(result)
       const round=result.current
       if(!round)return
       const origin=Date.now()
       const seconds=round.starts-round.now
       setTime(round.now)
       if(seconds<=600)clock=window.setInterval(()=>setTime(round.now+Math.floor((Date.now()-origin)/1000)),1000)
       const refresh=seconds>600?Math.min(seconds-600,3600):seconds>0?seconds:Math.min(30,Math.max(2,seconds+600))
       timer=window.setTimeout(load,refresh*1000)
     }catch{if(active)fail(true)}
   }
   const resume=()=>{if(!document.hidden)retry(n=>n+1)}
   document.addEventListener('visibilitychange',resume)
   void load()
   return ()=>{active=false;clearTimeout(timer);clearInterval(clock);document.removeEventListener('visibilitychange',resume)}
 },[api,attempt,entry])
 if(error)return <button className="text" onClick={()=>retry(n=>n+1)}>红包活动加载失败，点击重试</button>
 if(!data)return <small>正在查询红包活动…</small>
 const {current:r,history}=data
 const last=history[0]
 if(access&&!r&&!last)return null
 const open=r&&now>=r.starts&&now<r.starts+600
 const entered=entry===r?.starts||wallet?.packets.some(p=>p.starts===r?.starts)
 const awaiting=last&&entry===last.starts&&!wallet?.packets.some(p=>p.starts===last.starts&&p.drawn)
 return <section className="weekly" aria-label="每周红包">
  {!access&&<div aria-hidden="true" className="packet-seal"><span>福</span></div>}
  <div className="between"><span className="weekly-heading"><Gift/>每周红包</span>{r&&<span>第 {r.week} / 8 周</span>}</div>
  {r?<><div className="between weekly-value"><strong>{amount(r.budget)}</strong>
    <span>{open?'距截止 '+countdown(r.starts+600-now):now>=r.starts+600?'开奖中…':r.starts-now<=600?'距开始 '+countdown(r.starts-now):'即将开放'}</span></div>
   <div>{drawTime(r.starts)}（北京时间）</div>
   <small>开放 10 分钟 · 随机抽 10 人 · 已报名 {r.joined} 人</small>
   {open&&access&&(entered?<div className="draw-joined" role="status"><Check/>报名成功，截止后自动开奖</div>:!access.active?<small>仅已核验且仍在关注的粉丝可以报名。</small>:
    <form className="inline" onSubmit={access.submit}>
     <input type="hidden" name="starts" value={r.starts}/>{access.password('join-pin')}
     <button className="primary" disabled={access.waiting}>报名抽奖</button>
    </form>)}
  </>:<p>{last?'本轮已结束，敬请期待下一轮。':'首场时间待公布'}</p>}
  {last&&<div className="weekly-last"><span>第 {last.week} 周 · {last.winners?last.winners+' 人中奖':'无人中奖'}</span>
    {last.best&&<span><Trophy/>手气最佳 #{String(last.best).padStart(4,'0')}</span>}</div>}
  {awaiting&&access&&wallet&&<form className="inline" onSubmit={access.submit}>{access.password('result-pin')}<button className="primary" disabled={access.waiting}>查看开奖结果</button></form>}
  {awaiting&&!wallet&&<small>本期已开奖，输入密码查看金额。</small>}
  {history.length>1&&<details><summary>最近 {history.length} 场开奖</summary>
   {history.map(h=><div key={h.starts} className="packet-log">
    <span>{drawTime(h.starts).slice(0,10)} · 第 {h.week} 周</span>
    <span>{h.best?'手气最佳 #'+String(h.best).padStart(4,'0'):'无人中奖'}</span>
   </div>)}
  </details>}
  <details><summary>拼手气规则</summary>
   <p>每轮连续 8 周，每周同一时间开放。已核验且仍在关注的粉丝凭卡和查询密码免费报名，每周限一次。10 分钟内报名机会相同，截止后从符合条件的粉丝中随机抽取 10 人。</p>
   <p>10 个红包金额随机，不足 10 人时每人领一个，未发金额回池。最高金额得「手气最佳」，并列时随机选一位，只公布编号。红包可累计提现，或每满 1 元兑换 1 贡献分。</p>
  </details>
 </section>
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
   {latest&&<small role="status">第 {latest.week} 周 · {!latest.drawn?'已报名，等待开奖':latest.amount?('获得 '+amount(latest.amount)+(latest.best?' · 手气最佳':'')):'本期未中奖'}</small>}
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
    {packets.map(p=><div key={p.starts} className="between"><span>{drawTime(p.starts).slice(0,10)} · 第 {p.week} 周</span>
     <b>{!p.drawn?'待开奖':p.amount?(p.best?'手气最佳 ':'')+'+'+amount(p.amount):'未中奖'}</b></div>)}
    {actions.map((a,i)=><div key={i}><div className="between"><span>{prizeLabels[a.state]}{a.state==='converted'&&' · '+a.amount/100+' 分'}</span>
     <b>{amount(a.amount)}</b></div><small>{a.sent_at||a.created} UTC　{a.comment}</small></div>)}
   </details>
 </div>
}

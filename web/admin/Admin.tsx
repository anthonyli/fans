import {Revenue} from './Revenue'
import {useEffect,useRef,useState} from 'react'
import {BookOpen,UsersRound,Files,BadgePercent,Wallet,Calculator,ArrowUpRight,LogOut,RefreshCw,ShieldCheck,CalendarDays} from 'lucide-react'
import {Data,call,leave} from './model'
import {useAction,Sheet} from './Shared'
import {Members,MemberEditor} from './Members'
import {Reviews} from './Reviews'
import {Proposal} from './Proposal'
import {Settlement} from './Settlement'
import {Bookings} from './Bookings'

const tabHashes=['','','','#settlement','#proposal','#bookings','#ledger']

export function Admin({initial}:{initial?:Data}){
 const [data,set]=useState(initial),[tab,setTab]=useState(()=>Math.max(0,tabHashes.indexOf(location.hash))),[selected,open]=useState('')
 const [refreshCount,refresh]=useState(0)
 const {run,busy,notice}=useAction()
 const latest=useRef(0)
 const load=async()=>{
   const request=++latest.current
   try{
     const next=await call<Data>('list')
     if(request===latest.current)set(next)
   }catch(error){
     if(request===latest.current)throw error
   }
 }
 useEffect(()=>{
   let timer=0,version=0
   async function check(){
     const rev=++version
     try{
       const {remaining}=await call<{remaining:number}>('session')
       if(rev!==version)return
       clearTimeout(timer)
       timer=window.setTimeout(leave,Math.max(1,remaining)*1000)
       document.body.hidden=document.hidden
     }catch{leave()}
   }
   function hide(){version++;document.body.hidden=true}
   const watch=()=>document.hidden?hide():void check()
   const show=(e:PageTransitionEvent)=>{if(e.persisted)leave()}
   window.addEventListener('pageshow',show)
   window.addEventListener('pagehide',hide)
   document.addEventListener('visibilitychange',watch)
   void check()
   if(!initial)void run(load)
   return ()=>{clearTimeout(timer);window.removeEventListener('pageshow',show);window.removeEventListener('pagehide',hide);document.removeEventListener('visibilitychange',watch)}
 },[])
 const current=data?.members.find(m=>m.code===selected)
 const counts=[0,data?.proofs.filter(p=>p.state==='pending').length,data?.waivers.length,data?.withdrawals.length]
 const tabs=['成员与邀请','贡献审核','免折扣申请','年度结算','方案试算','咨询预约','公开账本']
 const icons=[BookOpen,UsersRound,Files,BadgePercent,Wallet,Calculator,CalendarDays,BookOpen]
 const page=tab===5&&!data?.coffeeEnabled?0:tab
 return <>
  <header className="mast"><div className="wrap">
   <div className="brand"><svg viewBox="0 0 52 52" aria-hidden="true"><circle cx="26" cy="26" r="19" fill="none" stroke="currentColor"/>{Array.from({length:8},(_,i)=><path key={i} transform={'rotate('+45*i+' 26 26)'} d={i%2?'M26 10L30 22L26 26L22 22Z':'M26 0L30 22L26 26L22 22Z'}/>)}</svg>ORIGIN</div>
   <nav aria-label="后台导航" className={data?.coffeeEnabled?'with-bookings':''}>{(data?.coffeeEnabled?[0,5,6,1,2,3,4]:[0,6,1,2,3,4]).map(i=>{
     const Icon=icons[i]
     return <button key={i} aria-current={page===i?'page':undefined} onClick={()=>{setTab(i);history.replaceState(null,'',location.pathname+tabHashes[i])}}><Icon/>{tabs[i]}{!!counts[i]&&<b>{counts[i]}</b>}</button>
   })}</nav>
   <div className="tools"><a href="/" target="_blank" rel="noopener">粉丝页面<ArrowUpRight/></a><button className="icon" disabled={busy} aria-label="刷新" title="刷新" onClick={()=>(page===5||page===6)?refresh(n=>n+1):run(load,'已刷新')}><RefreshCw/></button>
    <button className="icon" title="退出登录" aria-label="退出登录" onClick={()=>run(async()=>{await call('logout');leave()})}><LogOut/></button></div>
  </div></header>
  <main className="wrap">
   {notice&&<div className="toast">{notice}</div>}
   {!data?busy&&<div className="skeleton">正在加载成员资料…</div>:<>
    {page===0&&<Members data={data} open={open} reload={load}/>}
    {page===6&&<Revenue coffeeEnabled={!!data.coffeeEnabled} refresh={refreshCount}/>}
    {page===5&&<Bookings refresh={refreshCount}/>}
    {(tab===1||tab===2)&&<Reviews key={tab} data={data} open={open} reload={load} waiver={tab===2}/>}
    {tab===3&&<Settlement data={data} open={open} reload={load}/>}
    {tab===4&&<Proposal limit={data.capacity.seats}/>}
    {current&&<Sheet title="成员档案" close={()=>open('')}><MemberEditor key={current.code} member={current} reload={load}/></Sheet>}
   </>}
  </main>
  <footer className="wrap"><span><ShieldCheck/>创作者后台</span><span>ORIGIN　/　同行者</span></footer>
 </>
}

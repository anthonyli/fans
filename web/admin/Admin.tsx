import {Revenue} from './Revenue'
import {useEffect,useMemo,useRef,useState} from 'react'
import {BookOpen,UsersRound,Files,BadgePercent,Wallet,Calculator,ArrowUpRight,LogOut,RefreshCw,ShieldCheck,CalendarDays,Gift} from 'lucide-react'
import {Data,call,leave} from './model'
import {useAction,Sheet} from './Shared'
import {Members,MemberEditor} from './Members'
import {Reviews} from './Reviews'
import {Proposal} from './Proposal'
import {Settlement} from './Settlement'
import {DrawPanel} from './DrawPanel'
import {Bookings} from './Bookings'

const tabs=[
 ['成员与邀请',UsersRound,''],['贡献审核',Files,''],['免折扣申请',BadgePercent,''],
 ['年度结算',Wallet,'#settlement'],['方案试算',Calculator,'#proposal'],['咨询预约',CalendarDays,'#bookings'],
 ['公开账本',BookOpen,'#ledger'],['公共奖池',Gift,'#pool']
] as const
const currentTab=()=>Math.max(0,tabs.findIndex(t=>t[2]===location.hash))

export function Admin({initial}:{initial?:Data}){
 const [data,set]=useState(initial),[tab,setTab]=useState(currentTab),[selected,open]=useState('')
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
 function navigate(i:number){
   history.replaceState(null,'',location.pathname+tabs[i][2])
   setTab(i)
 }
 useEffect(()=>{
   const changed=()=>setTab(currentTab())
   window.addEventListener('hashchange',changed)
   return ()=>window.removeEventListener('hashchange',changed)
 },[])
 useEffect(()=>{
   // Bookings and ledger edits update their own lists, not the admin snapshot.
   if(data&&(tab===3||tab===7))void run(load)
 },[tab])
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
 const annual=useMemo(()=>data&&{...data,withdrawals:data.withdrawals.filter(w=>w.kind!=='prize')},[data])
 const prizes=useMemo(()=>data&&{...data,withdrawals:data.withdrawals.filter(w=>w.kind==='prize')},[data])
 const counts:Record<number,number|undefined>={1:data?.proofs.filter(p=>p.state==='pending').length,2:data?.waivers.length,3:annual?.withdrawals.length,7:prizes?.withdrawals.length}
 const page=tab===5&&!data?.coffeeEnabled?0:tab
 return <>
  <header className="mast"><div className="wrap">
   <div className="brand"><svg viewBox="0 0 52 52" aria-hidden="true"><circle cx="26" cy="26" r="19" fill="none" stroke="currentColor"/>{Array.from({length:8},(_,i)=><path key={i} transform={'rotate('+45*i+' 26 26)'} d={i%2?'M26 10L30 22L26 26L22 22Z':'M26 0L30 22L26 26L22 22Z'}/>)}</svg>ORIGIN</div>
   <nav aria-label="后台导航" className={data?.coffeeEnabled?'with-bookings':''}>{(data?.coffeeEnabled?[0,5,6,7,1,2,3,4]:[0,6,7,1,2,3,4]).map(i=>{
     const [name,Icon]=tabs[i]
     return <button key={i} aria-current={page===i?'page':undefined} onClick={()=>navigate(i)}><Icon/>{name}{!!counts[i]&&<b>{counts[i]}</b>}</button>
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
    {tab===3&&annual&&<Settlement data={annual} open={open} reload={load} toPool={()=>navigate(7)}/>}
    {tab===7&&prizes&&<DrawPanel data={prizes} open={open} reload={load} toSettlement={()=>navigate(3)} refreshing={busy}/>}
    {tab===4&&<Proposal limit={data.capacity.seats}/>}
    {current&&<Sheet title="成员档案" close={()=>open('')}><MemberEditor key={current.code} member={current} reload={load}/></Sheet>}
   </>}
  </main>
  <footer className="wrap"><span><ShieldCheck/>创作者后台</span><span>ORIGIN　/　同行者</span></footer>
 </>
}

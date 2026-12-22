import {useEffect,useRef,useState} from 'react'
import {ArrowLeft,ChevronLeft,ChevronRight,Search,X} from 'lucide-react'
import {CardPrint} from '../shared/CardPrint'
import {serial} from '../shared/engraving'
import {indexFor} from '../shared/editions'

type Front={number:number,tier:string}
type Api=<T>(path:string)=>Promise<T>
const pageSize=40
// Keep only public fronts in memory. Selection always checks the live numbers endpoint.
let snapshot:Front[]|undefined,updated=0,pending:Promise<Front[]>|undefined
function fetchWall(api:Api){
 if(!pending)pending=api<Front[]>('card-wall').then(list=>{
   snapshot=list
   updated=Date.now()
   return list
 }).finally(()=>{pending=undefined})
 return pending
}
export function warmWall(api:Api){
 if(Date.now()-updated>30000)void fetchWall(api).catch(()=>{})
}

export function CardWall({api,back}:{api:Api,back:()=>void}){
 const [cards,setCards]=useState(()=>Date.now()-updated<60000?snapshot:undefined)
 const [remaining,setRemaining]=useState<number>()
 const [failed,setFailed]=useState(false),[revision,refresh]=useState(0)
 const [page,setPage]=useState(0),[query,search]=useState('')
 const [selected,select]=useState<Front>()
 const dialog=useRef<HTMLDialogElement>(null)
 const title=useRef<HTMLHeadingElement>(null)
 useEffect(()=>{
   let current=true
   setFailed(false)
   api<number[]>('numbers').then(taken=>{
     if(current)setRemaining(1000-taken.length)
   }).catch(()=>{if(current)setRemaining(undefined)})
   fetchWall(api).then(list=>{
     if(current)setCards(list)
   }).catch(()=>{if(current)setFailed(true)})
   return ()=>{current=false}
 },[api,revision])
 useEffect(()=>{
   const resume=()=>{if(!document.hidden)refresh(n=>n+1)}
   document.addEventListener('visibilitychange',resume)
   return ()=>document.removeEventListener('visibilitychange',resume)
 },[])
 const matches=cards?.filter(c=>serial(c.number).includes(query))??[]
 const pages=Math.ceil(matches.length/pageSize),index=Math.max(0,Math.min(page,pages-1))
 function turn(n:number){
   setPage(n)
   title.current?.focus({preventScroll:true})
   window.scrollTo(0,0)
 }
 return <main className="card-wall" aria-labelledby="wall-title">
  <button className="back" onClick={back}><ArrowLeft/>返回首页</button>
  <div className="wall-heading">
   <h1 id="wall-title" ref={title} tabIndex={-1}>同行者卡册</h1>
   {cards&&<div className="wall-count" aria-live="polite">已发 <b>{cards.length}</b>{remaining!==undefined&&<><i/>可选 <b>{remaining}</b></>}</div>}
   <label className="wall-search"><Search/><input type="search" aria-label="查找已发编号" placeholder="查找编号" inputMode="numeric" maxLength={4} value={query} onChange={e=>{search(e.target.value.replace(/\D/g,''));setPage(0)}}/></label>
  </div>
  {failed?<p role="alert">卡册更新失败，<button onClick={()=>refresh(n=>n+1)}>重新加载</button></p>
   :!cards?<p role="status">正在读取卡册…</p>
   :!matches.length&&<p role="status">{query?'没有匹配的已发编号':'暂未发放身份卡'}</p>}
  <div className="wall-grid">
   {matches.slice(index*pageSize,(index+1)*pageSize).map(card=>
    <button key={card.number} aria-label={'放大查看 '+serial(card.number)+' '+card.tier} aria-haspopup="dialog" onClick={()=>{select(card);dialog.current?.showModal()}}>
     <CardPrint index={indexFor(card.tier)} number={card.number}/>
    </button>)}
  </div>
  {pages>1&&<div className="pagination">
   <button aria-label="上一页" disabled={!index} onClick={()=>turn(index-1)}><ChevronLeft/></button>
   {index+1} / {pages}
   <button aria-label="下一页" disabled={index===pages-1} onClick={()=>turn(index+1)}><ChevronRight/></button>
  </div>}
  <dialog className="wall-preview" ref={dialog} aria-labelledby="preview-title" onClose={()=>select(undefined)}>
   <button className="close" aria-label="关闭" onClick={()=>dialog.current?.close()}><X/></button>
   {selected&&<>
    <h2 id="preview-title">{serial(selected.number)} · {selected.tier}</h2>
    <CardPrint index={indexFor(selected.tier)} number={selected.number} large/>
   </>}
  </dialog>
 </main>
}

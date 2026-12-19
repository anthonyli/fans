import {useEffect,useRef,useState,FormEvent} from 'react'
import {X,Check,ShieldCheck} from 'lucide-react'
import {serial} from '../shared/engraving'

type Entry={request_id:string,description:string,created:string,state:'pending'|'approved'|'returned',score:number|null,comment:string}
type Props={number:number,code:string,status:string,close:()=>void,api:<T>(path:string,data:object)=>Promise<T>}

export function Proofs({number,code,status,close,api}:Props){
 const dialog=useRef<HTMLDialogElement>(null)
 const allowed=['pending','active','review'].includes(status)
 const [history,setHistory]=useState(!allowed),[entries,setEntries]=useState<Entry[]>()
 const [description,setDescription]=useState('')
 const [error,setError]=useState(''),[busy,setBusy]=useState(''),[sent,setSent]=useState(false)
 const revision=useRef(0)
 useEffect(()=>{
   const el=dialog.current!
   el.showModal()
   function hide(){
     if(document.hidden){
       revision.current++
       setEntries(undefined);setSent(false)
       const pin=el.querySelector<HTMLInputElement>('input[name=pin]')
       if(pin)pin.value=''
     }
   }
   document.addEventListener('visibilitychange',hide)
   return ()=>{document.removeEventListener('visibilitychange',hide);revision.current++}
 },[])
 useEffect(()=>{
   if(!entries)return
   const timer=setTimeout(()=>dialog.current?.close(),60000)
   return ()=>clearTimeout(timer)
 },[entries])
 async function submit(e:FormEvent<HTMLFormElement>){
   e.preventDefault()
   if(busy)return
   if(!history&&!description.trim()){setError('请填写贡献说明。');return}
   const form=e.currentTarget,pin=form.querySelector<HTMLInputElement>('input[name=pin]')!
   const rev=revision.current
   setBusy(history?'正在查询…':'正在提交…');setError('')
   const data={code,pin:pin.value,...(history?{}:{description:description.trim()})}
   pin.value=''
   try{
     const result=await api<Entry[]>(history?'proof-history':'proofs',data)
     if(rev!==revision.current)return
     setEntries(result);setSent(!history);setHistory(true)
     if(!history)setDescription('')
     dialog.current?.scrollTo(0,0)
   }catch(e){if(rev===revision.current)setError((e as Error).message)}finally{setBusy('')}
 }
 return <dialog className="proofs" ref={dialog} onClose={close} aria-labelledby="proof-title">
  <button className="close" aria-label="关闭" onClick={()=>dialog.current?.close()}><X/></button>
  <h2 id="proof-title">贡献证明</h2><p>身份卡 · {serial(number)}</p>
  {allowed?<div className="proof-tabs">{['提交证明','我的记录'].map((item,i)=>
   <button key={item} disabled={!!busy} aria-pressed={history===!!i} onClick={()=>{
     if(history===!!i)return
     setHistory(!!i);setEntries(undefined);setSent(false);setError('')
   }}>{item}</button>)}</div>:<p>当前身份仅可查看提交记录。</p>}
  {entries?<div className="proof-history">
    {sent&&<h3 role="status"><Check/> 已提交，等待创作者审核</h3>}
    {!entries.length?<p>还没有提交记录。</p>:<small>最近 30 条记录 · 一分钟后自动关闭</small>}
    {entries.map(entry=><article key={entry.request_id}>
      <div className="between"><small>{entry.created.slice(0,10)}</small>
      <b>{entry.state==='approved'?'已通过 · +'+entry.score+' 分':entry.state==='pending'?'待审核':'已退回'}</b></div>
      <p>{entry.description}</p>{entry.comment&&<small>审核意见　{entry.comment}</small>}
    </article>)}
   </div>:<form key={String(history)} onSubmit={submit}>
    {!history&&
     <label>贡献说明<textarea maxLength={400} required value={description} onChange={e=>setDescription(e.target.value)} placeholder="写下你做了什么，可附作品链接，最多 400 字。"/></label>
    }
    <label>查询密码<input name="pin" aria-label="证明查询密码" type="password" inputMode="numeric" pattern="[0-9]{6}" maxLength={6} placeholder="6 位数字" autoComplete="off" required/></label>
    {error&&<p role="alert" className="error">{error}</p>}
    <button className="primary wide" disabled={!!busy}>{busy||(history?'查看提交记录':'提交贡献证明')}</button>
    <small><ShieldCheck/>{history?'记录仅供本人和创作者查看。':'确认关注且审核通过后，贡献分才会增加。'}</small>
   </form>}
 </dialog>
}

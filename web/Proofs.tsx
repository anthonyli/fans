import {useEffect,useRef,useState,FormEvent} from 'react'
import {ImagePlus,X,Check,ShieldCheck} from 'lucide-react'
import {serial} from './engraving'

type Entry={request_id:string,description:string,created:string,state:'pending'|'approved'|'returned',score:number|null,comment:string}
type Props={number:number,code:string,status:string,close:()=>void,api:<T>(path:string,data:object)=>Promise<T>}

async function compress(file:File){
 if(!['image/jpeg','image/webp','image/png'].includes(file.type)||file.size>10*1024*1024)
   throw Error('请选择不超过 10 MB 的 JPG、PNG 或 WebP 图片。')
 const bitmap=await createImageBitmap(file).catch(()=>{throw Error('无法读取图片，请换一张截图。')})
 try{
   const canvas=document.createElement('canvas')
   let ratio=Math.min(1,1800/Math.max(bitmap.width,bitmap.height))
   for(let i=0;i<8;i++){
     canvas.width=Math.max(1,Math.round(bitmap.width*ratio))
     canvas.height=Math.max(1,Math.round(bitmap.height*ratio))
     const ctx=canvas.getContext('2d')!
     ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height)
     ctx.drawImage(bitmap,0,0,canvas.width,canvas.height)
     const jpeg=canvas.toDataURL('image/jpeg',i===0?.9:.8)
     if(jpeg.startsWith('data:image/jpeg;')&&jpeg.length<=300000)return jpeg
     ratio*=.82
   }
   throw Error('图片太大，请裁剪后重试。')
 }finally{bitmap.close()}
}

export function Proofs({number,code,status,close,api}:Props){
 const dialog=useRef<HTMLDialogElement>(null)
 const allowed=['pending','active','review'].includes(status)
 const [history,setHistory]=useState(!allowed),[entries,setEntries]=useState<Entry[]>()
 const [images,setImages]=useState<string[]>([]),[description,setDescription]=useState('')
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
 async function add(files:File[]){
   if(!files.length||busy)return
   if(files.length+images.length>3){setError('每次最多上传 3 张图片。');return}
   setBusy('正在处理图片…');setError('')
   try{
     const next=[...images]
     for(const file of files){
       const image=await compress(file)
       if(next.includes(image))throw Error('这张图片已经选过了。')
       next.push(image)
     }
     setImages(next)
   }catch(e){setError((e as Error).message)}finally{setBusy('')}
 }
 async function submit(e:FormEvent<HTMLFormElement>){
   e.preventDefault()
   if(busy)return
   if(!history&&!images.length){setError('请先添加证明图片。');return}
   const form=e.currentTarget,pin=form.querySelector<HTMLInputElement>('input[name=pin]')!
   const rev=revision.current
   setBusy(history?'正在查询…':'正在提交…');setError('')
   const data={code,pin:pin.value,...(history?{}:{description,images})}
   pin.value=''
   try{
     const result=await api<Entry[]>(history?'proof-history':'proofs',data)
     if(rev!==revision.current)return
     setEntries(result);setSent(!history);setHistory(true)
     if(!history){setImages([]);setDescription('')}
     dialog.current?.scrollTo(0,0)
   }catch(e){if(rev===revision.current)setError((e as Error).message)}finally{setBusy('')}
 }
 return <dialog className="proofs" ref={dialog} onClose={close} aria-labelledby="proof-title">
  <button className="close" aria-label="关闭" onClick={()=>dialog.current?.close()}><X/></button>
  <h2 id="proof-title">贡献证明</h2><p>初代成员 · {serial(number)}</p>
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
    {!history&&<>
     <label>贡献说明<textarea maxLength={400} required value={description} onChange={e=>setDescription(e.target.value)} placeholder="做了什么？可以附上作品链接。"/></label>
     <div className="between">证明图片<small>{images.length} / 3</small></div>
     <div className="proof-images">{images.map((image,i)=><div key={i}><img src={image} alt={'证明图片 '+(i+1)}/><button type="button" disabled={!!busy} aria-label={'移除图片 '+(i+1)} onClick={()=>{setImages(images.filter((_,j)=>i!==j));setError('')}}><X/></button></div>)}
     {images.length<3&&<label className="file outline"><ImagePlus/>添加图片<input type="file" aria-label="添加证明图片" multiple disabled={!!busy} accept="image/jpeg,image/png,image/webp" onChange={e=>{const files=Array.from(e.target.files||[]);e.target.value='';add(files)}}/></label>}</div>
     <small>JPG、PNG、WebP，每张最多 10 MB。请遮挡无关隐私，图片只发给创作者审核。</small>
    </>}
    <label>查询密码<input name="pin" aria-label="证明查询密码" type="password" inputMode="numeric" pattern="[0-9]{6}" maxLength={6} placeholder="6 位数字" autoComplete="off" required/></label>
    {error&&<p role="alert" className="error">{error}</p>}
    <button className="primary wide" disabled={!!busy}>{busy||(history?'查看提交记录':'提交贡献证明')}</button>
    <small><ShieldCheck/>{history?'记录仅供本人和创作者查看。':'确认关注且审核通过后，贡献分才会增加。'}</small>
   </form>}
 </dialog>
}

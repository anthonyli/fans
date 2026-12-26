import {useEffect,useRef,useState,type FormEvent} from 'react'
import {ArrowRight,Camera,Image as Picture} from 'lucide-react'
import {scanImage} from './scanner'

export type Credentials=({number:string}|{code:string}|{receipt:string})&{pin:string}
type Props={
 action:string,initial?:number,allowLong?:boolean,
 submit:(value:Credentials,isCurrent:()=>boolean)=>Promise<void>
}

export function CardAccess({action,initial,allowLong,submit}:Props){
 const [value,change]=useState(()=>initial?String(initial).padStart(4,'0'):'')
 const [other,toggle]=useState(false),[busy,wait]=useState(false),[error,fail]=useState('')
 const version=useRef(0),pin=useRef<HTMLInputElement>(null)
 useEffect(()=>{
   function reset(){
     version.current++
     if(pin.current)pin.current.value=''
     wait(false);fail('')
   }
   const hide=()=>{if(document.hidden)reset()}
   window.addEventListener('pagehide',reset)
   document.addEventListener('visibilitychange',hide)
   return ()=>{version.current++;window.removeEventListener('pagehide',reset);document.removeEventListener('visibilitychange',hide)}
 },[])
 async function scan(file:File){
   const id=++version.current
   wait(true);fail('')
   try{
     const code=await scanImage(file)
     if(id===version.current)change(code)
   }catch(e){if(id===version.current)fail(e instanceof Error?e.message:'无法识别条码，请重新拍摄。')}
   finally{if(id===version.current)wait(false)}
 }
 async function send(e:FormEvent){
   e.preventDefault()
   if(busy||!pin.current)return
   const id=++version.current
   const current=()=>id===version.current&&!document.hidden
   const key=value.replace(/[ -]/g,'')
   if(!other&&(!/^\d{1,4}$/.test(key)||+key<1||+key>1000))return fail('请输入 0001 至 1000 的身份卡编号。')
   if(other&&!/^(\d{16}|\d{20})$/.test(key))return fail('请输入 16 位查询码或 20 位申请码。')
   const password=pin.current.value
   pin.current.value=''
   wait(true);fail('')
   try{
     const identifier=!other?{number:key}:key.length===20?{receipt:key}:{code:key}
     await submit({...identifier,pin:password},current)
   }catch(e){if(current())fail(e instanceof Error?e.message:'请稍后重试。')}
   finally{if(current())wait(false)}
 }
 return <form className="card-access" onSubmit={send} autoComplete="off">
   <div className="between"><label htmlFor="entry-code">{other?'查询码或申请码':'身份卡编号'}</label>
    {allowLong&&<button type="button" disabled={busy} onClick={()=>{
      toggle(!other);change('');fail('');if(pin.current)pin.current.value=''
    }}>{other?'用身份卡编号':'用长码或扫码'}</button>}
   </div>
   <input id="entry-code" inputMode="numeric" required disabled={busy} placeholder={other?'16 位查询码或 20 位申请码':'例如 0009，也可输入 9'} maxLength={other?30:4} value={value} onChange={e=>{change(e.target.value);fail('')}}/>
   {other&&<div className="inline access-scan">{[true,false].map(camera=><label key={String(camera)} className="outline file">
     {camera?<Camera/>:<Picture/>}{camera?'拍摄条码':'从相册识别'}<input type="file" accept="image/*" capture={camera?'environment':undefined} disabled={busy} onChange={e=>{
       const file=e.target.files?.[0];e.target.value='';if(file)void scan(file)
     }}/>
   </label>)}</div>}
   <label htmlFor="entry-pin">查询密码</label>
   <input id="entry-pin" type="password" autoComplete="off" ref={pin} inputMode="numeric" pattern="[0-9]{6}" maxLength={6} required placeholder="申请身份卡时设置的 6 位数字" disabled={busy}/>
   {error&&<p role="alert" className="error">{error}</p>}
   <button className="primary wide" disabled={busy}>{busy?'请稍候…':action}<ArrowRight/></button>
 </form>
}

import {useEffect,useLayoutEffect,useRef,useState,ReactNode} from 'react'
import {Check,Copy,X,Inbox} from 'lucide-react'
import {levels} from './model'
import {CardPrint} from '../shared/CardPrint'
import {face,rand} from '../shared/engraving'

export function useAction(){
 const [busy,setBusy]=useState(false),[message,setMessage]=useState(''),[error,setError]=useState('')
 async function run(action:()=>Promise<void>,success=''){
   if(busy)return
   setBusy(true);setError('');setMessage('')
   try{await action();setMessage(success)}
   catch(e){setError(e instanceof Error?e.message:'操作失败，请检查连接后重试。')}
   finally{setBusy(false)}
 }
 useEffect(()=>{if(message){const timer=setTimeout(()=>setMessage(''),2600);return ()=>clearTimeout(timer)}},[message])
 const notice=error?<p className="alert" role="alert">{error}</p>:message?<p className="success" role="status"><Check/>{message}</p>:null
 return {busy,run,notice}
}
export function Sheet({title,close,children,centered=false,busy=false}:{title:string,close:()=>void,children:ReactNode,centered?:boolean,busy?:boolean}){
 const ref=useRef<HTMLDialogElement>(null)
 useLayoutEffect(()=>{
   const el=ref.current!
   el.showModal()
   return ()=>el.close()
 },[])
 return <dialog ref={ref} className={centered?'centered-sheet':undefined} aria-label={title} onCancel={e=>{e.preventDefault();if(!busy)close()}}>
  <header><h2>{title}</h2><button aria-label="关闭" className="icon" disabled={busy} onClick={close}><X/></button></header>
  <div className="sheet-body">{children}</div>
 </dialog>
}
export function Empty({title,hint}:{title:string,hint?:string}){
 return <div className="empty"><Inbox/><strong>{title}</strong>{hint&&<p>{hint}</p>}</div>
}
export function CopyField({label,value}:{label:string,value:string}){
 const [copied,set]=useState(false),input=useRef<HTMLInputElement>(null)
 const [manual,setManual]=useState(false)
 useEffect(()=>{if(copied){const t=setTimeout(()=>set(false),2000);return ()=>clearTimeout(t)}},[copied])
 return <div className="copy-field"><span>{label}</span><div>
  <input readOnly aria-label={label} ref={input} value={value} onClick={e=>e.currentTarget.select()}/>
  <button className="secondary" onClick={async()=>{
    try{await navigator.clipboard.writeText(value);set(true);setManual(false)}
    catch{input.current?.select();setManual(true)}
  }}>{copied?<Check/>:<Copy/>}{copied?'已复制':'复制'}</button>
 </div>{manual&&<small>地址已选中，请手动复制。</small>}</div>
}
export function Tier({value}:{value?:number}){
 if(value===undefined)return <fieldset><legend>授予境界</legend><div className="tier-options">
  {levels.map((name,i)=><label key={name}><input type="radio" name="initial" required value={i}/><CardPrint index={i}/>{name}</label>)}
 </div></fieldset>
 return <select name="initial" required defaultValue={value}>
  {levels.map((level,i)=><option key={level} value={i}>{level}</option>)}
 </select>
}

// Render the same engraved stock as the fan card, with no membership data.
export function Foil(){
 const art=useRef<HTMLDivElement>(null)
 useEffect(()=>{
   const el=art.current!,wave=el.querySelector('canvas')!,holder=el.querySelector('.foil')!
   let active=true
   const c=wave.getContext('2d')!,random=rand(8119)
   const g=c.createLinearGradient(0,0,1800,0)
   for(const [i,a] of [0,.09,.55,.16,.74,.32].entries())g.addColorStop(i/5,'rgba(228,189,129,'+a+')')
   for(let i=0;i<92;i++){
     c.beginPath();c.moveTo(-10,460-i*2)
     c.bezierCurveTo(640,100+i*6,1110,570-i*6,1820,14+i*2.5)
     c.lineWidth=i%9===0?1.4:.85;c.strokeStyle=g;c.stroke()
   }
   for(let i=0;i<750;i++){
     const x=random()*1800,y=random()*520,r=random()**5*2+.45
     c.fillStyle='rgba(247,210,157,'+random()*.55*x/1800+')'
     c.beginPath();c.arc(x,y,r,0,Math.PI*2);c.fill()
   }
   Promise.all([document.fonts.load('500 32px "Cormorant Garamond"'),document.fonts.load('600 16px Manrope')])
    .catch(()=>{}).then(()=>{if(active)holder.replaceChildren(face(1,false))})
   return ()=>{active=false}
 },[])
 return <div className="art" ref={art} aria-hidden="true"><canvas width="1800" height="520"/><div className="foil"/></div>
}

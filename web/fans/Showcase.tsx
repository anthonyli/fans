import {useEffect,useLayoutEffect,useRef,useState} from 'react'
import {Rotate3D,RefreshCw} from 'lucide-react'
import {face,rand} from '../shared/engraving'
import type {makeStudio} from './studio'
type Studio=ReturnType<typeof makeStudio>
export function Showcase({number,code,index=0}:{number:number,code?:string,index?:number}){
 const canvas=useRef<HTMLCanvasElement>(null),fallback=useRef<HTMLDivElement>(null)
 const [back,setBack]=useState(false),[loaded,setLoaded]=useState(false)
 const stage=useRef<Studio|null>(null),angle=useRef(0),data=useRef({number,code,index})
 const dirty=useRef(true)
 function rotate(direction=1){
   angle.current+=direction*Math.PI
   setBack(v=>!v)
   dirty.current=true
 }
 const pointer=useRef({x:0,y:0,start:0,held:false,drag:0,moved:false})
 useLayoutEffect(()=>{
   data.current={number,code,index}
   stage.current?.update(number,code,index)
   const el=fallback.current!
   let active=true
   const draw=()=>{if(active&&!stage.current)el.replaceChildren(face(number,false,code,false,index,.65),face(number,true,code,false,index,code?1:.65))}
   draw()
   if(document.fonts.status==='loading')document.fonts.ready.then(draw)
   if(Math.abs(Math.round(angle.current/Math.PI))%2)angle.current+=Math.PI
   setBack(false);dirty.current=true
   return ()=>{active=false}
 },[number,code,index])

 useEffect(()=>{
  const el=canvas.current!,motion=matchMedia('(prefers-reduced-motion: reduce)')
  let frame=0,alive=true,last=0,rx=0,ry=.46,rz=.02
  const observer=new ResizeObserver(()=>{stage.current?.size();dirty.current=true})
  observer.observe(el)
  let visible=true
  const visibility=new IntersectionObserver(([entry])=>{visible=entry.isIntersecting})
  visibility.observe(el)
  const start=performance.now()
  const onLoss=(event:Event)=>{
    event.preventDefault()
    stage.current?.destroy()
    stage.current=null
    const {number,code,index}=data.current
    fallback.current?.replaceChildren(face(number,false,code,false,index),face(number,true,code,false,index))
    setLoaded(false)
  }
  el.addEventListener('webglcontextlost',onLoss)
  const animate=(time:number)=>{
    frame=requestAnimationFrame(animate)
    const p=pointer.current
    if(document.hidden||!visible||time-last<1000/(p.held?60:36))return
    const elapsed=Math.min(time-last,100)
    last=time
    const t=(time-start)*.001,rest=motion.matches
    const f=rest?1:1-Math.exp(-elapsed*(p.held?.022:.008))
    const toBack=Math.abs(Math.round(angle.current/Math.PI))%2===1
    const x=toBack?0: .108-p.y*.21+(rest?0:.023*Math.sin(t*.83))
    const y=angle.current+p.drag+(toBack?0:-.25+p.x*.33+(rest?0:.044*Math.cos(t*.63)))
    const z=toBack?0:.098+p.x*.035+(rest?0:.012*Math.sin(t*.81))
    if(!dirty.current&&(toBack||rest)&&Math.abs(rx-x)+Math.abs(ry-y)+Math.abs(rz-z)<.0001)return
    rx+=(x-rx)*f;ry+=(y-ry)*f;rz+=(z-rz)*f;dirty.current=false
    const sweep=toBack?-1: .15+(ry-angle.current)*1.8+(rest?0:.17*Math.cos(t*.75)+1.25*Math.exp(-t*1.8))
    if(stage.current)stage.current.render(rx,ry,rz,sweep)
    else if(fallback.current)fallback.current.style.transform='perspective(1150px) rotateZ('+(-rz)+'rad) rotateX('+(-rx)+'rad) rotateY('+ry+'rad)'
  }
  frame=requestAnimationFrame(animate)
  async function init(){
   try{
     const [{makeStudio}]=await Promise.all([import('./studio'),document.fonts.ready])
     if(!alive)return
     const scene=makeStudio(el)
     scene.update(data.current.number,data.current.code,data.current.index)
     scene.render(.1,-.28,.09,.2);stage.current=scene;dirty.current=true;setLoaded(true)
   }catch{setLoaded(false)}
  }
  init()
  return ()=>{alive=false;el.removeEventListener("webglcontextlost",onLoss);cancelAnimationFrame(frame);observer.disconnect();visibility.disconnect();stage.current?.destroy();stage.current=null}
 },[])
 const p=pointer.current
 return <div className="exhibit">
 <div className="object" role="button" aria-label="翻转身份卡" tabIndex={0}
  onKeyDown={e=>{if(['Enter',' '].includes(e.key)){e.preventDefault();rotate()}}}
  onPointerDown={e=>{p.held=true;p.start=e.clientX;p.moved=false;e.currentTarget.setPointerCapture(e.pointerId)}}
  onPointerMove={e=>{
    const rect=e.currentTarget.getBoundingClientRect()
    if(p.held){
     p.drag=Math.min(Math.PI,Math.max(-Math.PI,(e.clientX-p.start)/rect.width*3.2))
     if(Math.abs(e.clientX-p.start)>5)p.moved=true
    }
    p.x=(e.clientX-rect.left)/rect.width*2-1;p.y=(e.clientY-rect.top)/rect.height*2-1
  }}
  onPointerUp={()=>{if(!p.moved)rotate();else if(Math.abs(p.drag)>1.08)rotate(Math.sign(p.drag));p.held=false;p.drag=p.x=p.y=0}}
  onPointerCancel={()=>{p.held=false;p.drag=p.x=p.y=0}}
  onPointerLeave={()=>{if(!p.held)p.x=p.y=0}}>
  <div ref={fallback} className="fallback" hidden={loaded} />
  <canvas className="model" style={{opacity:loaded?1:0}} ref={canvas}/>
 </div>
 <div className="rotate"><span><Rotate3D/> 拖动旋转</span><button onClick={()=>rotate()}><RefreshCw/> {back?'查看正面':code?'查看条形码':'翻转卡片'}</button></div>
 </div>
}

export function Atmosphere(){
 const ref=useRef<HTMLCanvasElement>(null)
 useEffect(()=>{
  const el=ref.current!
  function draw(){
   const dpr=Math.min(devicePixelRatio,2),w=el.clientWidth,h=el.clientHeight
   el.width=w*dpr;el.height=h*dpr
   const c=el.getContext('2d')!,r=rand(436)
   c.scale(dpr,dpr)
   const phone=w<820
   c.globalCompositeOperation='lighter'
   const haze=(x:number,y:number,rad:number,color:string)=>{
     const gradient=c.createRadialGradient(x,y,0,x,y,rad)
     gradient.addColorStop(0,color);gradient.addColorStop(1,'rgba(26,19,13,0)')
     c.fillStyle=gradient;c.fillRect(x-rad,y-rad,rad*2,rad*2)
   }
   const cy=h*(phone?.33:.5)
   haze(w*(phone?.6:.75),cy,Math.min(w*.72,580),'rgba(126,80,37,.34)')
   // Long, interleaved strands behind the metalwork.
   const base=h*(phone?.37:.61)
   for(let i=0;i<156;i++){
     const k=i/155
     c.beginPath()
     c.moveTo(-w*.05,base+h*(.02+k*.43))
     c.bezierCurveTo(w*.3,base+h*(.49-k*.22),w*.53,base+h*(.07+k*.27),w*1.07,base-h*(phone?.23-k*.36:.53-k*.46))
     const g=c.createLinearGradient(0,0,w,0)
     const a=.055+.112*Math.pow(Math.sin(k*Math.PI*2),4)
     g.addColorStop(0,'rgba(207,161,92,'+a*.5+')')
     g.addColorStop(.29,'rgba(121,87,54,.025)')
     g.addColorStop(.6,'rgba(240,198,130,'+a+')')
     g.addColorStop(1,'rgba(230,171,109,'+a*1.6+')')
     c.strokeStyle=g;c.lineWidth=.48+r()*.6;c.stroke()
   }
   for(let i=0;i<w*1.5;i++){
     const x=r()*w,y=base+h*(.28-Math.pow(x/w,3)*.56+(r()+r()-1)*.42)
     const q=r()**8
     c.fillStyle='rgba(240,183,103,'+(.09+.6*r())+')';c.fillRect(x,y,.5+q,.5+q)
     if(q>.88)haze(x,y,4+r()*5,'rgba(215,143,68,.17)')
   }
   const grain=document.createElement('canvas')
   grain.width=grain.height=240
   const noise=grain.getContext('2d')!
   for(let i=0;i<240*240/11;i++){
    noise.fillStyle='rgba(246,229,195,'+(r()*.03)+')';noise.fillRect(r()*240,r()*240,.8,.8)
   }
   c.fillStyle=c.createPattern(grain,'repeat')!
   c.fillRect(0,0,w,h)
  }
  draw();window.addEventListener('resize',draw)
  return ()=>window.removeEventListener('resize',draw)
 },[])
 return <canvas ref={ref} className="sky" aria-hidden="true"/>
}

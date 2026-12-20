import {useEffect,useRef} from 'react'
import {face,thumbnail} from './engraving'

// Small proofs are rasterised at display scale, separate from the 3D scene.
export function CardPrint({index,number,large=false}:{index:number,number?:number,large?:boolean}){
 const container=useRef<HTMLSpanElement>(null)
 useEffect(()=>{
   const el=container.current!
   let active=true
   const draw=()=>{
     if(!active)return
     el.replaceChildren(number&&!large?thumbnail(number,index):face(number??1,false,undefined,false,index,large?1:.25,number===undefined))
   }
   // A slow font request should not leave the entire gallery blank.
   const fallback=window.setTimeout(draw,150)
   document.fonts.ready.then(()=>{clearTimeout(fallback);draw()})
   return ()=>{active=false;clearTimeout(fallback)}
 },[index,number,large])
 return <span ref={container} className="print" aria-hidden="true"/>
}

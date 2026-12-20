import {useEffect,useRef} from 'react'
import {face} from './engraving'

// Small proofs are rasterised at display scale, separate from the 3D scene.
export function CardPrint({index,number,large=false}:{index:number,number?:number,large?:boolean}){
 const container=useRef<HTMLSpanElement>(null)
 useEffect(()=>{
   const el=container.current!
   let active=true
   document.fonts.ready.then(()=>{
     if(active)el.replaceChildren(face(number??1,false,undefined,false,index,large?1:.25,number===undefined))
   })
   return ()=>{active=false}
 },[index,number,large])
 return <span ref={container} className="print" aria-hidden="true"/>
}

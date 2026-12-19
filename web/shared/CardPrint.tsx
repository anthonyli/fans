import {useEffect,useRef} from 'react'
import {face} from './engraving'

// Small proofs are rasterised at display scale, separate from the 3D scene.
export function CardPrint({index}:{index:number}){
 const container=useRef<HTMLSpanElement>(null)
 useEffect(()=>{
   const el=container.current!
   let active=true
   document.fonts.ready.then(()=>{
     if(active)el.replaceChildren(face(1,false,undefined,false,index,.25))
   })
   return ()=>{active=false}
 },[index])
 return <span ref={container} className="print" aria-hidden="true"/>
}

import {CardPrint} from '../shared/CardPrint'
import {ranks} from '../shared/editions'

export function Gallery({index,preview}:{index:number,preview:(n:number)=>void}){
 return <section className="gallery" aria-label="境界卡册">
  <div className="gallery-head"><h2>六境卡册</h2><span>切换预览 · 实际境界以授予和贡献为准</span></div>
  <div className="editions">{ranks.map((rank,i)=>
   <button key={rank.name} aria-pressed={index===i} aria-label={'预览'+rank.name} onClick={()=>{
     preview(i)
     if(window.innerWidth<=820&&window.scrollY>80)window.scrollTo({top:0,behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth'})
   }}>
    <CardPrint index={i}/>
    <span>{rank.name}<small>{i?rank.min+' 分':'起始境界'}</small></span>
   </button>)}</div>
 </section>
}

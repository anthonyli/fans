import supportCode from './sangmu.png'
import {useRef} from 'react'
import {ArrowUpRight,Heart,Info,X} from 'lucide-react'

const products=[
 ['TF · Token 自由','https://github.com/anthonyli/token-free-model'],
 ['PageOn','https://pageon.cc'],
 ['Pet Bloom','https://pet.pageon.cc/zh'],
 ['Laya Pilot','https://github.com/anthonyli/laya-pilot'],
 ['Vi-Say','https://github.com/anthonyli/vi-say'],
 ['DeckSay','https://github.com/anthonyli/decksay'],
 ['AI Relay','https://github.com/anthonyli/ai-relay']
]

export function Footer({home,showInfo}:{home:boolean,showInfo:(privacy:boolean)=>void}){
 const support=useRef<HTMLDialogElement>(null)
 return <>
  <footer>
   <div className="footer-row">
    <a className="author" href="https://sangmu.me/" target="_blank" rel="author noreferrer">
     Anthony Li 的个人主页 <span>sangmu.me <ArrowUpRight/></span>
    </a>
    <button className="support" aria-haspopup="dialog" onClick={()=>support.current?.showModal()}><Heart/>支持桑木</button>
   </div>
   <nav className="products" aria-labelledby="products-title">
    <h2 id="products-title">我的产品</h2>
    {products.map(([name,href])=><a key={href} href={href} target="_blank" rel="noreferrer">{name}</a>)}
   </nav>
   <div className="footer-row footer-info">
    <span className="edition">ORIGIN <i/> 1,000</span>
    {home&&<button onClick={()=>showInfo(false)}>计划说明</button>}
    <button onClick={()=>showInfo(true)}><Info/>领取与隐私</button>
    <a href="mailto:anthonyli1021@gmail.com">联系与反馈　anthonyli1021@gmail.com</a>
   </div>
  </footer>
  <dialog ref={support} className="support-dialog" aria-labelledby="support-title" aria-describedby="support-note">
   <button className="close" aria-label="关闭" onClick={()=>support.current?.close()}><X/></button>
   <h2 id="support-title">支持桑木</h2>
   <p id="support-note">赞赏完全自愿，与身份卡权益无关。</p>
   <img src={supportCode} width="1152" height="1152" loading="lazy" alt="桑木的微信赞赏码"/>
  </dialog>
 </>
}

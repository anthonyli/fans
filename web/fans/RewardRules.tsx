import {useEffect, useRef} from 'react'
import {ArrowUp} from 'lucide-react'
import {ranks} from '../shared/editions'
import {shares} from '../shared/groups'
import './rules.css'

declare const __PROMOTION_TENTHS__:number
const promoted=(weight:number)=>weight*__PROMOTION_TENTHS__/10
const example=ranks[2]
const weight=promoted(example.weight)
const totalWeight=10000

export function RewardRules(){
 const section=useRef<HTMLElement>(null)
 useEffect(()=>{
   if(location.hash==='#rules')section.current?.scrollIntoView()
 },[])
 return <section id="rules" className="rules" ref={section} aria-labelledby="rule-title" tabIndex={-1}>
  <div className="rule-heading">
   <h2 id="rule-title">分红收益规则</h2>
   <button onClick={()=>{document.querySelector<HTMLElement>('.brand')?.focus({preventScroll:true});window.scrollTo(0,0)}}>回到顶部<ArrowUp/></button>
  </div>
  <div className="rule-body">
   <div className="example">
    <h3>保留基础份额，荣誉与专享可以叠加</h3>
    <p>假设全年可分配净收益为 100 万元，拿出 30 万元分红。普通和受邀粉丝都有基础份额。基础池固定分成 1,000 席，每席不足 1 分时计入公共奖池。</p>
    <div className="pool-example">
     <div>基础 · {shares.base}%<strong>6 万元</strong></div>
     <div>荣誉 · {shares.honor}%<strong>9 万元</strong></div>
     <div>专享 · {shares.seat}%<strong>9 万元</strong></div>
     <div>公共奖池 · {shares.public}%<strong>6 万元</strong></div>
    </div>
    <div className="calculation">
     <p>每席基础 60 元。受邀成员和晋升粉丝再按权重分荣誉池。以晋升{example.name}为例，权重为 {weight}，若荣誉总权重为 10,000，合计可得</p>
     <div>60 + 90,000 × {weight} ÷ 10,000 = <strong>{60+90000*weight/totalWeight} 元</strong></div>
    </div>
    <p className="rule-note">以上仅为示例。每年按实际收益和当年确定的比例结算，不承诺固定收益。</p>
   </div>
   <div className="weights">
    <h3>六境荣誉权重</h3>
    <table aria-label="各境界的贡献门槛与分红权重">
     <thead><tr><th scope="col">境界</th><th scope="col">累计贡献</th><th scope="col">全额权重</th><th scope="col">晋升权重</th></tr></thead>
     <tbody>{ranks.map(({name,min,weight})=><tr key={name}>
      <th scope="row">{name}</th><td>{min} 分起</td><td>{weight}</td><td>{min?promoted(weight):'—'}</td>
     </tr>)}</tbody>
    </table>
    <p className="rule-note">网上粉丝从凝气开始，核验后可领基础份额。手动授予或累计贡献达到{ranks[1].name}及以上，即可参与荣誉分红。贡献分持续累计，只有达到更高境界时才会自动升级。</p>
   </div>
  </div>
  <dl>
   <div><dt>受邀专享与公共奖池</dt><dd>专享仅限直接受邀者。以 30 席为例，每席 3,000 元。按默认回馈比例，每 100 元计入分红的净收入自动入池 6 元。若只有 10 人符合专享条件，年结时再补入空席的 6 万元。其他未分配金额和尾差也入池。</dd></div>
   <div><dt><a href="#draw">每周红包 →</a></dt><dd>活动期间，周一至周六免费参加，每人每周一次。周日 19:00（北京时间）从已核验且仍在关注的粉丝中随机抽取最多 10 人。未发的红包自动回池。奖金可提现，也可用 1 元兑换 1 贡献分。</dd></div>
   <div><dt>晋升按 {__PROMOTION_TENTHS__} 折计算</dt><dd>网上粉丝手动升级和贡献晋升都按七折计算荣誉权重。受邀成员在授予境界享全额，靠贡献升到更高境界后按七折。特殊贡献可在「我的收益」申请本级免折扣。</dd></div>
   <div><dt>取关即放弃收益</dt><dd>仅已核验且仍在关注的成员参与当年分红。结算后在「我的收益」输入查询密码，按年度申请提现。审核通过后，我会联系你核对并转账。</dd></div>
  </dl>
 </section>
}
